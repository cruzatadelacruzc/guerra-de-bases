import assert from 'node:assert/strict';
import test from 'node:test';
import type { TestContext } from 'node:test';

import { BattleSimulation } from '../game/ecs/BattleSimulation.ts';
import { COMPONENTS, FACTIONS } from '../game/ecs/components.ts';
import type { Entity, Faction, Position } from '../game/ecs/components.ts';
import { createBuildableStructure, createSoldier } from '../game/ecs/initialBattle.ts';
import type { World } from '../game/ecs/World.ts';
import type { BuildableStructureKind } from '../game/definitions/structures.ts';
import { createMatchState } from '../game/match/MatchState.ts';
import type { MissionSettings } from '../ui/contracts.ts';
import { createDiagnosticsScenarios } from './diagnosticsScenarios.ts';
import type { DiagnosticsHost } from './diagnosticsScenarios.ts';
import type { GameDiagnostics } from './GameDiagnostics.ts';

/** A manual `window` timer queue, so the scenarios run without waiting. */
function fakeTimers(t: TestContext) {
    let now = 0;
    let nextId = 1;
    const tasks = new Map<number, { at: number; every: number | undefined; run: () => void }>();
    const add = (run: () => void, ms: number, every: number | undefined): number => {
        const id = nextId++;
        tasks.set(id, { at: now + ms, every, run });
        return id;
    };
    Object.defineProperty(globalThis, 'window', {
        configurable: true,
        value: {
            setTimeout: (run: () => void, ms = 0) => add(run, ms, undefined),
            setInterval: (run: () => void, ms: number) => add(run, ms, ms),
            clearTimeout: (id: number) => { tasks.delete(id); },
            clearInterval: (id: number) => { tasks.delete(id); }
        }
    });
    t.after(() => { Reflect.deleteProperty(globalThis, 'window'); });
    const settle = () => new Promise<void>((resolve) => { setImmediate(resolve); });
    return {
        pending: () => tasks.size,
        async advance(ms: number): Promise<void> {
            const target = now + ms;
            for (;;) {
                await settle();
                let nextTask: number | undefined;
                let nextAt = Infinity;
                for (const [id, task] of tasks) {
                    if (task.at <= target && task.at < nextAt) {
                        nextTask = id;
                        nextAt = task.at;
                    }
                }
                const task = nextTask === undefined ? undefined : tasks.get(nextTask);
                if (nextTask === undefined || task === undefined) break;
                now = task.at;
                if (task.every === undefined) tasks.delete(nextTask);
                else task.at += task.every;
                task.run();
            }
            now = target;
            await settle();
        }
    };
}

/** A host of doubles over a real simulation; `log` records the order of every effect. */
function createHarness() {
    const log: string[] = [];
    const settings: Array<MissionSettings | undefined> = [];
    const explosions: Array<{ x: number; y: number; z: number; scale: number }> = [];
    const placed: Array<{ entity: Entity; faction: Faction; kind: BuildableStructureKind; position: Position }> = [];
    const state = {
        simulation: null as BattleSimulation | null,
        matchState: createMatchState(),
        isPlaying: false,
        gameplayClockMs: 5000,
        aiEnabled: true,
        soldiersTrained: 0
    };
    const host: DiagnosticsHost = {
        get isPlaying() { return state.isPlaying; },
        get simulation() { return state.simulation; },
        get matchState() { return state.matchState; },
        get gameplayClockMs() { return state.gameplayClockMs; },
        battlefieldView: {
            structureBuilt: () => { log.push('built'); },
            removedWithoutEffects: (_entity, cause) => { log.push(`removed:${cause}`); },
            declareWithoutVisual: () => { log.push('declare'); },
            forgetWithoutVisual: () => { log.push('forget'); },
            unitsProduced: (events) => events.length
        },
        rewardEffectsView: { clear: () => { log.push('clearRewardEffects'); } },
        startNewGame: (next) => {
            settings.push(next);
            log.push('startNewGame');
            state.matchState = createMatchState();
            state.simulation = new BattleSimulation();
            state.isPlaying = true;
        },
        setEnemyAiEnabled: (enabled) => {
            state.aiEnabled = enabled;
            log.push(`ai:${enabled}`);
        },
        syncShields: () => { log.push('syncShields'); },
        invalidateRewards: () => { log.push('invalidateRewards'); },
        addSoldiersTrained: (count) => { state.soldiersTrained += count; },
        cinematicExplosion: ({ x, y, z }, scale) => { explosions.push({ x, y, z, scale }); }
    };
    const observation = {
        reads: 0,
        resets: 0,
        read(): Record<string, number | null> {
            observation.reads++;
            log.push('read');
            return { sampleCount: observation.reads };
        },
        reset(): void {
            observation.resets++;
            log.push('reset');
        }
    };
    const place = (world: World, faction: Faction, kind: BuildableStructureKind, position: Position): Entity => {
        const entity = createBuildableStructure(world, faction, kind, position);
        placed.push({ entity, faction, kind, position });
        return entity;
    };
    const scenarios = createDiagnosticsScenarios(host, observation, place);
    /** Composed the way the application composes `window.__gameDiagnostics`. */
    const api = { ...observation, ...scenarios.operations };
    return { api, scenarios, state, log, settings, explosions, placed, observation };
}

