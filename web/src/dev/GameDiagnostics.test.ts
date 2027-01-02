import assert from 'node:assert/strict';
import test, { mock } from 'node:test';
import * as THREE from 'three';

import { BattleSimulation } from '../game/ecs/BattleSimulation.ts';
import { COMPONENTS } from '../game/ecs/components.ts';
import type { Entity } from '../game/ecs/components.ts';
import { createMatchState } from '../game/match/MatchState.ts';
import type { VisualKind } from '../rendering/BattlefieldView.ts';
import { createGameDiagnostics } from './GameDiagnostics.ts';
import type { DiagnosticsHost } from './GameDiagnostics.ts';

/** A host of doubles; `overlay=0` keeps the DOM panel out of these Node tests. */
function createHost() {
    const state: { simulation: BattleSimulation | null; gameplayClockMs: number } = {
        simulation: null,
        gameplayClockMs: 0
    };
    const entries: Array<[Entity, VisualKind]> = [];
    const matchState = createMatchState();
    const faction = () => ({ tanks: 1, riflemen: 2, structures: 1 });
    const host: DiagnosticsHost = {
        get simulation() { return state.simulation; },
        get gameplayClockMs() { return state.gameplayClockMs; },
        matchState,
        rewardScenarioEntities: [],
        battlefieldView: {
            stats: () => ({ player: faction(), enemy: faction(), remains: 0 }),
            lifecycleCounts: () => ({
                built: 0, produced: 0, unitDied: 0, structureDestroyed: 0, sold: 0, discarded: 0, clears: 0
            }),
            entries: () => entries.values(),
            exemptions: () => new Set<Entity>()
        },
        scene: new THREE.Scene(),
        camera: new THREE.PerspectiveCamera(),
        renderer: {
            info: { render: { calls: 7, triangles: 90 }, memory: { geometries: 3, textures: 2 } },
            domElement: {
                width: 100,
                height: 50,
                getBoundingClientRect: () => ({ left: 0, top: 0, width: 100, height: 50 })
            },
            capabilities: { isWebGL2: true },
            shadowMap: { enabled: false },
            getPixelRatio: () => 1,
            getContext: () => { throw new Error('No WebGL in Node'); }
        },
        combatEffects: {
            stats: () => ({
                particleSlots: 0, shockwaveSlots: 0, emitterSlots: 0, activeParticles: 4,
                activeShockwaves: 0, activeEmitters: 0, activeLights: 0, lightSlots: 0, geometries: 0, materials: 0
            })
        },
        projectilePool: { stats: () => ({ active: 0, cached: 5 }) },
        projectileView: { stats: () => ({ active: 6 }) }
    };
    return { host, state };
}

/** Controls `performance.now` and counts how often it is read. */
function fakeClock() {
    const clock = { now: 1000, reads: 0 };
    mock.method(performance, 'now', () => {
        clock.reads++;
        return clock.now;
    });
    return clock;
}

test.afterEach(() => mock.restoreAll());

test('without ?diagnostics=1 the hooks never read the clock and there is no API', () => {
    const clock = fakeClock();
    const diagnostics = createGameDiagnostics(createHost().host, '?overlay=1');
    assert.equal(diagnostics.options, null);
    assert.equal(diagnostics.observation, null);
    assert.equal(diagnostics.profiler, undefined);
    const start = diagnostics.frameStarted();
    assert.equal(start, 0);
    assert.equal(diagnostics.mark(), 0);
    diagnostics.aiCalled();
    diagnostics.aiDecided();
    diagnostics.aiFinished(0);
    diagnostics.simulationFinished(0);
    diagnostics.effectsFinished(0);
    diagnostics.combatFinished(0);
    diagnostics.frameRendered(start, 0, 0.1);
    assert.equal(clock.reads, 0);
});

test('frames are summarised from the second one on, over the requested window, until reset', () => {
    const clock = fakeClock();
    const diagnostics = createGameDiagnostics(createHost().host, '?diagnostics=1&overlay=0');
    const observation = diagnostics.observation;
    assert.ok(observation);
    const frame = (durationMs: number, aiDecision: boolean) => {
        clock.now += durationMs;
        const start = diagnostics.frameStarted();
        diagnostics.aiCalled();
        if (aiDecision) diagnostics.aiDecided();
        const simulationStart = diagnostics.mark();
        clock.now += 2;
        diagnostics.simulationFinished(simulationStart);
        diagnostics.profiler?.record('movement', 1.5);
        diagnostics.frameRendered(start, diagnostics.mark(), 0.5);
    };
    frame(10, true);
    assert.equal(observation.read().sampleCount, 0);
    frame(10, true);
    frame(30, false);
    const all = observation.read();
    assert.equal(all.sampleCount, 2);
    assert.equal(all.frameMs, 22);
    assert.equal(all.simulationMs, 2);
    // Per-frame accumulators start from zero each frame.
    assert.equal(all.ecsMovementMs, 1.5);
    assert.equal(all.aiCallsPerFrame, 1);
    assert.equal(all.aiDecisionsPerSecond, 1);
    assert.equal(all.drawCalls, 7);
    assert.equal(all.projectiles, 6);
    assert.equal(all.cachedProjectiles, 5);
    assert.equal(all.soldiers, 6);
    assert.equal(observation.read(1).frameMs, 32);
    observation.reset();
    assert.equal(observation.read().sampleCount, 0);
    frame(10, false);
    assert.equal(observation.read().sampleCount, 0);
});

