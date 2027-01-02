/**
 * Development-only observation and sampling of the running game: per-frame metrics, the reading and
 * inspection half of `window.__gameDiagnostics`, the live panel and the visual consistency monitor.
 *
 * The application creates it only under `import.meta.env.DEV`, so none of it ships in production.
 * It reads the game through {@link DiagnosticsHost} and never changes it. Scenario execution and the
 * mutation helpers of the API are in {@link ./diagnosticsScenarios.ts}; {@link ./diagnosticsStartup.ts}
 * runs `?scenario=` and applies `blur=0`.
 */
import * as THREE from 'three';

import type { BattleSimulation, SimulationPhase, SimulationProfiler } from '../game/ecs/BattleSimulation.ts';
import { COMPONENTS as ECS_COMPONENTS, FACTIONS as ECS_FACTIONS } from '../game/ecs/components.ts';
import type { Entity } from '../game/ecs/components.ts';
import type { MatchState } from '../game/match/MatchState.ts';
import type { BattlefieldView, LifecycleCounts } from '../rendering/BattlefieldView.ts';
import type { ProjectileView } from '../rendering/ProjectileView.ts';
import type { ThreeRenderCoordinator } from '../rendering/ThreeRenderCoordinator.ts';
import { DiagnosticsOverlay } from './DiagnosticsOverlay.ts';
import { parseDiagnosticsOptions } from './diagnosticsOptions.ts';
import type { DiagnosticsOptions } from './diagnosticsOptions.ts';
import { countEntities, createEntityCensus } from './entityCensus.ts';
import { MetricRing } from './MetricRing.ts';
import { checkVisualConsistency, describeInconsistencies, isConsistent } from './visualConsistency.ts';
import type { ConsistencyReport } from './visualConsistency.ts';

interface PerformanceWithMemory extends Performance {
    memory?: { usedJSHeapSize: number };
}

/** The part of `window.__gameDiagnostics` that only observes the game. */
export interface DiagnosticsObservation {
    /** Summarizes the latest `latest` frames (every stored frame by default). */
    read(latest?: number): Record<string, number | null>;
    /** Forgets every stored frame so the next read covers only what follows. */
    reset(): void;
    environment(): Record<string, string | number | boolean>;
    /** Throws when the visual registry and the ECS disagree (only between frames). */
    assertConsistency(): void;
    lifecycleCounts(): LifecycleCounts;
    /** Window CSS pixels of the ground point (x, 0, z) as the camera sees it. */
    screenPointFor(x: number, z: number): { x: number; y: number };
    entities(filter?: { faction?: 'player' | 'enemy'; kind?: string }): number[];
    readResources(): {
        geometries: number;
        textures: number;
        sceneGeometries: number;
        sceneMaterials: number;
        effectGeometries: number;
        effectMaterials: number;
    };
}

/** The whole `window.__gameDiagnostics` API: the observation above plus the scenarios and mutators. */
export interface GameDiagnostics extends DiagnosticsObservation {
    runStressScenario(
        explosionCount?: number,
        intervalMs?: number
    ): Promise<Record<string, number | null>>;
    runMatchScenario(options?: {
        difficulty?: 'easy' | 'normal' | 'hard';
        warmupSeconds?: number;
        durationSeconds?: number;
    }): Promise<Record<string, number | null>>;
    runCombatScenario(options?: {
        barracksPerSide?: number;
        warmupSeconds?: number;
        durationSeconds?: number;
    }): Promise<Record<string, number | null>>;
    prepareRewardScenario(mode?: 'ready' | 'insufficient-gold' | 'no-target'): void;
    /**
     * Writes a Nexus's ECS health only; the next frame's death resolution
     * decides the result, so 0 forces the normal victory or defeat flow.
     */
    setNexusHealth(faction: 'player' | 'enemy', value: number): void;
    /** Writes an entity's ECS health only; never removes it nor sets the outcome. */
    setHealth(entity: number, value: number): void;
    setEnemyAiEnabled(enabled: boolean): void;
}

