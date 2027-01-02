/**
 * Development-only scenarios and mutators of `window.__gameDiagnostics`: the half of the API that changes
 * the game. The observation half is in {@link ./GameDiagnostics.ts}.
 *
 * The application creates it only under `import.meta.env.DEV`, so none of it ships in production. It
 * changes the game only through {@link DiagnosticsHost} and the domain functions it imports.
 */
import * as THREE from 'three';

import type { BattleSimulation } from '../game/ecs/BattleSimulation.ts';
import { COMPONENTS as ECS_COMPONENTS, FACTIONS as ECS_FACTIONS } from '../game/ecs/components.ts';
import type { Entity, Position } from '../game/ecs/components.ts';
import { ENEMY_BASE_POSITION, PLAYER_BASE_POSITION } from '../game/ecs/initialBattle.ts';
import { requestUnitProduction } from '../game/ecs/systems.ts';
import { liveFactories } from '../game/commands/trainCommand.ts';
import type { MatchState } from '../game/match/MatchState.ts';
import { clearStrikes } from '../game/match/rewardExecution.ts';
import type { BattlefieldView } from '../rendering/BattlefieldView.ts';
import type { RewardEffectsView } from '../rendering/RewardEffectsView.ts';
import type { BuildingType, MissionSettings } from '../ui/contracts.ts';
import { placeDiagnosticStructure } from './diagnosticStructures.ts';
import type { DiagnosticsObservation, GameDiagnostics } from './GameDiagnostics.ts';

/**
 * What the scenarios need from the application. The live objects are read through getters: the views are
 * assigned after the scenarios are created and the simulation and match state are replaced by every match.
 */
export interface DiagnosticsHost {
    /** True while a match is running: not in the menu, paused or over. */
    readonly isPlaying: boolean;
    readonly simulation: BattleSimulation | null;
    readonly matchState: MatchState;
    readonly gameplayClockMs: number;
    readonly battlefieldView: Pick<BattlefieldView,
        'structureBuilt' | 'removedWithoutEffects' | 'declareWithoutVisual' | 'forgetWithoutVisual' | 'unitsProduced'>;
    readonly rewardEffectsView: Pick<RewardEffectsView, 'clear'>;
    /** Without settings, starts a match with the mission chosen in the menu. */
    startNewGame(settings?: MissionSettings): void;
    setEnemyAiEnabled(enabled: boolean): void;
    syncShields(): void;
    invalidateRewards(): void;
    addSoldiersTrained(count: number): void;
    cinematicExplosion(position: THREE.Vector3, scale: number): void;
}

export interface DiagnosticsScenarios {
    readonly operations: Omit<GameDiagnostics, keyof DiagnosticsObservation>;
    /** The turrets the reward scenario placed as targets, for the reading to report their health. */
    readonly rewardScenarioEntities: readonly Entity[];
    /** Forgets the entities of the match being discarded. */
    matchTornDown(): void;
}