function simulationOf(state: { simulation: BattleSimulation | null }): BattleSimulation {
    assert.ok(state.simulation);
    return state.simulation;
}

function census(world: World, faction: Faction, kind: string): number {
    return [...world.query(COMPONENTS.building, COMPONENTS.faction)].filter((entity) =>
        world.getComponent(entity, COMPONENTS.faction) === faction
        && world.getComponent(entity, COMPONENTS.building)?.kind === kind).length;
}

test('the operations are the seven scenarios and mutators of the development API, in order', () => {
    const { scenarios } = createHarness();
    const names: Array<keyof GameDiagnostics> = [
        'runMatchScenario', 'runCombatScenario', 'prepareRewardScenario', 'setNexusHealth',
        'setHealth', 'setEnemyAiEnabled', 'runStressScenario'
    ];
    assert.deepEqual(Object.keys(scenarios.operations), names);
});

test('the match scenario warms up 5 s, measures 25 s and leaves the enemy AI switch alone', async (t) => {
    const timers = fakeTimers(t);
    const { api, settings, observation, log } = createHarness();
    const result = api.runMatchScenario();
    await timers.advance(4999);
    assert.equal(observation.resets, 0);
    await timers.advance(1);
    assert.equal(observation.resets, 1);
    await timers.advance(24999);
    assert.equal(observation.reads, 0);
    await timers.advance(1);
    assert.deepEqual(await result, { sampleCount: 1 });
    assert.deepEqual(settings, [{ difficulty: 'normal', mode: 'ai' }]);
    assert.deepEqual(log, ['startNewGame', 'reset', 'read']);
});

test('the combat scenario rejects an invalid barracks count without touching the game', async () => {
    const { api, log } = createHarness();
    await assert.rejects(api.runCombatScenario({ barracksPerSide: 0 }), {
        name: 'RangeError', message: 'Combat scenario needs at least one barracks per side'
    });
    assert.deepEqual(log, []);
});