test('the reading follows the live simulation, with per-faction keys only while there is one', () => {
    const { host, state } = createHost();
    const observation = createGameDiagnostics(host, '?diagnostics=1&overlay=0').observation;
    assert.ok(observation);
    const menu = observation.read();
    assert.equal(menu.playerGold, null);
    assert.equal(menu.ecsEntities, null);
    assert.equal('playerHq' in menu, false);
    assert.deepEqual(observation.entities(), []);

    const simulation = new BattleSimulation({ enemyBaseIncome: 1 });
    state.simulation = simulation;
    const playing = observation.read();
    assert.equal(playing.playerHq, 1);
    assert.equal(playing.enemyHq, 1);
    assert.equal(playing.playerGold, simulation.world.getComponent(simulation.playerBase, COMPONENTS.economy)?.gold);
    assert.deepEqual(observation.entities({ faction: 'player', kind: 'hq' }), [simulation.playerBase]);
});

test('the consistency monitor runs without diagnostics, once per second and once per finding', () => {
    const error = mock.method(console, 'error', () => {});
    const { host, state } = createHost();
    const diagnostics = createGameDiagnostics(host, '');
    diagnostics.checkVisualConsistency();
    assert.equal(error.mock.callCount(), 0);

    // The Nexuses have no visual in the double registry, so every check finds them.
    state.simulation = new BattleSimulation({ enemyBaseIncome: 1 });
    diagnostics.checkVisualConsistency();
    assert.equal(error.mock.callCount(), 1);
    state.gameplayClockMs = 5000;
    diagnostics.checkVisualConsistency();
    assert.equal(error.mock.callCount(), 1);
    diagnostics.resetMatch();
    state.gameplayClockMs = 0;
    diagnostics.checkVisualConsistency();
    assert.equal(error.mock.callCount(), 2);
    diagnostics.resetMatch();
    diagnostics.checkVisualConsistency();
    state.gameplayClockMs = 999;
    const found = mock.method(host.battlefieldView, 'entries');
    diagnostics.checkVisualConsistency();
    assert.equal(found.mock.callCount(), 0);
    state.gameplayClockMs = 1000;
    diagnostics.checkVisualConsistency();
    assert.equal(found.mock.callCount(), 1);
});

test('the reading reports the last check and assertConsistency throws on a mismatch', () => {
    mock.method(console, 'error', () => {});
    const { host, state } = createHost();
    const diagnostics = createGameDiagnostics(host, '?diagnostics=1&overlay=0');
    const observation = diagnostics.observation;
    assert.ok(observation);
    observation.assertConsistency();
    state.simulation = new BattleSimulation({ enemyBaseIncome: 1 });
    diagnostics.checkVisualConsistency();
    assert.equal(observation.read().visualInconsistencies, 2);
    assert.throws(() => observation.assertConsistency(), /missingVisual/);
    diagnostics.resetMatch();
    assert.equal(observation.read().visualInconsistencies, 0);
});

test('host references are read when used, so late assignment and replacement are seen', () => {
    const { host } = createHost();
    const doubles = host.battlefieldView;
    let view: DiagnosticsHost['battlefieldView'] | undefined;
    let matchState = createMatchState();
    Object.defineProperty(host, 'battlefieldView', { get: () => view });
    Object.defineProperty(host, 'matchState', { get: () => matchState });
    // As in the application: there is no view yet when the diagnostics are created.
    const observation = createGameDiagnostics(host, '?diagnostics=1&overlay=0').observation;
    assert.ok(observation);

    view = doubles;
    assert.equal(observation.lifecycleCounts().built, 0);
    view = { ...doubles, lifecycleCounts: () => ({ ...doubles.lifecycleCounts(), built: 4 }) };
    assert.equal(observation.lifecycleCounts().built, 4);

    // A new match replaces its state.
    matchState = createMatchState();
    matchState.combatPoints.player = 12;
    assert.equal(observation.read().playerCombatPoints, 12);
});

test('a frame that runs no gameplay records none of the previous frame gameplay time', () => {
    const clock = fakeClock();
    const diagnostics = createGameDiagnostics(createHost().host, '?diagnostics=1&overlay=0');
    const observation = diagnostics.observation;
    assert.ok(observation);
    const playingFrame = () => {
        const start = diagnostics.frameStarted();
        const combatStart = diagnostics.mark();
        const aiStart = diagnostics.mark();
        clock.now += 1;
        diagnostics.aiFinished(aiStart);
        const simulationStart = diagnostics.mark();
        clock.now += 2;
        diagnostics.simulationFinished(simulationStart);
        const effectsStart = diagnostics.mark();
        clock.now += 3;
        diagnostics.effectsFinished(effectsStart);
        clock.now += 4;
        diagnostics.combatFinished(combatStart);
        diagnostics.frameRendered(start, diagnostics.mark(), 0.5);
    };
    const times = () => {
        const { combatMs, aiMs, simulationMs, effectsMs, gameplayOtherMs } = observation.read(1);
        return { combatMs, aiMs, simulationMs, effectsMs, gameplayOtherMs };
    };
    playingFrame(); // The first frame is never recorded.
    playingFrame();
    assert.deepEqual(times(), { combatMs: 10, aiMs: 1, simulationMs: 2, effectsMs: 3, gameplayOtherMs: 4 });

    // Menu, pause and match ending call none of the gameplay hooks.
    const idleStart = diagnostics.frameStarted();
    diagnostics.frameRendered(idleStart, diagnostics.mark(), 0);
    assert.deepEqual(times(), { combatMs: 0, aiMs: 0, simulationMs: 0, effectsMs: 0, gameplayOtherMs: 0 });
});