export function createDiagnosticsScenarios(
    host: DiagnosticsHost,
    observation: Pick<DiagnosticsObservation, 'read' | 'reset'>,
    placeStructure: typeof placeDiagnosticStructure = placeDiagnosticStructure
): DiagnosticsScenarios {
    let rewardScenarioEntities: Entity[] = [];
    const waitSeconds = (seconds: number) => new Promise<void>((resolve) => {
        window.setTimeout(resolve, seconds * 1000);
    });
    /** A side's structure, placed without validation or cost (scenario use only). */
    const spawnScenarioStructure = (type: BuildingType, isPlayer: boolean, position: Position) => {
        const simulation = host.simulation;
        if (!simulation) throw new Error('Start a match before placing scenario structures');
        const faction = isPlayer ? ECS_FACTIONS.player : ECS_FACTIONS.enemy;
        const entity = placeStructure(simulation.world, faction, type, position);
        host.battlefieldView.structureBuilt(entity);
        return entity;
    };
    /** C11: a scenario deletes an entity directly, so it tells the view itself. */
    const discardEntity = (entity: Entity) => {
        const simulation = host.simulation;
        if (!simulation) throw new Error('Start a match before discarding scenario entities');
        simulation.world.removeEntity(entity);
        host.battlefieldView.removedWithoutEffects(entity, 'diagnostic');
    };
    // `runStressScenario` reads through `this`, the object the application spreads these into.
    const operations: DiagnosticsScenarios['operations'] & ThisType<GameDiagnostics> = {
        // 25 s by default: an idle player usually loses a Normal match within 35-40 s.
        async runMatchScenario({ difficulty = 'normal', warmupSeconds = 5, durationSeconds = 25 } = {}) {
            host.startNewGame({ difficulty, mode: 'ai' });
            await waitSeconds(warmupSeconds);
            observation.reset();
            await waitSeconds(durationSeconds);
            return observation.read();
        },
        async runCombatScenario({ barracksPerSide = 4, warmupSeconds = 10, durationSeconds = 30 } = {}) {
            if (!Number.isInteger(barracksPerSide) || barracksPerSide < 1) {
                throw new RangeError('Combat scenario needs at least one barracks per side');
            }
            host.startNewGame({ difficulty: 'normal', mode: 'ai' });
            host.setEnemyAiEnabled(false);
            const simulation = host.simulation;
            if (!simulation) throw new Error('The battle simulation was not initialized');
            for (const base of [simulation.playerBase, simulation.enemyBase]) {
                const economy = simulation.world.getComponent(base, ECS_COMPONENTS.economy);
                if (!economy) throw new Error('Combat scenario requires initialized faction economies');
                economy.gold = 1_000_000;
            }
            // Mirrored layout: generators behind the Nexus, barracks in front of it, turrets ahead.
            for (const isPlayer of [true, false]) {
                const side = isPlayer ? 1 : -1;
                for (const x of [-12, 12]) {
                    spawnScenarioStructure('generator', isPlayer, { x, y: 0, z: side * 68 });
                    spawnScenarioStructure('turret', isPlayer, { x, y: 0, z: side * 30 });
                }
                for (let index = 0; index < barracksPerSide; index++) {
                    const x = (index - (barracksPerSide - 1) / 2) * 10;
                    spawnScenarioStructure('barracks', isPlayer, { x, y: 0, z: side * 42 });
                }
            }
            // Keep every barracks busy: three riflemen for every tank.
            let ordersPlaced = 0;
            const feeder = window.setInterval(() => {
                if (!host.isPlaying || host.simulation !== simulation) return;
                for (const faction of [ECS_FACTIONS.player, ECS_FACTIONS.enemy]) {
                    for (const factory of liveFactories(simulation.world, faction)) {
                        if (simulation.world.getComponent(factory, ECS_COMPONENTS.production)?.order) continue;
                        const accepted = requestUnitProduction(
                            simulation.world,
                            factory,
                            faction === ECS_FACTIONS.player ? simulation.playerBase : simulation.enemyBase,
                            ordersPlaced % 4 === 3 ? 'tank' : 'rifleman'
                        ).accepted;
                        if (accepted) ordersPlaced++;
                    }
                }
            }, 250);
            try {
                await waitSeconds(warmupSeconds);
                observation.reset();
                await waitSeconds(durationSeconds);
            } finally {
                window.clearInterval(feeder);
            }
            return observation.read();
        },
        prepareRewardScenario(mode = 'ready') {
            if (!host.isPlaying || !host.simulation) {
                throw new Error('Start a match before preparing the reward scenario');
            }
            host.setEnemyAiEnabled(false);
            clearStrikes(host.matchState);
            host.matchState.rewards.player.strikeActiveUntilMs = {};
            host.rewardEffectsView.clear();
            host.matchState.rewards.player.cooldownUntilMs = host.gameplayClockMs;
            host.matchState.rewards.player.shieldUntilMs = 0;
            host.syncShields();
            const { world } = host.simulation;
            for (const entity of world.query(ECS_COMPONENTS.building, ECS_COMPONENTS.faction)) {
                if (world.getComponent(entity, ECS_COMPONENTS.faction) !== ECS_FACTIONS.enemy) continue;
                if (world.getComponent(entity, ECS_COMPONENTS.building)?.kind === 'hq') continue;
                discardEntity(entity);
            }
            rewardScenarioEntities = [];
            if (mode === 'no-target') {
                for (const entity of world.query(ECS_COMPONENTS.soldier, ECS_COMPONENTS.faction)) {
                    if (world.getComponent(entity, ECS_COMPONENTS.faction) === ECS_FACTIONS.enemy) discardEntity(entity);
                }
            }
            const playerEconomy = host.simulation.world.getComponent(
                host.simulation.playerBase,
                ECS_COMPONENTS.economy
            );
            if (!playerEconomy) throw new Error('Player economy is unavailable in the reward scenario');
            playerEconomy.gold = mode === 'insufficient-gold' ? 0 : 1200;
            host.matchState.combatPoints.player = 100;
            if (mode !== 'no-target') {
                for (const x of [-56, -25, 7, 38]) {
                    rewardScenarioEntities.push(spawnScenarioStructure('turret', false, { x, y: 0, z: -15 }));
                }
                rewardScenarioEntities.push(spawnScenarioStructure('turret', false, { x: 0, y: 0, z: 30 }));
            }
            host.invalidateRewards();
        },
        setNexusHealth(faction, value) {
            if (!host.isPlaying || !host.simulation) {
                throw new Error('Start a match before setting a Nexus health');
            }
            if (!Number.isFinite(value) || value < 0) {
                throw new RangeError('Nexus health must be a finite number of zero or more');
            }
            const base = faction === ECS_FACTIONS.player ? host.simulation.playerBase : host.simulation.enemyBase;
            const health = host.simulation.world.getComponent(base, ECS_COMPONENTS.health);
            if (!health) throw new Error('That Nexus has already been destroyed');
            health.current = Math.min(value, health.max);
        },
        setHealth(entity, value) {
            if (!host.isPlaying || !host.simulation) {
                throw new Error('Start a match before setting an entity health');
            }
            if (!Number.isFinite(value) || value < 0) {
                throw new RangeError('Entity health must be a finite number of zero or more');
            }
            const health = host.simulation.world.getComponent(entity, ECS_COMPONENTS.health);
            if (!health) throw new Error('That entity has no health');
            health.current = Math.min(value, health.max);
        },
        setEnemyAiEnabled(enabled) {
            host.setEnemyAiEnabled(enabled);
        },
        async runStressScenario(explosionCount = 30, intervalMs = 200) {
            if (!Number.isInteger(explosionCount) || explosionCount < 1
                || !Number.isFinite(intervalMs) || intervalMs < 1) {
                throw new RangeError('Stress scenario requires a positive count and interval');
            }
            host.startNewGame();
            host.setEnemyAiEnabled(false);
            const simulation = host.simulation;
            if (!simulation) throw new Error('The battle simulation was not initialized');
            const playerEconomy = simulation.world.getComponent(
                simulation.playerBase,
                ECS_COMPONENTS.economy
            );
            const enemyEconomy = simulation.world.getComponent(
                simulation.enemyBase,
                ECS_COMPONENTS.economy
            );
            if (!playerEconomy || !enemyEconomy) {
                throw new Error('Stress scenario requires initialized faction economies');
            }
            playerEconomy.gold = 500;
            enemyEconomy.gold = 500;
            const testFactories: Entity[] = [];
            for (let index = 0; index < 5; index++) {
                const x = (index - 2) * 1.4;
                // Invisible factories inside each Nexus: no visual, as before.
                const playerFactory = placeStructure(
                    simulation.world,
                    ECS_FACTIONS.player,
                    'barracks',
                    { x, y: 0, z: PLAYER_BASE_POSITION.z }
                );
                const enemyFactory = placeStructure(
                    simulation.world,
                    ECS_FACTIONS.enemy,
                    'barracks',
                    { x, y: 0, z: ENEMY_BASE_POSITION.z }
                );
                host.battlefieldView.declareWithoutVisual(playerFactory);
                host.battlefieldView.declareWithoutVisual(enemyFactory);
                testFactories.push(playerFactory, enemyFactory);
                const playerOrder = requestUnitProduction(
                    simulation.world,
                    playerFactory,
                    simulation.playerBase,
                    'rifleman',
                    { x, y: 0, z: 4 }
                );
                const enemyOrder = requestUnitProduction(
                    simulation.world,
                    enemyFactory,
                    simulation.enemyBase,
                    'rifleman',
                    { x, y: 0, z: -4 }
                );
                if (!playerOrder.accepted || !enemyOrder.accepted) {
                    throw new Error('Stress scenario failed to accept a production order');
                }
            }
            for (let index = 0; index < 21; index++) simulation.advance(0.1);
            host.addSoldiersTrained(host.battlefieldView.unitsProduced(simulation.drainProductionEvents()));
            for (const factory of testFactories) {
                simulation.world.removeEntity(factory);
                host.battlefieldView.forgetWithoutVisual(factory);
            }
            for (const x of [-5, 0, 5]) spawnScenarioStructure('turret', false, { x, y: 0, z: 0 });
            observation.reset();
            let explosionIndex = 0;
            await new Promise((resolve) => {
                const timer = window.setInterval(() => {
                    host.cinematicExplosion(
                        new THREE.Vector3((explosionIndex % 5 - 2) * 2, 0, (explosionIndex % 3 - 1) * 2),
                        0.6
                    );
                    explosionIndex++;
                    if (explosionIndex >= explosionCount) {
                        window.clearInterval(timer);
                        window.setTimeout(resolve, 2500);
                    }
                }, intervalMs);
            });
            return this.read();
        }
    };

    return {
        operations,
        get rewardScenarioEntities() { return rewardScenarioEntities; },
        matchTornDown() {
            rewardScenarioEntities = [];
        }
    };
}