declare global {
    interface Window {
        __gameDiagnostics?: GameDiagnostics;
    }
}

/**
 * Read-only access to the live objects. The application implements it with getters: several of these
 * are assigned after the diagnostics are created or replaced by every match.
 */
export interface DiagnosticsHost {
    readonly simulation: BattleSimulation | null;
    readonly matchState: MatchState;
    readonly gameplayClockMs: number;
    readonly rewardScenarioEntities: readonly Entity[];
    readonly battlefieldView: Pick<BattlefieldView, 'stats' | 'lifecycleCounts' | 'entries' | 'exemptions'>;
    readonly scene: THREE.Scene;
    readonly camera: THREE.PerspectiveCamera;
    readonly renderer: {
        readonly info: {
            readonly render: { readonly calls: number; readonly triangles: number };
            readonly memory: { readonly geometries: number; readonly textures: number };
        };
        readonly domElement: {
            readonly width: number;
            readonly height: number;
            getBoundingClientRect(): { left: number; top: number; width: number; height: number };
        };
        readonly capabilities: { readonly isWebGL2: boolean };
        readonly shadowMap: { readonly enabled: boolean };
        getPixelRatio(): number;
        getContext(): WebGLRenderingContext | WebGL2RenderingContext;
    };
    readonly combatEffects: Pick<ThreeRenderCoordinator['effects'], 'stats'>;
    readonly projectilePool: Pick<ThreeRenderCoordinator['projectiles'], 'stats'>;
    readonly projectileView: Pick<ProjectileView, 'stats'>;
}

/**
 * Creates the diagnostics for one application. Without `?diagnostics=1` every sampling hook does
 * nothing (no clock reads, no allocations); only the visual consistency monitor stays active.
 */