test('the combat scenario mirrors both sides, feeds the barracks and stops feeding after the run', async (t) => {
    const timers = fakeTimers(t);
    const { api, state, log, placed, observation } = createHarness();
    const result = api.runCombatScenario();
    const simulation = simulationOf(state);
    assert.deepEqual(log.slice(0, 2), ['startNewGame', 'ai:false']);
    for (const faction of [FACTIONS.player, FACTIONS.enemy]) {
        assert.equal(census(simulation.world, faction, 'generator'), 2);
        assert.equal(census(simulation.world, faction, 'turret'), 2);
        assert.equal(census(simulation.world, faction, 'barracks'), 4);
    }
    assert.deepEqual(placed.slice(0, 5).map(({ kind, position }) => [kind, position.x, position.z]), [
        ['generator', -12, 68], ['turret', -12, 30], ['generator', 12, 68], ['turret', 12, 30], ['barracks', -15, 42]
    ]);
    assert.equal(simulation.world.getComponent(simulation.playerBase, COMPONENTS.economy)?.gold, 1_000_000);
    await timers.advance(250);
    const ordered = [...simulation.world.query(COMPONENTS.production)]
        .filter((entity) => simulation.world.getComponent(entity, COMPONENTS.production)?.order);
    assert.equal(ordered.length, 8);
    await timers.advance(40000);
    await result;
    assert.equal(observation.resets, 1);
    assert.equal(timers.pending(), 0);
    assert.equal(state.aiEnabled, false);
});

test('the combat scenario stops feeding even when measuring fails', async (t) => {
    const timers = fakeTimers(t);
    const { api, observation } = createHarness();
    observation.reset = () => { throw new Error('boom'); };
    const result = assert.rejects(api.runCombatScenario(), { message: 'boom' });
    await timers.advance(10000);
    await result;
    assert.equal(timers.pending(), 0);
});

test('the reward scenario needs a running match', () => {
    const { api, state } = createHarness();
    const expected = { message: 'Start a match before preparing the reward scenario' };
    assert.throws(() => api.prepareRewardScenario(), expected);
    state.simulation = new BattleSimulation();
    assert.throws(() => api.prepareRewardScenario(), expected);
});

test('the reward scenario resets rewards, replaces the enemy structures and keeps the targets', () => {
    const { api, scenarios, state, log } = createHarness();
    state.isPlaying = true;
    const simulation = new BattleSimulation();
    state.simulation = simulation;
    createBuildableStructure(simulation.world, FACTIONS.enemy, 'generator', { x: 0, y: 0, z: -50 });
    createSoldier(simulation.world, FACTIONS.enemy, { x: 0, y: 0, z: -10 });
    state.matchState.rewards.player.shieldUntilMs = 99;

    api.prepareRewardScenario();

    assert.deepEqual(log, [
        'ai:false', 'clearRewardEffects', 'syncShields', 'removed:diagnostic',
        'built', 'built', 'built', 'built', 'built', 'invalidateRewards'
    ]);
    assert.equal(state.matchState.rewards.player.cooldownUntilMs, 5000);
    assert.equal(state.matchState.rewards.player.shieldUntilMs, 0);
    assert.equal(state.matchState.combatPoints.player, 100);
    assert.equal(simulation.world.getComponent(simulation.playerBase, COMPONENTS.economy)?.gold, 1200);
    assert.equal(census(simulation.world, FACTIONS.enemy, 'turret'), 5);
    assert.equal(census(simulation.world, FACTIONS.enemy, 'generator'), 0);
    assert.equal(census(simulation.world, FACTIONS.enemy, 'hq'), 1);
    assert.equal([...simulation.world.query(COMPONENTS.soldier)].length, 1);
    assert.equal(scenarios.rewardScenarioEntities.length, 5);

    scenarios.matchTornDown();
    assert.equal(scenarios.rewardScenarioEntities.length, 0);
});

test('the reward scenario modes change the gold or remove every target', () => {
    const { api, scenarios, state } = createHarness();
    state.isPlaying = true;
    const simulation = new BattleSimulation();
    state.simulation = simulation;
    const gold = () => simulation.world.getComponent(simulation.playerBase, COMPONENTS.economy)?.gold;
    api.prepareRewardScenario('insufficient-gold');
    assert.equal(gold(), 0);
    createSoldier(simulation.world, FACTIONS.enemy, { x: 0, y: 0, z: -10 });
    api.prepareRewardScenario('no-target');
    assert.equal(gold(), 1200);
    assert.equal(census(simulation.world, FACTIONS.enemy, 'turret'), 0);
    assert.equal([...simulation.world.query(COMPONENTS.soldier)].length, 0);
    assert.equal(scenarios.rewardScenarioEntities.length, 0);
});

test('the health mutators validate and clamp to the maximum', () => {
    const { api, state } = createHarness();
    assert.throws(() => api.setNexusHealth('enemy', 0), { message: 'Start a match before setting a Nexus health' });
    assert.throws(() => api.setHealth(1, 0), { message: 'Start a match before setting an entity health' });
    state.isPlaying = true;
    const simulation = new BattleSimulation();
    state.simulation = simulation;
    const health = simulation.world.getComponent(simulation.enemyBase, COMPONENTS.health);
    assert.ok(health);
    assert.throws(() => api.setNexusHealth('enemy', -1), {
        name: 'RangeError', message: 'Nexus health must be a finite number of zero or more'
    });
    assert.throws(() => api.setHealth(simulation.enemyBase, Number.NaN), {
        name: 'RangeError', message: 'Entity health must be a finite number of zero or more'
    });
    assert.equal(api.setNexusHealth('enemy', 10), undefined);
    assert.equal(health.current, 10);
    api.setHealth(simulation.enemyBase, Number.MAX_SAFE_INTEGER);
    assert.equal(health.current, health.max);
    assert.throws(() => api.setHealth(999_999, 1), { message: 'That entity has no health' });
    simulation.world.removeEntity(simulation.enemyBase);
    assert.throws(() => api.setNexusHealth('enemy', 1), { message: 'That Nexus has already been destroyed' });
});

test('the enemy AI switch is passed to the application as given', () => {
    const { api, log } = createHarness();
    api.setEnemyAiEnabled(false);
    api.setEnemyAiEnabled(true);
    assert.deepEqual(log, ['ai:false', 'ai:true']);
});

test('the stress scenario rejects invalid arguments without touching the game', async () => {
    const { api, log } = createHarness();
    const expected = { name: 'RangeError', message: 'Stress scenario requires a positive count and interval' };
    await assert.rejects(api.runStressScenario(0), expected);
    await assert.rejects(api.runStressScenario(1, 0), expected);
    assert.deepEqual(log, []);
});

test('the stress scenario trains ten soldiers, explodes on the interval and reads 2.5 s after the last', async (t) => {
    const timers = fakeTimers(t);
    const { api, state, settings, explosions, observation, log } = createHarness();
    const result = api.runStressScenario(3, 100);
    const simulation = simulationOf(state);
    assert.deepEqual(settings, [undefined]);
    assert.equal(state.aiEnabled, false);
    assert.equal(state.soldiersTrained, 10);
    assert.equal([...simulation.world.query(COMPONENTS.soldier)].length, 10);
    assert.equal(census(simulation.world, FACTIONS.player, 'barracks'), 0);
    assert.equal(census(simulation.world, FACTIONS.enemy, 'turret'), 3);
    assert.equal(log.filter((entry) => entry === 'declare').length, 10);
    assert.equal(log.filter((entry) => entry === 'forget').length, 10);
    await timers.advance(300);
    assert.deepEqual(explosions, [
        { x: -4, y: 0, z: -2, scale: 0.6 }, { x: -2, y: 0, z: 0, scale: 0.6 }, { x: 0, y: 0, z: 2, scale: 0.6 }
    ]);
    await timers.advance(2499);
    assert.equal(observation.reads, 0);
    await timers.advance(1);
    assert.deepEqual(await result, { sampleCount: 1 });
    assert.equal(timers.pending(), 0);
});

test('the stress scenario reads through its receiver, as the API object it is called on', async (t) => {
    const timers = fakeTimers(t);
    const { api } = createHarness();
    api.read = () => ({ replaced: 1 });
    const result = api.runStressScenario(1, 1);
    await timers.advance(2501);
    assert.deepEqual(await result, { replaced: 1 });

    const detached = api.runStressScenario;
    const rejection = assert.rejects(detached(1, 1), TypeError);
    await timers.advance(2501);
    await rejection;
});