export function createGameDiagnostics(host: DiagnosticsHost, search: string) {
    const enabled = new URLSearchParams(search).get('diagnostics') === '1';
    const options: DiagnosticsOptions | null = enabled ? parseDiagnosticsOptions(search) : null;
    // About one minute of frames at 60 FPS, so a whole scenario fits in one summary.
    const samples = enabled ? new MetricRing(3600) : null;
    let previousFrame = 0;
    // Visual consistency check: last report, throttle clock and the signatures already logged.
    let visualConsistencyReport: ConsistencyReport | null = null;
    let lastVisualCheckMs = -Infinity;
    const reportedVisualInconsistencies = new Set<string>();
    let simulationMs = 0;
    let effectsMs = 0;
    let combatMs = 0;
    let aiMs = 0;
    let aiCalls = 0;
    let aiDecisions = 0;
    const phaseMs = {
        queries: 0,
        targeting: 0,
        movement: 0,
        weapons: 0,
        production: 0,
        resources: 0,
        projectiles: 0
    } satisfies Record<SimulationPhase, number>;
    const profiler: SimulationProfiler | undefined = enabled
        ? {
            now: () => performance.now(),
            record: (phase, milliseconds) => {
                phaseMs[phase] += milliseconds;
            }
        }
        : undefined;
    let overlay: DiagnosticsOverlay | null = null;
    let overlayRefresh: (() => void) | null = null;
    let overlayRefreshedAt = 0;

    function resetFrame(): void {
        simulationMs = 0;
        effectsMs = 0;
        combatMs = 0;
        aiMs = 0;
        aiCalls = 0;
        aiDecisions = 0;
        phaseMs.queries = 0;
        phaseMs.targeting = 0;
        phaseMs.movement = 0;
        phaseMs.weapons = 0;
        phaseMs.production = 0;
        phaseMs.resources = 0;
        phaseMs.projectiles = 0;
    }

    function recordFrame(
        ring: MetricRing,
        now: number,
        frameStart: number,
        renderStart: number,
        gameplayDeltaSeconds: number
    ): void {
        const { renderer, scene, projectileView, battlefieldView } = host;
        const effectStats = host.combatEffects.stats();
        const projectileStats = host.projectilePool.stats();
        ring.record('frameMs', now - previousFrame);
        ring.record('workMs', now - frameStart);
        ring.record('combatMs', combatMs);
        ring.record('simulationMs', simulationMs);
        ring.record('simulationSteps', gameplayDeltaSeconds > 0 ? host.simulation?.lastStepCount ?? 0 : 0);
        ring.record('ecsQueriesMs', phaseMs.queries);
        ring.record('ecsTargetingMs', phaseMs.targeting);
        ring.record('ecsMovementMs', phaseMs.movement);
        ring.record('ecsWeaponsMs', phaseMs.weapons);
        ring.record('ecsProductionMs', phaseMs.production);
        ring.record('ecsResourcesMs', phaseMs.resources);
        ring.record('ecsProjectilesMs', phaseMs.projectiles);
        ring.record('aiMs', aiMs);
        ring.record('aiCalls', aiCalls);
        ring.record('aiDecisions', aiDecisions);
        ring.record('gameplayDeltaSeconds', gameplayDeltaSeconds);
        ring.record('effectsMs', effectsMs);
        // Gameplay work outside the simulation, AI and effects: visual sync, UI, rewards, camera.
        ring.record('gameplayOtherMs', Math.max(
            0,
            combatMs - simulationMs - aiMs - effectsMs
        ));
        ring.record('renderMs', now - renderStart);
        ring.record('drawCalls', renderer.info.render.calls);
        ring.record('triangles', renderer.info.render.triangles);
        ring.record('geometries', renderer.info.memory.geometries);
        ring.record('textures', renderer.info.memory.textures);
        ring.record('sceneObjects', scene.children.length);
        ring.record('particles', effectStats.activeParticles);
        ring.record('shockwaves', effectStats.activeShockwaves);
        ring.record('emitters', effectStats.activeEmitters);
        ring.record('projectiles', projectileView.stats().active);
        ring.record('cachedProjectiles', projectileStats.cached);
        const visuals = battlefieldView.stats();
        const playerSoldiers = visuals.player.tanks + visuals.player.riflemen;
        const enemySoldiers = visuals.enemy.tanks + visuals.enemy.riflemen;
        ring.record('soldiers', playerSoldiers + enemySoldiers);
        ring.record('playerSoldiers', playerSoldiers);
        ring.record('enemySoldiers', enemySoldiers);
    }

    /** Compares the visual registry with the ECS at most once per gameplay second. */
    function runVisualConsistencyCheck(): void {
        const gameplayClockMs = host.gameplayClockMs;
        const simulation = host.simulation;
        if (gameplayClockMs - lastVisualCheckMs < 1000 || !simulation) return;
        lastVisualCheckMs = gameplayClockMs;
        const report = checkVisualConsistency(simulation.world, host.battlefieldView);
        visualConsistencyReport = report;
        if (isConsistent(report)) return;
        const fresh: string[] = [];
        for (const category of Object.keys(report) as Array<keyof ConsistencyReport>) {
            for (const entity of report[category]) {
                const signature = `${category}:${entity}`;
                if (!reportedVisualInconsistencies.has(signature)) {
                    reportedVisualInconsistencies.add(signature);
                    fresh.push(signature);
                }
            }
        }
        if (fresh.length > 0) console.error(describeInconsistencies(report));
    }

    /** Balance of a faction's economy; null without a simulation or once its Nexus is gone. */
    function getFactionGold(faction: 'player' | 'enemy'): number | null {
        const simulation = host.simulation;
        if (!simulation) return null;
        const base = faction === ECS_FACTIONS.player
            ? simulation.playerBase
            : simulation.enemyBase;
        return simulation.world.getComponent(base, ECS_COMPONENTS.economy)?.gold ?? null;
    }

    function createObservation(ring: MetricRing): DiagnosticsObservation {
        const census = createEntityCensus();
        const censusScratch: Entity[] = [];
        const countInconsistencies = (report: ConsistencyReport) => report.missingVisual.length
            + report.orphanVisual.length + report.missingComponent.length + report.kindMismatch.length
            + report.exemptWithVisual.length + report.staleExemption.length;
        const read = (latest?: number): Record<string, number | null> => {
            const { renderer, scene, battlefieldView, matchState, gameplayClockMs, rewardScenarioEntities } = host;
            const effectStats = host.combatEffects.stats();
            const projectileStats = host.projectilePool.stats();
            const average = (key: string) => ring.summary(key, latest).average;
            const maximum = (key: string) => ring.summary(key, latest).maximum;
            const lastOr = (key: string, fallback: number) => {
                const summary = ring.summary(key, latest);
                return summary.count > 0 ? summary.last : fallback;
            };
            const frame = ring.summary('frameMs', latest);
            const gameplaySeconds = average('gameplayDeltaSeconds');
            const simulation = host.simulation;
            if (simulation) countEntities(simulation.world, censusScratch, census);
            const playerNexusHealth = simulation?.world
                .getComponent(simulation.playerBase, ECS_COMPONENTS.health)?.current ?? null;
            const rewardScenarioHealth = simulation
                ? rewardScenarioEntities.reduce((total, entity) => total + (
                    simulation.world.getComponent(entity, ECS_COMPONENTS.health)?.current ?? 0
                ), 0)
                : null;
            const visuals = battlefieldView.stats();
            const factionCounts = (prefix: 'player' | 'enemy') => {
                const counts = census[prefix];
                return simulation
                    ? {
                        [`${prefix}Rifleman`]: counts.rifleman,
                        [`${prefix}Tank`]: counts.tank,
                        [`${prefix}Hq`]: counts.hq,
                        [`${prefix}Generator`]: counts.generator,
                        [`${prefix}Barracks`]: counts.barracks,
                        [`${prefix}Turret`]: counts.turret
                    }
                    : {};
            };
            return {
                sampleCount: frame.count,
                frameMs: frame.average,
                p95FrameMs: frame.p95,
                maxFrameMs: frame.maximum,
                fps: 1000 / Math.max(frame.average, 0.001),
                workMs: average('workMs'),
                p95WorkMs: ring.summary('workMs', latest).p95,
                idleMs: Math.max(0, frame.average - average('workMs')),
                combatMs: average('combatMs'),
                simulationMs: average('simulationMs'),
                simulationSteps: average('simulationSteps'),
                ecsQueriesMs: average('ecsQueriesMs'),
                ecsTargetingMs: average('ecsTargetingMs'),
                ecsMovementMs: average('ecsMovementMs'),
                ecsWeaponsMs: average('ecsWeaponsMs'),
                ecsProductionMs: average('ecsProductionMs'),
                ecsResourcesMs: average('ecsResourcesMs'),
                ecsProjectilesMs: average('ecsProjectilesMs'),
                aiMs: average('aiMs'),
                maxAiMs: maximum('aiMs'),
                aiCallsPerFrame: average('aiCalls'),
                aiDecisionsPerSecond: gameplaySeconds > 0 ? average('aiDecisions') / gameplaySeconds : 0,
                effectsMs: average('effectsMs'),
                gameplayOtherMs: average('gameplayOtherMs'),
                renderMs: average('renderMs'),
                p95RenderMs: ring.summary('renderMs', latest).p95,
                drawCalls: average('drawCalls'),
                maxDrawCalls: maximum('drawCalls'),
                triangles: average('triangles'),
                maxTriangles: maximum('triangles'),
                geometries: lastOr('geometries', renderer.info.memory.geometries),
                textures: lastOr('textures', renderer.info.memory.textures),
                maxGeometries: maximum('geometries'),
                maxTextures: maximum('textures'),
                sceneObjects: lastOr('sceneObjects', scene.children.length),
                maxSceneObjects: maximum('sceneObjects'),
                particles: effectStats.activeParticles,
                maxParticles: maximum('particles'),
                particleSlots: effectStats.particleSlots,
                shockwaves: effectStats.activeShockwaves,
                maxShockwaves: maximum('shockwaves'),
                shockwaveSlots: effectStats.shockwaveSlots,
                emitters: effectStats.activeEmitters,
                maxEmitters: maximum('emitters'),
                emitterSlots: effectStats.emitterSlots,
                effectGeometries: effectStats.geometries,
                effectMaterials: effectStats.materials,
                projectiles: lastOr('projectiles', 0),
                maxProjectiles: maximum('projectiles'),
                cachedProjectiles: projectileStats.cached,
                soldiers: lastOr('soldiers', 0),
                maxSoldiers: maximum('soldiers'),
                playerSoldiers: lastOr('playerSoldiers', visuals.player.tanks + visuals.player.riflemen),
                enemySoldiers: lastOr('enemySoldiers', visuals.enemy.tanks + visuals.enemy.riflemen),
                ecsEntities: simulation ? census.total : null,
                ecsProjectiles: simulation ? census.projectiles : null,
                ...factionCounts('player'),
                ...factionCounts('enemy'),
                playerCombatPoints: matchState.combatPoints.player,
                playerGold: getFactionGold(ECS_FACTIONS.player),
                playerNexusHealth,
                playerShieldRemainingMs: Math.max(0, matchState.rewards.player.shieldUntilMs - gameplayClockMs),
                rewardScenarioHealth,
                activeArtilleryStrikes: matchState.strikes.active.filter((strike) => strike.kind === 'artillery_strike').length,
                activeAirStrikes: matchState.strikes.active.filter((strike) => strike.kind === 'air_strike').length,
                visualInconsistencies: visualConsistencyReport ? countInconsistencies(visualConsistencyReport) : 0,
                memoryBytes: (performance as PerformanceWithMemory).memory?.usedJSHeapSize ?? null
            };
        };
        return {
            read,
            reset() {
                ring.clear();
                previousFrame = 0;
            },
            environment() {
                const { renderer } = host;
                const gl = renderer.getContext();
                const debugInfo = gl.getExtension('WEBGL_debug_renderer_info');
                return {
                    userAgent: navigator.userAgent,
                    gpuVendor: String(gl.getParameter(debugInfo ? debugInfo.UNMASKED_VENDOR_WEBGL : gl.VENDOR)),
                    gpuRenderer: String(gl.getParameter(debugInfo ? debugInfo.UNMASKED_RENDERER_WEBGL : gl.RENDERER)),
                    webgl: renderer.capabilities.isWebGL2 ? 'WebGL2' : 'WebGL1',
                    devicePixelRatio: window.devicePixelRatio,
                    rendererPixelRatio: renderer.getPixelRatio(),
                    viewport: `${window.innerWidth}x${window.innerHeight}`,
                    drawingBuffer: `${renderer.domElement.width}x${renderer.domElement.height}`,
                    antialias: gl.getContextAttributes()?.antialias ?? false,
                    shadows: renderer.shadowMap.enabled,
                    coarsePointer: window.matchMedia('(pointer: coarse)').matches,
                    overlay: overlay !== null
                };
            },
            assertConsistency() {
                const report = checkVisualConsistency(host.simulation?.world, host.battlefieldView);
                if (!isConsistent(report)) throw new Error(describeInconsistencies(report));
            },
            lifecycleCounts: () => host.battlefieldView.lifecycleCounts(),
            screenPointFor(x, z) {
                const point = new THREE.Vector3(x, 0, z).project(host.camera);
                const rect = host.renderer.domElement.getBoundingClientRect();
                return {
                    x: rect.left + (point.x + 1) / 2 * rect.width,
                    y: rect.top + (1 - point.y) / 2 * rect.height
                };
            },
            entities(filter) {
                const world = host.simulation?.world;
                if (!world) return [];
                const found: Entity[] = [];
                world.queryInto(found, [ECS_COMPONENTS.faction]);
                return found.filter((entity) => {
                    if (filter?.faction && world.getComponent(entity, ECS_COMPONENTS.faction) !== filter.faction) return false;
                    if (!filter?.kind) return true;
                    const kind = world.getComponent(entity, ECS_COMPONENTS.building)?.kind
                        ?? world.getComponent(entity, ECS_COMPONENTS.soldierKind);
                    return kind === filter.kind;
                });
            },
            readResources() {
                const geometries = new Set<unknown>();
                const materials = new Set<unknown>();
                host.scene.traverse((object) => {
                    if (!(object instanceof THREE.Mesh)) return;
                    geometries.add(object.geometry);
                    if (Array.isArray(object.material)) for (const material of object.material) materials.add(material);
                    else materials.add(object.material);
                });
                const effectStats = host.combatEffects.stats();
                return {
                    geometries: host.renderer.info.memory.geometries,
                    textures: host.renderer.info.memory.textures,
                    sceneGeometries: geometries.size,
                    sceneMaterials: materials.size,
                    effectGeometries: effectStats.geometries,
                    effectMaterials: effectStats.materials
                };
            }
        };
    }

    const observation = samples ? createObservation(samples) : null;

    // A scenario run keeps the live panel off so it measures like a console run.
    if (observation && options?.overlay && !options.scenario) {
        const panel = new DiagnosticsOverlay(document.body);
        overlay = panel;
        // The overlay summarizes about the last two seconds so its own cost stays small.
        overlayRefresh = () => panel.show(observation.read(120));
    }

    /** The clock for a timed section; 0 without sampling, so a disabled run never reads it. */
    function mark(): number {
        return enabled ? performance.now() : 0;
    }

    return {
        /** Null without `?diagnostics=1`. */
        options,
        /** Null without `?diagnostics=1`: the application then installs no API. */
        observation,
        profiler,
        mark,
        /** Starts a frame: clears the per-frame accumulators and returns its start time. */
        frameStarted(): number {
            const start = mark();
            if (enabled) resetFrame();
            return start;
        },
        aiCalled(): void {
            if (enabled) aiCalls++;
        },
        aiDecided(): void {
            if (enabled) aiDecisions++;
        },
        aiFinished(start: number): void {
            if (enabled) aiMs += performance.now() - start;
        },
        simulationFinished(start: number): void {
            if (enabled) simulationMs = performance.now() - start;
        },
        effectsFinished(start: number): void {
            if (enabled) effectsMs = performance.now() - start;
        },
        combatFinished(start: number): void {
            if (enabled) combatMs = performance.now() - start;
        },
        /** Call right after rendering: stores the frame and refreshes the live panel. */
        frameRendered(frameStart: number, renderStart: number, gameplayDeltaSeconds: number): void {
            if (!samples) return;
            const now = performance.now();
            if (previousFrame > 0) recordFrame(samples, now, frameStart, renderStart, gameplayDeltaSeconds);
            previousFrame = now;
            if (overlayRefresh && now - overlayRefreshedAt >= 500) {
                overlayRefreshedAt = now;
                overlayRefresh();
            }
        },
        checkVisualConsistency: runVisualConsistencyCheck,
        /** A new match starts its consistency check from scratch; stored samples are kept. */
        resetMatch(): void {
            reportedVisualInconsistencies.clear();
            lastVisualCheckMs = -Infinity;
            visualConsistencyReport = null;
        },
        /** The panel, created on demand for a `?scenario=` run. */
        ensureOverlay(): DiagnosticsOverlay {
            overlay ??= new DiagnosticsOverlay(document.body);
            return overlay;
        },
        dispose(): void {
            overlay?.dispose();
        }
    };
}
