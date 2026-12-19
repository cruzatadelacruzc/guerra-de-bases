import * as THREE from 'three';
import { COMPONENTS as ECS_COMPONENTS, FACTIONS as ECS_FACTIONS } from './game/ecs/components.ts';
import type { Entity, Position } from './game/ecs/components.ts';
import { BattleSimulation } from './game/ecs/BattleSimulation.ts';
import { NO_INTERACTION, nextInteractionMode } from './game/InteractionMode.ts';
import type { InteractionEvent, InteractionMode } from './game/InteractionMode.ts';
import type { SimulationPhase, SimulationProfiler } from './game/ecs/BattleSimulation.ts';
import { visitCombatPositions } from './game/ecs/combatFocus.ts';
import { ENEMY_BASE_POSITION, PLAYER_BASE_POSITION, SOLDIER_PRODUCTION } from './game/ecs/initialBattle.ts';
import { requestUnitProduction } from './game/ecs/systems.ts';
import type { ProductionOverrides } from './game/ecs/systems.ts';
import { EnemyAiController } from './game/ai/EnemyAiController.ts';
import type { EnemyAiTurn } from './game/ai/enemyAi.ts';
import { getEnemyAiProfile } from './game/ai/enemyAiProfile.ts';
import { buildEnemyAiSnapshot } from './game/ai/aiSnapshot.ts';
import { executeEnemyTurn } from './game/ai/executeEnemyTurn.ts';
import type { CommandContext } from './game/commands/CommandContext.ts';
import { activateReward, rewardTargetCandidates } from './game/commands/rewardCommand.ts';
import type { RewardRejection } from './game/commands/rewardCommand.ts';
import { buildStructure, sellRefund, sellStructure } from './game/commands/structureCommands.ts';
import { validatePlacement } from './game/commands/placement.ts';
import { idleFactories, liveFactories, trainUnit as trainUnitCommand } from './game/commands/trainCommand.ts';
import { placeDiagnosticStructure } from './dev/diagnosticStructures.ts';
import { NEXUS_HEALTH } from './game/definitions/structures.ts';
import { GameFrameLoop } from './game/GameFrameLoop.ts';
import type { FrameTiming } from './game/GameFrameLoop.ts';
import { exceedsTapTolerance, GameInputController, isDoubleTap, type TapSample } from './game/GameInputController.ts';
import { GameSession } from './game/GameSession.ts';
import { DeathResolver } from './game/match/DeathResolver.ts';
import { createMatchState } from './game/match/MatchState.ts';
import { advanceStrikes, clearStrikes } from './game/match/rewardExecution.ts';
import type { StrikeEvent } from './game/match/rewardExecution.ts';
import { activeShieldZones, createShieldPolicy, shieldStateKey } from './game/match/shield.ts';
import type { ShieldPolicy } from './game/match/shield.ts';
import { unlockEventsFor } from './game/match/unlockEvents.ts';
import { createNexusDamageAlert } from './game/nexusDamageAlert.ts';
import { createHapticFeedback, createPlatformVibrate } from './platform/HapticFeedback.ts';
import {
    AIR_STRIKE_FLIGHT_SECONDS,
    ARTILLERY_SHELL_FLIGHT_SECONDS,
    ENEMY_AIR_STRIKE_HEADING,
    getDifficultyProfile,
    type RewardId,
    type StrikeAim
} from './game/rewardSystem.ts';
import { HudPresenter, type HudPresenterInput } from './ui/hud/HudPresenter.ts';
import { structurePresentation } from './ui/hud/actionCatalog.ts';
import { formatPercent } from './ui/hud/hudFormat.ts';
import { ThreeRenderCoordinator } from './rendering/ThreeRenderCoordinator.ts';
import type {
    BuildingType,
    GameUiPort,
    UnitType,
    UnlockView
} from './ui/contracts.ts';
import type { MapCameraController } from './rendering/MapCameraController.ts';
import { createBattlefieldTerrain, MenuSoldiers, type BattlefieldTerrain } from './rendering/battlefieldScene.ts';
import { applyCameraShake, CAMERA_SHAKE_DECAY_PER_SECOND } from './rendering/cameraShake.ts';
import { airStrikeShots, artilleryShots } from './rendering/strikeCinematics.ts';
import { BattlefieldView } from './rendering/BattlefieldView.ts';
import type { ExplosionCue, LifecycleCounts } from './rendering/BattlefieldView.ts';
import { ProjectileView } from './rendering/ProjectileView.ts';
import type { ShotKind } from './rendering/ProjectileView.ts';
import { PlacementGhost } from './rendering/PlacementGhost.ts';
import { RewardEffectsView } from './rendering/RewardEffectsView.ts';
import { ShieldFeedback } from './rendering/ShieldFeedback.ts';
import { ShieldRippleView } from './rendering/ShieldRippleView.ts';
import { DiagnosticsOverlay, formatDiagnosticsResult } from './dev/DiagnosticsOverlay.ts';
import { parseDiagnosticsOptions } from './dev/diagnosticsOptions.ts';
import { disableBackdropBlur } from './dev/backdropBlur.ts';
import { countEntities, createEntityCensus } from './dev/entityCensus.ts';
import { MetricRing } from './dev/MetricRing.ts';
import { checkVisualConsistency, describeInconsistencies, isConsistent } from './dev/visualConsistency.ts';
import type { ConsistencyReport } from './dev/visualConsistency.ts';

const STRUCTURE_GONE_MESSAGE = 'La estructura ya no existe';

interface AudioWindow extends Window {
    webkitAudioContext?: typeof AudioContext;
}

interface PerformanceWithMemory extends Performance {
    memory?: { usedJSHeapSize: number };
}

interface GameDiagnostics {
    /** Summarizes the latest `latest` frames (every stored frame by default). */
    read(latest?: number): Record<string, number | null>;
    /** Forgets every stored frame so the next read covers only what follows. */
    reset(): void;
    environment(): Record<string, string | number | boolean>;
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
    /** Throws when the visual registry and the ECS disagree (only between frames). */
    assertConsistency(): void;
    lifecycleCounts(): LifecycleCounts;
    /** Window CSS pixels of the ground point (x, 0, z) as the camera sees it. */
    screenPointFor(x: number, z: number): { x: number; y: number };
    /** Writes an entity's ECS health only; never removes it nor sets the outcome. */
    setHealth(entity: number, value: number): void;
    setEnemyAiEnabled(enabled: boolean): void;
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

declare global {
    interface Window {
        __gameDiagnostics?: GameDiagnostics;
    }
}

interface SoundEffects {
    ctx: AudioContext | null;
    noiseBuffers: Map<number, AudioBuffer>;
    init(): void;
    playBuild(): void;
    playRifleShot(): void;
    playHeavyCannon(): void;
    playCinematicExplosion(isNuclear?: boolean): void;
    playShellWhistle(flightSeconds: number): void;
    playJetFlyby(durationSeconds: number): void;
    playAirRaidSiren(): void;
    getNoiseBuffer(durationSeconds: number): AudioBuffer | null;
    suspend(): void;
    resume(): void;
}

interface UnlockEvent {
    definition?: { title?: string };
}

interface UnlockService {
    readonly unlocked: ReadonlySet<string>;
    resetProgress(): void;
    recordEvent(eventName: string, payload?: Record<string, unknown>): void;
    isUnlocked(id: string): boolean;
    hasTemporary(id: string): boolean;
    consumeTemporary(id: string): boolean;
    getAvailable(): Array<UnlockView & { meta?: { description?: string } }>;
    on(
        eventName: 'unlocked' | 'expired' | 'consumed',
        listener: (event: UnlockEvent) => void
    ): () => void;
}

export function createGameRuntime(ui: GameUiPort, unlocks: UnlockService) {
    const session = new GameSession();
    let renderCoordinator: ThreeRenderCoordinator;
    let frameLoop: GameFrameLoop;
    let inputController: GameInputController;
    const unlockSubscriptions: Array<() => void> = [];

    // Nuclear Explosion Sequence Timer & Victory Modal Delay
    let hqExplodingSequence = false;
    let hqExplodeTimer = 0;
    let pendingVictoryState = false;
    let matchEndTimeout: number | undefined;

    // Combat points, kill streaks, counters and the result: decided by the match layer
    let matchState = createMatchState();
    const deathResolver = new DeathResolver();

    const haptics = createHapticFeedback({ vibrate: createPlatformVibrate(), now: () => performance.now() });
    const nexusDamageAlert = createNexusDamageAlert();

    const SFX: SoundEffects = {
        ctx: null,
        noiseBuffers: new Map<number, AudioBuffer>(),
        init: function() {
            if (!this.ctx) {
                const AudioContextConstructor = window.AudioContext || (window as AudioWindow).webkitAudioContext;
                if (AudioContextConstructor) this.ctx = new AudioContextConstructor();
            }
            if (this.ctx && this.ctx.state === 'suspended') {
                this.ctx.resume();
            }
        },
        playBuild: function() {
            if (!this.ctx) return;
            const osc = this.ctx.createOscillator();
            const gain = this.ctx.createGain();
            osc.type = 'sine';
            osc.frequency.setValueAtTime(440, this.ctx.currentTime);
            osc.frequency.exponentialRampToValueAtTime(880, this.ctx.currentTime + 0.15);
            gain.gain.setValueAtTime(0.2, this.ctx.currentTime);
            gain.gain.exponentialRampToValueAtTime(0.01, this.ctx.currentTime + 0.15);
            osc.connect(gain);
            gain.connect(this.ctx.destination);
            osc.start();
            osc.stop(this.ctx.currentTime + 0.15);
        },
        playRifleShot: function() {
            if (!this.ctx) return;
            const osc = this.ctx.createOscillator();
            const gain = this.ctx.createGain();
            osc.type = 'sawtooth';
            osc.frequency.setValueAtTime(320, this.ctx.currentTime);
            osc.frequency.exponentialRampToValueAtTime(50, this.ctx.currentTime + 0.08);
            gain.gain.setValueAtTime(0.12, this.ctx.currentTime);
            gain.gain.exponentialRampToValueAtTime(0.01, this.ctx.currentTime + 0.08);
            osc.connect(gain);
            gain.connect(this.ctx.destination);
            osc.start();
            osc.stop(this.ctx.currentTime + 0.08);
        },
        playHeavyCannon: function() {
            if (!this.ctx) return;
            const osc = this.ctx.createOscillator();
            const gain = this.ctx.createGain();
            osc.type = 'triangle';
            osc.frequency.setValueAtTime(150, this.ctx.currentTime);
            osc.frequency.exponentialRampToValueAtTime(25, this.ctx.currentTime + 0.28);
            gain.gain.setValueAtTime(0.35, this.ctx.currentTime);
            gain.gain.exponentialRampToValueAtTime(0.01, this.ctx.currentTime + 0.28);
            osc.connect(gain);
            gain.connect(this.ctx.destination);
            osc.start();
            osc.stop(this.ctx.currentTime + 0.28);
        },
        getNoiseBuffer: function(durationSeconds: number) {
            if (!this.ctx) return null;
            let buffer = this.noiseBuffers.get(durationSeconds);
            if (!buffer) {
                const bufferSize = this.ctx.sampleRate * durationSeconds;
                buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
                const data = buffer.getChannelData(0);
                for (let i = 0; i < bufferSize; i++) {
                    data[i] = Math.random() * 2 - 1;
                }
                this.noiseBuffers.set(durationSeconds, buffer);
            }
            return buffer;
        },
        playCinematicExplosion: function(isNuclear = false) {
            if (!this.ctx) return;
            const dur = isNuclear ? 3.8 : 0.8;
            const buffer = this.getNoiseBuffer(dur);
            if (!buffer) return;
            const noise = this.ctx.createBufferSource();
            noise.buffer = buffer;

            const filter = this.ctx.createBiquadFilter();
            filter.type = 'lowpass';
            filter.frequency.setValueAtTime(isNuclear ? 700 : 850, this.ctx.currentTime);
            filter.frequency.exponentialRampToValueAtTime(20, this.ctx.currentTime + dur);

            const gain = this.ctx.createGain();
            gain.gain.setValueAtTime(isNuclear ? 0.85 : 0.35, this.ctx.currentTime);
            gain.gain.exponentialRampToValueAtTime(0.01, this.ctx.currentTime + dur);

            noise.connect(filter);
            filter.connect(gain);
            gain.connect(this.ctx.destination);
            noise.start();
        },
        /** Falling whistle over the last stretch of a shell's flight, ending on impact. */
        playShellWhistle: function(flightSeconds: number) {
            if (!this.ctx) return;
            const impactAt = this.ctx.currentTime + flightSeconds;
            const startAt = Math.max(this.ctx.currentTime, impactAt - 1.2);
            const osc = this.ctx.createOscillator();
            const gain = this.ctx.createGain();
            osc.type = 'sine';
            osc.frequency.setValueAtTime(1800, startAt);
            osc.frequency.exponentialRampToValueAtTime(350, impactAt);
            gain.gain.setValueAtTime(0.001, startAt);
            gain.gain.exponentialRampToValueAtTime(0.06, startAt + 0.1);
            gain.gain.setValueAtTime(0.06, impactAt - 0.05);
            gain.gain.exponentialRampToValueAtTime(0.001, impactAt);
            osc.connect(gain);
            gain.connect(this.ctx.destination);
            osc.start(startAt);
            osc.stop(impactAt);
        },
        /** Jet roar that swells as the aircraft passes overhead and drops in pitch (doppler). */
        playJetFlyby: function(durationSeconds: number) {
            if (!this.ctx) return;
            const buffer = this.getNoiseBuffer(0.8);
            if (!buffer) return;
            const now = this.ctx.currentTime;
            const end = now + durationSeconds;
            const noise = this.ctx.createBufferSource();
            noise.buffer = buffer;
            noise.loop = true;
            const filter = this.ctx.createBiquadFilter();
            filter.type = 'bandpass';
            filter.Q.value = 0.8;
            filter.frequency.setValueAtTime(900, now);
            filter.frequency.exponentialRampToValueAtTime(250, end);
            const gain = this.ctx.createGain();
            gain.gain.setValueAtTime(0.001, now);
            gain.gain.exponentialRampToValueAtTime(0.22, now + durationSeconds / 2);
            gain.gain.exponentialRampToValueAtTime(0.001, end);
            noise.connect(filter);
            filter.connect(gain);
            gain.connect(this.ctx.destination);
            noise.start(now);
            noise.stop(end);
        },
        /** Two rise-and-fall sweeps warning that an enemy strike is incoming. */
        playAirRaidSiren: function() {
            if (!this.ctx) return;
            const now = this.ctx.currentTime;
            const sweep = 1.2;
            const end = now + sweep * 2;
            const osc = this.ctx.createOscillator();
            const filter = this.ctx.createBiquadFilter();
            const gain = this.ctx.createGain();
            osc.type = 'sawtooth';
            osc.frequency.setValueAtTime(400, now);
            osc.frequency.linearRampToValueAtTime(850, now + sweep / 2);
            osc.frequency.linearRampToValueAtTime(400, now + sweep);
            osc.frequency.linearRampToValueAtTime(850, now + sweep * 1.5);
            osc.frequency.linearRampToValueAtTime(400, end);
            filter.type = 'lowpass';
            filter.frequency.value = 1200;
            gain.gain.setValueAtTime(0.001, now);
            gain.gain.exponentialRampToValueAtTime(0.1, now + 0.15);
            gain.gain.setValueAtTime(0.1, end - 0.3);
            gain.gain.exponentialRampToValueAtTime(0.001, end);
            osc.connect(filter);
            filter.connect(gain);
            gain.connect(this.ctx.destination);
            osc.start(now);
            osc.stop(end);
        },
        // Freezing the audio clock keeps scheduled whistles and engines in sync with a paused simulation.
        suspend: function() {
            if (this.ctx && this.ctx.state === 'running') void this.ctx.suspend();
        },
        resume: function() {
            if (this.ctx && this.ctx.state === 'suspended') void this.ctx.resume();
        }
    };

    let scene: THREE.Scene;
    let camera: THREE.PerspectiveCamera;
    let renderer: THREE.WebGLRenderer;
    let cameraController: MapCameraController;
    let soldierRenderer: ThreeRenderCoordinator['soldiers'];
    let combatEffects: ThreeRenderCoordinator['effects'];
    let battlefieldView: BattlefieldView;
    let projectilePool: ThreeRenderCoordinator['projectiles'];
    let rewardEffectsView: RewardEffectsView;
    let shieldRippleView: ShieldRippleView;
    /** Turns what the domain says the shield stopped into ripples, and keeps explosions off protected targets. */
    let shieldFeedback: ShieldFeedback;
    /** The shield rules of the live match: built with its simulation, ticked once per frame. */
    let shieldPolicy: ShieldPolicy | undefined;
    /** Which shields stood at the last frame, to refresh the placement preview when that changes. */
    let lastShieldKey = '';
    const raycaster = new THREE.Raycaster();
    const mouse = new THREE.Vector2();

    let rewardScenarioEntities: Entity[] = [];
    let projectileView: ProjectileView;
    const shots: ShotKind[] = [];
    const heavyImpacts: Position[] = [];
    /** Filled by each deathsResolved call and played right after it. */
    const explosionCues: ExplosionCue[] = [];
    /** Refilled from the match state before each syncShields call. */
    const shieldState: Record<'player' | 'enemy', boolean> = { player: false, enemy: false };
    let menuSoldiers: MenuSoldiers;
    const diagnosticsEnabled = import.meta.env.DEV
        && new URLSearchParams(window.location.search).get('diagnostics') === '1';
    const diagnosticsOptions = diagnosticsEnabled ? parseDiagnosticsOptions(window.location.search) : null;
    // About one minute of frames at 60 FPS, so a whole scenario fits in one summary.
    const diagnosticsSamples = diagnosticsEnabled ? new MetricRing(3600) : null;
    let diagnosticsPreviousFrame = 0;
    // Dev-only visual consistency check: last report, throttle clock and the signatures already logged.
    let visualConsistencyReport: ConsistencyReport | null = null;
    let lastVisualCheckMs = -Infinity;
    const reportedVisualInconsistencies = new Set<string>();
    let diagnosticsSimulationMs = 0;
    let diagnosticsEffectsMs = 0;
    let diagnosticsAiMs = 0;
    let diagnosticsAiCalls = 0;
    let diagnosticsAiDecisions = 0;
    const diagnosticsPhaseMs = {
        queries: 0,
        targeting: 0,
        movement: 0,
        weapons: 0,
        production: 0,
        resources: 0,
        projectiles: 0
    } satisfies Record<SimulationPhase, number>;
    const diagnosticsProfiler: SimulationProfiler | undefined = diagnosticsEnabled
        ? {
            now: () => performance.now(),
            record: (phase, milliseconds) => {
                diagnosticsPhaseMs[phase] += milliseconds;
            }
        }
        : undefined;
    let diagnosticsOverlay: DiagnosticsOverlay | null = null;
    let diagnosticsOverlayRefresh: (() => void) | null = null;
    let diagnosticsOverlayRefreshedAt = 0;

    // Economy & AI Targets
    let gold = 200;
    let enemyGold = 200;
    let battleSimulation: BattleSimulation | null = null;
    /** The player's Nexus health one frame ago, for the damage alert. */
    let lastPlayerNexusHealth = NEXUS_HEALTH;
    let interaction: InteractionMode = NO_INTERACTION;
    let placementGhost: PlacementGhost | null = null;
    let terrain: BattlefieldTerrain | null = null;
    let cameraShake = 0;
    /** Camera position when a defeat began; the end-sequence shake jitters around it. */
    const defeatShakeAnchor = new THREE.Vector3();
    let aiDifficulty: 'easy' | 'normal' | 'hard' = 'normal';
    let gameplayClockMs = 0;
    const hudPresenter = new HudPresenter();
    /** Built once per match and reused every frame, so the HUD update allocates nothing. */
    let hudInput: HudPresenterInput | null = null;

    let stats: { soldiersTrained: number; buildingsConstructed: number; startTime: number } = {
        soldiersTrained: 0,
        buildingsConstructed: 0,
        startTime: 0
    };

    let enemyAi: EnemyAiController | null = null;
    let enemyAIEnabled = true;
    function showToast(msg: string) {
        ui.showToast(msg);
    }

    function initEngine() {
        renderCoordinator = new ThreeRenderCoordinator(
            ui.getCanvasContainer(),
            diagnosticsOptions
                ? {
                    maxPixelRatio: diagnosticsOptions.maxPixelRatio,
                    effects: { shockwaves: diagnosticsOptions.shockwaves, smoke: diagnosticsOptions.smoke }
                }
                : undefined
        );
        scene = renderCoordinator.scene;
        menuSoldiers = new MenuSoldiers(scene);
        camera = renderCoordinator.camera;
        renderer = renderCoordinator.renderer;
        cameraController = renderCoordinator.cameraController;
        // Auto mode follows the fighting; the camera only receives plain coordinates.
        const combatEntities: Entity[] = [];
        cameraController.setAutoZoomSource((visit) => {
            const world = battleSimulation?.world;
            if (world) visitCombatPositions(world, combatEntities, visit);
        });
        cameraController.onAutoZoomChange = (enabled) => ui.setAutoZoom(enabled);
        soldierRenderer = renderCoordinator.soldiers;
        combatEffects = renderCoordinator.effects;
        battlefieldView = new BattlefieldView({
            scene,
            soldiers: soldierRenderer,
            effects: combatEffects,
            healthBarsVisible: !diagnosticsOptions || diagnosticsOptions.bars
        });
        projectilePool = renderCoordinator.projectiles;
        projectileView = new ProjectileView(projectilePool, soldierRenderer);
        rewardEffectsView = new RewardEffectsView({ scene });
        shieldRippleView = new ShieldRippleView(scene);
        shieldFeedback = new ShieldFeedback(shieldRippleView, nexusPosition);
        terrain = createBattlefieldTerrain(scene);
        placementGhost = new PlacementGhost(scene, terrain.floor);

        inputController = new GameInputController(renderCoordinator.canvas, {
            onPointerMove,
            onPointerDown,
            onPointerUp,
            onPointerCancel,
            onEscape: () => dispatchInteraction({ type: 'cancel' }),
            onCancelPlacement: () => {
                if (interaction.kind === 'none') return false;
                dispatchInteraction({ type: 'cancel' });
                return true;
            },
            onNativeBack: () => {
                if (session.state === 'PLAYING' && interaction.kind !== 'none') {
                    dispatchInteraction({ type: 'back' });
                    return true;
                }
                if (session.state === 'PLAYING' || session.state === 'PAUSED') {
                    togglePause();
                    return true;
                }
                if (session.state === 'MATCH_ENDING') {
                    // Swallow the back press so the app doesn't exit mid-sequence
                    // (the session isn't pausable here - togglePause() would be a
                    // no-op anyway). The end sequence keeps running to completion
                    // on its own; see completeMatchEnd().
                    return true;
                }
                if (session.state === 'GAMEOVER') {
                    exitToMainMenu();
                    return true;
                }
                return false;
            },
            onApplicationInactive: () => {
                if (session.state === 'PLAYING') togglePause();
                frameLoop?.resetDelta();
            },
            onApplicationActive: () => {
                frameLoop?.resetDelta();
                if (session.state === 'MATCH_ENDING') completeMatchEnd();
            }
        });
        inputController.attach();

        menuSoldiers.show();
    }

    function startNewGame(settings = ui.getMissionSettings()) {
        SFX.init();
        nexusDamageAlert.reset();

        aiDifficulty = settings.difficulty;
        dispatchInteraction({ type: 'reset' });

        // Reset Nuclear Explosion Sequence Flags
        hqExplodingSequence = false;
        hqExplodeTimer = 0;
        pendingVictoryState = false;

        // Clear Menu Preview Units
        menuSoldiers.clear();

        teardownMatch();

        session.start();
        frameLoop?.start();
        frameLoop?.resetDelta();

        ui.enterGameplay();
        setTimeout(() => {
            updateUnlockUI();
        }, 700);

        cameraController.reset();

        // BOTH sides start CLEAN with ONLY the Nexus and 200 Gold
        gold = 200;
        enemyGold = 200;

        stats.soldiersTrained = 0;
        stats.buildingsConstructed = 0;
        stats.startTime = Date.now();
        matchState = createMatchState();
        lastShieldKey = '';
        gameplayClockMs = 0;
        hudPresenter.reset();
        if (import.meta.env.DEV) {
            reportedVisualInconsistencies.clear();
            lastVisualCheckMs = -Infinity;
            visualConsistencyReport = null;
        }

        // A fresh enemy AI per match: its own decision clock and structure targets.
        enemyAi = new EnemyAiController(getEnemyAiProfile(aiDifficulty), Math.random);

        lastPlayerNexusHealth = NEXUS_HEALTH;

        const enemyBaseIncome = getDifficultyProfile(aiDifficulty).enemyBaseIncome;
        battleSimulation = new BattleSimulation({
            enemyBaseIncome,
            profiler: diagnosticsProfiler,
            // The shield rules every simulation mode shares: the game, the AI runner and the test harness.
            createShield: (world, bases) => (shieldPolicy = createShieldPolicy(world, matchState, bases))
        });
        // The Nexuses are drawn from the ECS once the simulation holds them, player first.
        battlefieldView.attach(battleSimulation.world);
        battlefieldView.structureBuilt(battleSimulation.playerBase);
        battlefieldView.structureBuilt(battleSimulation.enemyBase);

        const simulation = battleSimulation;
        hudInput = {
            world: simulation.world,
            bases: { player: simulation.playerBase, enemy: simulation.enemyBase },
            match: matchState,
            difficulty: aiDifficulty,
            nowMs: gameplayClockMs,
            mode: interaction,
            countRewardTargets: () => rewardTargetCandidates(simulation.world, ECS_FACTIONS.player, {
                match: matchState,
                bases: { player: simulation.playerBase, enemy: simulation.enemyBase },
                nowMs: gameplayClockMs
            }).length
        };
        renderHud();
        showToast("¡Construye Barracas para desplegar tropas!");
    }

    function resetGame() {
        unlocks.resetProgress();
        startNewGame();
    }

    function togglePause() {
        if (session.pause()) {
            SFX.suspend();
            ui.setPaused(true);
        } else if (session.resume()) {
            frameLoop?.resetDelta();
            SFX.resume();
            ui.setPaused(false);
        }
    }

    function exitToMainMenu() {
        teardownMatch();

        session.returnToMenu();
        frameLoop?.start();
        frameLoop?.resetDelta();

        ui.enterMainMenu();

        menuSoldiers.show();
    }

    function teardownMatch(): void {
        if (matchEndTimeout !== undefined) {
            window.clearTimeout(matchEndTimeout);
            matchEndTimeout = undefined;
        }
        battlefieldView.clear();
        rewardEffectsView.clear();
        projectileView.clear();
        combatEffects.clear();
        battleSimulation?.world.clear();
        cameraShake = 0;
        rewardScenarioEntities = [];
        battleSimulation = null;
        hudInput = null;
        dispatchInteraction({ type: 'reset' });
    }

    /** A structure chosen for sale can fall before the player confirms: go back to selling and say so. */
    function dropVanishedSaleTarget(): void {
        const mode = interaction;
        if (mode.kind !== 'confirmingSale') return;
        const world = battleSimulation?.world;
        const health = world?.getComponent(mode.entity, ECS_COMPONENTS.health);
        const building = world?.getComponent(mode.entity, ECS_COMPONENTS.building);
        if (building !== undefined && health !== undefined && health.current > 0) return;
        dispatchInteraction({ type: 'targetGone' });
        showToast(STRUCTURE_GONE_MESSAGE);
    }

    /** One presenter update per playing frame; the UI port draws the shared view. */
    function renderHud(): void {
        const input = hudInput;
        if (!input) return;
        dropVanishedSaleTarget();
        input.nowMs = gameplayClockMs;
        input.mode = interaction;
        const view = hudPresenter.update(input);
        ui.render(view);
        if (view.player.criticalEntered) {
            showToast(`NEXO ${formatPercent(view.player.healthPercent)}`);
            haptics.nexusUnderAttack();
        }
    }

    function getEconomyEntity(faction: 'player' | 'enemy'): Entity | undefined {
        if (!battleSimulation) return undefined;
        return faction === ECS_FACTIONS.player
            ? battleSimulation.playerBase
            : battleSimulation.enemyBase;
    }

    function getFactionGold(faction: 'player' | 'enemy'): number {
        const economyEntity = getEconomyEntity(faction);
        const balance = economyEntity === undefined || !battleSimulation
            ? undefined
            : battleSimulation.world.getComponent(economyEntity, ECS_COMPONENTS.economy)?.gold;
        return balance ?? (faction === ECS_FACTIONS.player ? gold : enemyGold);
    }

    /** Keeps the gold mirrors in step after a command spent or refunded gold. */
    function syncGoldMirrors(): void {
        gold = getFactionGold(ECS_FACTIONS.player);
        enemyGold = getFactionGold(ECS_FACTIONS.enemy);
    }

    /** A fresh view of the match for one game command; the session phase is read now. */
    function commandContext(simulation: BattleSimulation): CommandContext {
        return {
            world: simulation.world,
            bases: { player: simulation.playerBase, enemy: simulation.enemyBase },
            match: matchState,
            sessionPhase: session.state,
            difficulty: aiDifficulty,
            nowMs: gameplayClockMs
        };
    }

    /** Every mode change goes through the pure transition table. */
    function dispatchInteraction(event: InteractionEvent): void {
        // A reset is applied even when already idle so the ghost and UI are always cleared.
        const next = nextInteractionMode(interaction, event);
        if (next === interaction && event.type !== 'reset') return;
        applyInteraction(next);
    }

    function applyInteraction(next: InteractionMode): void {
        interaction = next;
        if (next.kind === 'placing') placementGhost?.show(next.structure);
        else placementGhost?.hide();
        battlefieldView.highlight(next.kind === 'confirmingSale' ? next.entity : null);
    }

    /** The bar says what to do while selling, so no toast is needed. */
    function toggleSellMode() {
        dispatchInteraction({ type: 'toggleSell' });
    }

    function cancelMode() {
        dispatchInteraction({ type: 'cancel' });
    }

    /** The second step of a sale: the bar's VENDER button. A structure that fell meanwhile sells nothing. */
    function confirmSale() {
        const mode = interaction;
        if (mode.kind !== 'confirmingSale') return;
        const simulation = battleSimulation;
        if (!simulation) return;
        const sale = sellStructure(commandContext(simulation), ECS_FACTIONS.player, mode.entity);
        if (!sale.accepted) {
            dispatchInteraction({ type: 'targetGone' });
            showToast(STRUCTURE_GONE_MESSAGE);
            return;
        }
        syncGoldMirrors();
        SFX.playBuild();
        battlefieldView.removedWithoutEffects(mode.entity, 'sold');
        dispatchInteraction({ type: 'saleConfirmed' });
        showToast(`${structurePresentation(sale.kind).fullName} vendida · +${sale.refund} de oro`);
        hudPresenter.invalidateRewards();
    }

    function selectBuildingToPlace(type: BuildingType) {
        if (!placementGhost) return;

        dispatchInteraction({ type: 'selectStructure', structure: type });
    }

    function onPointerMove(event: PointerEvent) {
        updatePointerPosition(event);
        updatePlacementGhost();
    }

    function getPlacementPosition(): Position | undefined {
        return placementGhost?.placementAt(raycaster, camera, mouse);
    }

    function updatePlacementGhost() {
        if (interaction.kind !== 'placing' || !placementGhost) return;
        const position = getPlacementPosition();
        placementGhost.track(position);
        const simulation = battleSimulation;
        if (position && simulation) {
            placementGhost.setValid(
                validatePlacement(
                    simulation.world,
                    ECS_FACTIONS.player,
                    position,
                    interaction.structure,
                    activeShieldZones(
                        simulation.world,
                        matchState,
                        { player: simulation.playerBase, enemy: simulation.enemyBase },
                        gameplayClockMs
                    )
                ).ok
            );
        }
    }

    function updatePointerPosition(event: MouseEvent) {
        const bounds = renderer.domElement.getBoundingClientRect();
        mouse.x = ((event.clientX - bounds.left) / bounds.width) * 2 - 1;
        mouse.y = -((event.clientY - bounds.top) / bounds.height) * 2 + 1;
    }

    // Tap-vs-drag disambiguation for Finding G: `pointerdown` fires the
    // instant a finger/mouse touches the canvas, before any movement, and
    // OrbitControls listens for pointer events on the same canvas to drive
    // camera orbiting. Committing immediately on `pointerdown` meant a
    // one-finger orbit/pan gesture that merely started while a build type was
    // selected (or demolish mode was active) would place or sell a building
    // at the drag's starting point before the gesture finished. Instead, a
    // `pointerdown` only records where the gesture started; the actual
    // commit happens on `pointerup`, gated by this movement tolerance, using
    // a fresh raycast from the pointerup position.
    const TAP_MOVEMENT_TOLERANCE_PX = 10;
    const DOUBLE_TAP_INTERVAL_MS = 300;
    const DOUBLE_TAP_DISTANCE_PX = 30;
    let pendingGesture: { pointerId: number; startX: number; startY: number } | null = null;
    // Previous plain tap (no build type selected, not demolishing), used to
    // detect a double tap that glides the camera focus to that point.
    let lastFocusTap: TapSample | null = null;

    function onPointerDown(event: PointerEvent) {
        if (session.state !== 'PLAYING') return;
        pendingGesture = { pointerId: event.pointerId, startX: event.clientX, startY: event.clientY };
    }

    function onPointerCancel() {
        pendingGesture = null;
    }

    function onPointerUp(event: PointerEvent) {
        const gesture = pendingGesture;
        pendingGesture = null;
        if (session.state !== 'PLAYING' || !gesture || gesture.pointerId !== event.pointerId) return;

        if (exceedsTapTolerance(gesture.startX, gesture.startY, event.clientX, event.clientY, TAP_MOVEMENT_TOLERANCE_PX)) {
            lastFocusTap = null;
            return;
        }

        // Double tap only refocuses the camera outside build/demolish modes so
        // a single tap there still commits instantly.
        if (interaction.kind === 'none') {
            const tap: TapSample = { timeMs: event.timeStamp, x: event.clientX, y: event.clientY };
            if (isDoubleTap(lastFocusTap, tap, DOUBLE_TAP_INTERVAL_MS, DOUBLE_TAP_DISTANCE_PX)) {
                lastFocusTap = null;
                cameraController.focusOnScreenPoint(event.clientX, event.clientY);
                return;
            }
            lastFocusTap = tap;
        } else {
            lastFocusTap = null;
        }

        updatePointerPosition(event);
        const committedPosition = getPlacementPosition();
        updatePlacementGhost();

        // Selling, step one: choose the structure; VENDER in the bar completes it.
        if (interaction.kind === 'selling' || interaction.kind === 'confirmingSale') {
            raycaster.setFromCamera(mouse, camera);
            const entity = battlefieldView.pickOwnStructure(raycaster, ECS_FACTIONS.player);
            if (entity !== undefined) {
                const kind = battleSimulation?.world.getComponent(entity, ECS_COMPONENTS.building)?.kind;
                // The Nexus is never hit-tested, but the type still has to be narrowed.
                if (kind === undefined || kind === 'hq') return;
                dispatchInteraction({ type: 'pickStructure', entity, structure: kind, refund: sellRefund(kind) });
                return;
            }
        }

        // Building Placement Click
        if (interaction.kind === 'placing' && committedPosition) {
            const type = interaction.structure;
            const simulation = battleSimulation;
            if (!simulation) return;
            const build = buildStructure(
                commandContext(simulation),
                ECS_FACTIONS.player,
                type,
                { x: committedPosition.x, y: committedPosition.y, z: committedPosition.z }
            );
            if (!build.accepted && build.reason === 'too-close') {
                showToast("⚠️ Ubicación ocupada. Elige otro punto.");
                return;
            }
            if (!build.accepted && build.reason === 'shielded-area') {
                showToast('🛡️ No se puede construir bajo un escudo activo.');
                return;
            }
            // The raycast already keeps taps inside the zone, and play is checked above.
            if (!build.accepted && build.reason !== 'insufficient-gold') return;

            if (build.accepted) {
                dispatchInteraction({ type: 'built' });
                syncGoldMirrors();
                SFX.playBuild();
                stats.buildingsConstructed++;
                unlocks.recordEvent('building_constructed', {
                    buildingsPlaced: stats.buildingsConstructed,
                    buildingType: type
                });
                battlefieldView.structureBuilt(build.entity);
                showToast(`${structurePresentation(type).fullName} construido`);
            } else {
                dispatchInteraction({ type: 'cancel' });
                showToast("¡Recursos insuficientes!");
            }

            hudPresenter.invalidateRewards();
        }
    }

    function trainUnit(unitType: UnitType) {
        if (session.state !== 'PLAYING') return;
        const simulation = battleSimulation;
        if (!simulation) return;
        const { world } = simulation;
        const producer = SOLDIER_PRODUCTION[unitType].producer;
        if (liveFactories(world, ECS_FACTIONS.player, producer).length === 0) {
            showToast("¡Debes construir una Barraca primero!");
            return;
        }

        const barracks = idleFactories(world, ECS_FACTIONS.player, producer)[0];
        if (barracks === undefined) {
            showToast("Todas las Barracas están produciendo.");
            return;
        }

        const barracksPosition = world.getComponent(barracks, ECS_COMPONENTS.transform);
        if (!barracksPosition) throw new Error(`Barracks ${barracks} has no position`);
        const hasVeteranArmor = unitType === 'tank' && unlocks.isUnlocked('veteran_armor');
        const overrides: ProductionOverrides = hasVeteranArmor
            ? { health: 456, weaponDamage: 54 }
            : {};
        const result = trainUnitCommand(
            commandContext(simulation),
            ECS_FACTIONS.player,
            barracks,
            unitType,
            {
                x: barracksPosition.x + (Math.random() - 0.5) * 3,
                y: barracksPosition.y,
                z: barracksPosition.z - 3
            },
            overrides
        );
        syncGoldMirrors();
        hudPresenter.invalidateRewards();
        if (!result.accepted && (result.reason === 'match-over' || result.reason === 'not-playing')) return;
        if (!result.accepted) {
            showToast(result.reason === 'insufficient-resources'
                ? "¡No tienes suficiente Oro!"
                : "La Barraca no está disponible para producir.");
            return;
        }
        SFX.playBuild();
        showToast(`Orden aceptada: ${unitType === 'rifleman' ? 'soldado' : 'tanque'}.`);
    }

    /** Represents what the AI's commands changed; the rules already ran in the domain. */
    function representEnemyTurn(turn: EnemyAiTurn, simulation: BattleSimulation): void {
        const outcomes = executeEnemyTurn(commandContext(simulation), turn);
        for (const outcome of outcomes) {
            if (!outcome.result.accepted) continue;
            const { command, result } = outcome;
            if (command.type === 'build' && 'entity' in result) {
                battlefieldView.structureBuilt(result.entity);
            } else if (command.type === 'activateReward' && 'definition' in result) {
                representRewardActivation(ECS_FACTIONS.enemy, command.reward, result);
            }
        }
        hudPresenter.invalidateRewards();
        syncGoldMirrors();
    }

    function updateEnemyAI(delta: number) {
        const simulation = battleSimulation;
        if (!enemyAIEnabled || !enemyAi || !simulation) return;
        if (diagnosticsEnabled) diagnosticsAiCalls++;
        const turn = enemyAi.update(delta, () => buildEnemyAiSnapshot(commandContext(simulation)));
        if (!turn) return;
        if (diagnosticsEnabled) diagnosticsAiDecisions++;
        representEnemyTurn(turn, simulation);
    }

    /** Sound and camera shake of one explosion; the haptic pulse too when a Nexus falls. */
    function playExplosionFeedback(cue: ExplosionCue): void {
        if (cue.nuclear) {
            cameraShake = 4.5;
            SFX.playCinematicExplosion(true);
            haptics.nexusDestroyed();
            return;
        }
        SFX.playCinematicExplosion(false);
        cameraShake = Math.max(cameraShake, cue.scale * 0.7);
    }

    /** An explosion that is not a death: heavy impacts, strike impacts and the stress scenario. */
    function createCinematicExplosion(position: THREE.Vector3, scale = 1.0) {
        SFX.playCinematicExplosion(false);
        cameraShake = Math.max(cameraShake, scale * 0.7);
        combatEffects.createExplosion(position, scale);
    }

    function advanceBattleSimulation(delta: number, time: number) {
        const simulation = battleSimulation;
        if (!simulation) return;

        const simulationStart = diagnosticsEnabled ? performance.now() : 0;
        // gameplayClockMs already includes this frame: the simulation clock starts where the frame began.
        simulation.setClockMs(Math.max(0, gameplayClockMs - delta * 1000));
        simulation.advance(delta);
        shieldPolicy?.tick(gameplayClockMs);
        if (diagnosticsEnabled) diagnosticsSimulationMs = performance.now() - simulationStart;

        simulation.drainGeneratedIncome();

        projectileView.fired(simulation.world, simulation.drainWeaponEvents(), time, shots);
        for (const shot of shots) {
            if (shot === 'rifle') SFX.playRifleShot();
            else SFX.playHeavyCannon();
        }
        stats.soldiersTrained += battlefieldView.unitsProduced(simulation.drainProductionEvents());
        shieldFeedback.interceptions(simulation.drainShieldInterceptions());
        // A hit the shield took is a ripple on the dome, never an explosion on the protected target.
        projectileView.impacts(shieldFeedback.impacts(simulation.drainProjectileImpacts()), heavyImpacts);
        for (const position of heavyImpacts) {
            createCinematicExplosion(new THREE.Vector3(position.x, position.y, position.z), 0.6);
        }
        projectileView.sync(simulation.world);
    }

    function updateCombat(delta: number) {
        // Camera Shake Physics
        cameraShake = applyCameraShake(camera.position, cameraShake, delta);

        if (battleSimulation) {
            const playerHealth = battleSimulation.world.getComponent(battleSimulation.playerBase, ECS_COMPONENTS.health);
            if (playerHealth) {
                if (nexusDamageAlert.report(lastPlayerNexusHealth, playerHealth.current, gameplayClockMs)) {
                    ui.flashNexusAlert();
                    showToast('¡NEXUS BAJO ATAQUE!');
                    haptics.nexusUnderAttack();
                }
                lastPlayerNexusHealth = playerHealth.current;
            }
        }
        // After the damage alert, so a Nexus turning critical keeps its own percentage toast.
        renderHud();

        const resolution = battleSimulation
            ? deathResolver.resolve(battleSimulation.world, matchState, aiDifficulty, {
                player: battleSimulation.playerBase,
                enemy: battleSimulation.enemyBase
            })
            : undefined;
        const events = resolution?.events ?? [];
        for (const event of events) {
            if (event.type !== 'unitDied') continue;
            for (const call of unlockEventsFor(event)) unlocks.recordEvent(call.name, call.payload);
        }
        battlefieldView.deathsResolved(events, 'units', explosionCues);
        for (const cue of explosionCues) playExplosionFeedback(cue);

        // Units, with billboarded health bars, then the turret heads
        battlefieldView.syncUnitsAndTurrets(camera);

        const effectsStart = diagnosticsEnabled ? performance.now() : 0;
        combatEffects.update(delta);
        shieldRippleView.update(delta);
        if (diagnosticsEnabled) diagnosticsEffectsMs = performance.now() - effectsStart;

        battlefieldView.deathsResolved(events, 'structures', explosionCues);
        for (const cue of explosionCues) playExplosionFeedback(cue);

        // Building Health Bars
        battlefieldView.syncStructures(camera);

        // HQ Nuclear Explosion Trigger. The result is reported as new only once, so this
        // relies on beginMatchEnding succeeding: updateCombat only runs while PLAYING.
        if (resolution?.outcomeIsNew && !hqExplodingSequence) {
            beginMatchEnding(resolution.outcome === 'victory');
        }
    }

    function isShieldActiveForFaction(faction: 'player' | 'enemy', now = gameplayClockMs): boolean {
        return matchState.rewards[faction].shieldUntilMs > now;
    }

    /** Filled by advanceStrikes each frame and read right after; one array for the whole app. */
    const strikeEvents: StrikeEvent[] = [];


    /** The Nexus transform in the live world, or the faction's starting base when there is none. */
    function nexusPosition(faction: 'player' | 'enemy'): Position {
        const simulation = battleSimulation;
        const base = faction === ECS_FACTIONS.player ? simulation?.playerBase : simulation?.enemyBase;
        const transform = simulation && base !== undefined
            ? simulation.world.getComponent(base, ECS_COMPONENTS.transform)
            : undefined;
        return transform ?? (faction === ECS_FACTIONS.player ? PLAYER_BASE_POSITION : ENEMY_BASE_POSITION);
    }

    /** Lands this frame's due strike impacts on the gameplay clock, then plays and draws them. */
    function advanceRewardStrikes(delta: number): void {
        const simulation = battleSimulation;
        if (!simulation) return;
        advanceStrikes(
            simulation.world,
            matchState,
            { player: simulation.playerBase, enemy: simulation.enemyBase },
            delta,
            gameplayClockMs,
            strikeEvents
        );
        representStrikeEvents(strikeEvents);
        rewardEffectsView.sync(matchState.strikes);
    }

    /** Plays this frame's launches and impacts; the domain already applied their damage. */
    function representStrikeEvents(events: readonly StrikeEvent[]): void {
        // What the shield stopped: ripples on the dome, and no explosion on the target.
        shieldFeedback.strikeEvents(events);
        for (const event of events) {
            if (event.type === 'shell-launched') {
                const strike = matchState.strikes.active.find((candidate) => candidate.id === event.strikeId);
                const shell = strike?.kind === 'artillery_strike' ? strike.shells[event.index] : undefined;
                const origin = shell ?? { originX: 0, originY: 0, originZ: 0 };
                combatEffects.createExplosion(new THREE.Vector3(origin.originX, origin.originY, origin.originZ), 0.3);
                SFX.playHeavyCannon();
                SFX.playShellWhistle(ARTILLERY_SHELL_FLIGHT_SECONDS);
            } else if (event.type === 'impact') {
                createCinematicExplosion(
                    new THREE.Vector3(event.x, 0, event.z),
                    event.kind === 'artillery_strike' ? 0.85 : 0.82
                );
                haptics.strikeImpact();
            }
        }
    }

    /** Player-only cinematic: show the salvo leaving the Nexus, then follow it to the impact zone. */
    function playArtilleryCinematic(impactCenter: StrikeAim): void {
        if (!battleSimulation) return;
        cameraController.playShots(artilleryShots(nexusPosition(ECS_FACTIONS.player), impactCenter));
    }

    /** Unit ground direction the camera looks along; the player's aircraft flies this way to stay in view. */
    function cameraGroundHeading(): StrikeAim {
        const forward = camera.getWorldDirection(new THREE.Vector3());
        const length = Math.hypot(forward.x, forward.z);
        return length > 1e-6 ? { x: forward.x / length, z: forward.z / length } : { x: 0, z: -1 };
    }

    /** Player-only cinematic: reach the target before the aircraft so its bombs are seen leaving it. */
    function playAirStrikeCinematic(target: StrikeAim, heading: StrikeAim): void {
        cameraController.playShots(airStrikeShots(target, heading));
    }

    function getRewardFailureMessage(reason: RewardRejection): string {
        if (reason === 'insufficient-points') return 'Puntos de combate insuficientes.';
        if (reason === 'insufficient-gold') return 'Oro insuficiente para activar el apoyo.';
        if (reason === 'no-valid-target') return 'No hay objetivos terrestres enemigos válidos.';
        if (reason === 'shield-active') return 'El escudo del Nexo ya está activo.';
        if (reason === 'cooldown') return 'El apoyo táctico aún está en recarga.';
        return 'No se pudo validar el apoyo táctico.';
    }

    function activateRewardForFaction(faction: 'player' | 'enemy', id: RewardId): boolean {
        const simulation = battleSimulation;
        if (!simulation || session.state !== 'PLAYING') return false;
        const heading = id === 'air_strike'
            ? (faction === ECS_FACTIONS.player ? cameraGroundHeading() : ENEMY_AIR_STRIKE_HEADING)
            : undefined;
        const result = activateReward(commandContext(simulation), faction, id, heading ? { heading } : undefined);
        if (!result.accepted) {
            const outsidePlay = result.reason === 'match-over' || result.reason === 'not-playing';
            if (faction === ECS_FACTIONS.player && !outsidePlay) showToast(getRewardFailureMessage(result.reason));
            hudPresenter.invalidateRewards();
            return false;
        }
        representRewardActivation(faction, id, result);
        return true;
    }

    /** Plays an accepted reward: the command already spent it and started its cooldown and shield. */
    function representRewardActivation(
        faction: 'player' | 'enemy',
        id: RewardId,
        result: Extract<ReturnType<typeof activateReward>, { accepted: true }>
    ): void {
        syncGoldMirrors();
        const { definition, aim } = result;
        if (id === 'defensive_shield') {
            if (faction === ECS_FACTIONS.player) showToast(`Escudo activado: la cúpula protege el Nexo durante ${definition.durationSeconds} s.`);
        } else {
            if (!aim) throw new Error(`Validated reward ${id} has no aim point`);
            // The command scheduled the strike; the domain advances it and the view draws it.
            if (id === 'artillery_strike') {
                if (faction === ECS_FACTIONS.player) playArtilleryCinematic(aim);
            } else {
                // The command froze the heading in the scheduled strike; the cinematic frames exactly that run.
                const scheduled = matchState.strikes.active.find((strike) => strike.id === result.strikeId);
                if (!scheduled || scheduled.kind !== 'air_strike') throw new Error('The activated air strike was not scheduled');
                SFX.playJetFlyby(AIR_STRIKE_FLIGHT_SECONDS);
                if (faction === ECS_FACTIONS.player) playAirStrikeCinematic(aim, scheduled.heading);
            }
            if (faction === ECS_FACTIONS.player) {
                showToast(id === 'artillery_strike'
                    ? 'Bombardeo de artillería activado: impactos en camino.'
                    : 'Ataque aéreo activado: avión cruzando el campo.');
            } else {
                SFX.playAirRaidSiren();
                showToast('¡ALERTA! Ataque enemigo entrante');
            }
        }
        hudPresenter.invalidateRewards();
    }

    function activatePlayerReward(id: RewardId): boolean {
        return session.state === 'PLAYING' && activateRewardForFaction(ECS_FACTIONS.player, id);
    }

    /** A shield rising or falling changes where building is allowed: re-check the preview even if the pointer is still. */
    function refreshPlacementOnShieldChange(): void {
        const key = shieldStateKey(matchState, gameplayClockMs);
        if (key === lastShieldKey) return;
        lastShieldKey = key;
        updatePlacementGhost();
    }

    /** Refills the reused shield flags from the match state; the view only draws them. */
    function currentShieldState(): Readonly<Record<'player' | 'enemy', boolean>> {
        shieldState.player = isShieldActiveForFaction(ECS_FACTIONS.player);
        shieldState.enemy = isShieldActiveForFaction(ECS_FACTIONS.enemy);
        return shieldState;
    }

    function updateUnlockUI() {
        const available = unlocks.getAvailable();
        ui.setUnlocks(available.map((item) => ({
            id: item.id,
            title: item.title,
            type: item.type,
            unlocked: item.unlocked,
            ready: item.ready,
            description: item.meta?.description
        })));
        ui.setPermanentUnlockCount(unlocks.unlocked.size);
    }

    function beginMatchEnding(isVictory: boolean): void {
        if (!session.beginEnding()) return;
        hqExplodingSequence = true;
        hqExplodeTimer = 0;
        pendingVictoryState = isVictory;
        defeatShakeAnchor.copy(camera.position);
        dispatchInteraction({ type: 'reset' });
        matchEndTimeout = window.setTimeout(() => completeMatchEnd(), 5000);
    }

    function updateMatchEnding(delta: number): void {
        hqExplodeTimer += delta;
        // updateCombat stops at MATCH_ENDING, so the end sequence handles the
        // shake left by the Nexus explosion. A defeat shakes the camera around
        // where it stood when the Nexus fell (the camera controller is not
        // updated here, so the jitter must not accumulate) and returns it there;
        // a victory only lets the shake decay, unseen.
        if (cameraShake > 0) {
            if (pendingVictoryState) {
                cameraShake = Math.max(0, cameraShake - delta * CAMERA_SHAKE_DECAY_PER_SECOND);
            } else {
                camera.position.copy(defeatShakeAnchor);
                cameraShake = applyCameraShake(camera.position, cameraShake, delta);
                if (cameraShake === 0) camera.position.copy(defeatShakeAnchor);
            }
        }
        combatEffects.update(delta);
        if (hqExplodeTimer >= 4.0) completeMatchEnd();
    }

    function completeMatchEnd(): void {
        if (session.state !== 'MATCH_ENDING') return;
        hqExplodingSequence = false;
        endGame(pendingVictoryState);
    }

    function endGame(isVictory: boolean) {
        session.finish();
        unlocks.recordEvent('match_end', {
            victory: isVictory,
            buildingsPlaced: stats.buildingsConstructed,
            soldiersTrained: stats.soldiersTrained
        });
        updateUnlockUI();

        const durationSec = Math.floor((Date.now() - stats.startTime) / 1000);
        const mins = Math.floor(durationSec / 60).toString().padStart(2, '0');
        const secs = (durationSec % 60).toString().padStart(2, '0');
        // A Nexus that is gone was destroyed: it counts as 0 health, so 100 % damage.
        const simulation = battleSimulation;
        const enemyHealth = simulation?.world.getComponent(simulation.enemyBase, ECS_COMPONENTS.health);
        const enemyBaseDamage = !simulation
            ? 0
            : enemyHealth
                ? Math.round((1 - Math.max(0, Math.min(enemyHealth.max, enemyHealth.current)) / enemyHealth.max) * 100)
                : 100;

        const summary = {
            victory: isVictory,
            soldiersTrained: stats.soldiersTrained,
            losses: matchState.playerUnitsLost,
            buildingsConstructed: stats.buildingsConstructed,
            duration: `${mins}:${secs}`,
            enemyBaseDamagePercent: enemyBaseDamage
        };
        teardownMatch();
        ui.showGameOver(summary);
        frameLoop?.stop();
    }

    /** Runs one enemy AI update and, with diagnostics on, adds its cost to this frame. */
    function runEnemyAIUpdate(delta: number): void {
        if (!diagnosticsEnabled) {
            updateEnemyAI(delta);
            return;
        }
        const start = performance.now();
        updateEnemyAI(delta);
        diagnosticsAiMs += performance.now() - start;
    }

    function resetDiagnosticsFrame(): void {
        diagnosticsSimulationMs = 0;
        diagnosticsEffectsMs = 0;
        diagnosticsAiMs = 0;
        diagnosticsAiCalls = 0;
        diagnosticsAiDecisions = 0;
        diagnosticsPhaseMs.queries = 0;
        diagnosticsPhaseMs.targeting = 0;
        diagnosticsPhaseMs.movement = 0;
        diagnosticsPhaseMs.weapons = 0;
        diagnosticsPhaseMs.production = 0;
        diagnosticsPhaseMs.resources = 0;
        diagnosticsPhaseMs.projectiles = 0;
    }

    function recordDiagnosticsFrame(
        ring: MetricRing,
        now: number,
        frameStart: number,
        renderStart: number,
        combatMs: number,
        gameplayDeltaSeconds: number
    ): void {
        const effectStats = combatEffects.stats();
        const projectileStats = projectilePool.stats();
        ring.record('frameMs', now - diagnosticsPreviousFrame);
        ring.record('workMs', now - frameStart);
        ring.record('combatMs', combatMs);
        ring.record('simulationMs', diagnosticsSimulationMs);
        ring.record('simulationSteps', gameplayDeltaSeconds > 0 ? battleSimulation?.lastStepCount ?? 0 : 0);
        ring.record('ecsQueriesMs', diagnosticsPhaseMs.queries);
        ring.record('ecsTargetingMs', diagnosticsPhaseMs.targeting);
        ring.record('ecsMovementMs', diagnosticsPhaseMs.movement);
        ring.record('ecsWeaponsMs', diagnosticsPhaseMs.weapons);
        ring.record('ecsProductionMs', diagnosticsPhaseMs.production);
        ring.record('ecsResourcesMs', diagnosticsPhaseMs.resources);
        ring.record('ecsProjectilesMs', diagnosticsPhaseMs.projectiles);
        ring.record('aiMs', diagnosticsAiMs);
        ring.record('aiCalls', diagnosticsAiCalls);
        ring.record('aiDecisions', diagnosticsAiDecisions);
        ring.record('gameplayDeltaSeconds', gameplayDeltaSeconds);
        ring.record('effectsMs', diagnosticsEffectsMs);
        // Gameplay work outside the simulation, AI and effects: visual sync, UI, rewards, camera.
        ring.record('gameplayOtherMs', Math.max(
            0,
            combatMs - diagnosticsSimulationMs - diagnosticsAiMs - diagnosticsEffectsMs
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

    /** Dev only: compares the visual registry with the ECS at most once per gameplay second. */
    function runVisualConsistencyCheck(): void {
        if (gameplayClockMs - lastVisualCheckMs < 1000 || !battleSimulation) return;
        lastVisualCheckMs = gameplayClockMs;
        const report = checkVisualConsistency(battleSimulation.world, battlefieldView);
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

    function animate({ deltaSeconds: delta, elapsedSeconds: time }: FrameTiming) {
        const frameStart = diagnosticsEnabled ? performance.now() : 0;
        let combatMs = 0;
        if (diagnosticsEnabled) resetDiagnosticsFrame();

        if (session.state === 'MENU') {
            camera.position.x = Math.sin(time * 0.25) * 60;
            camera.position.z = Math.cos(time * 0.25) * 60;
            camera.position.y = 30 + Math.sin(time * 0.5) * 5;
            camera.lookAt(0, 0, 0);
        } else if (session.state === 'PLAYING') {
            gameplayClockMs += delta * 1000;
            cameraController.update(delta);
            const combatStart = diagnosticsEnabled ? performance.now() : 0;
            runEnemyAIUpdate(delta);
            advanceBattleSimulation(delta, time);
            advanceRewardStrikes(delta);
            battlefieldView.syncShields(currentShieldState(), gameplayClockMs);
            refreshPlacementOnShieldChange();
            updateCombat(delta);
            if (diagnosticsEnabled) combatMs = performance.now() - combatStart;
            if (import.meta.env.DEV) runVisualConsistencyCheck();
        } else if (session.state === 'MATCH_ENDING') {
            updateMatchEnding(delta);
        }

        const renderStart = diagnosticsEnabled ? performance.now() : 0;
        renderCoordinator.render(time);
        if (diagnosticsEnabled && diagnosticsSamples) {
            const now = performance.now();
            if (diagnosticsPreviousFrame > 0) {
                recordDiagnosticsFrame(
                    diagnosticsSamples,
                    now,
                    frameStart,
                    renderStart,
                    combatMs,
                    session.state === 'PLAYING' ? delta : 0
                );
            }
            diagnosticsPreviousFrame = now;
            if (diagnosticsOverlayRefresh && now - diagnosticsOverlayRefreshedAt >= 500) {
                diagnosticsOverlayRefreshedAt = now;
                diagnosticsOverlayRefresh();
            }
        }
    }

    if (diagnosticsEnabled && diagnosticsSamples) {
        const samples = diagnosticsSamples;
        const census = createEntityCensus();
        const censusScratch: Entity[] = [];
        const waitSeconds = (seconds: number) => new Promise<void>((resolve) => {
            window.setTimeout(resolve, seconds * 1000);
        });
        const countInconsistencies = (report: ConsistencyReport) => report.missingVisual.length
            + report.orphanVisual.length + report.missingComponent.length + report.kindMismatch.length
            + report.exemptWithVisual.length + report.staleExemption.length;
        const resetSamples = () => {
            samples.clear();
            diagnosticsPreviousFrame = 0;
        };
        const readDiagnostics = (latest?: number): Record<string, number | null> => {
            const effectStats = combatEffects.stats();
            const projectileStats = projectilePool.stats();
            const average = (key: string) => samples.summary(key, latest).average;
            const maximum = (key: string) => samples.summary(key, latest).maximum;
            const lastOr = (key: string, fallback: number) => {
                const summary = samples.summary(key, latest);
                return summary.count > 0 ? summary.last : fallback;
            };
            const frame = samples.summary('frameMs', latest);
            const gameplaySeconds = average('gameplayDeltaSeconds');
            const simulation = battleSimulation;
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
                p95WorkMs: samples.summary('workMs', latest).p95,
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
                p95RenderMs: samples.summary('renderMs', latest).p95,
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
        // A scenario run keeps the live panel off so it measures like a console run.
        if (diagnosticsOptions?.overlay && !diagnosticsOptions.scenario) {
            const overlay = new DiagnosticsOverlay(document.body);
            diagnosticsOverlay = overlay;
            // The overlay summarizes about the last two seconds so its own cost stays small.
            diagnosticsOverlayRefresh = () => overlay.show(readDiagnostics(120));
        }
        /** A side's structure, placed without validation or cost (scenario use only). */
        const spawnScenarioStructure = (type: BuildingType, isPlayer: boolean, position: Position) => {
            const simulation = battleSimulation;
            if (!simulation) throw new Error('Start a match before placing scenario structures');
            const faction = isPlayer ? ECS_FACTIONS.player : ECS_FACTIONS.enemy;
            const entity = placeDiagnosticStructure(simulation.world, faction, type, position);
            battlefieldView.structureBuilt(entity);
            return entity;
        };
        /** C11: a scenario deletes an entity directly, so it tells the view itself. */
        const discardEntity = (entity: Entity) => {
            const simulation = battleSimulation;
            if (!simulation) throw new Error('Start a match before discarding scenario entities');
            simulation.world.removeEntity(entity);
            battlefieldView.removedWithoutEffects(entity, 'diagnostic');
        };
        window.__gameDiagnostics = {
            read: readDiagnostics,
            reset: resetSamples,
            environment() {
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
                    overlay: diagnosticsOverlay !== null
                };
            },
            // 25 s by default: an idle player usually loses a Normal match within 35-40 s.
            async runMatchScenario({ difficulty = 'normal', warmupSeconds = 5, durationSeconds = 25 } = {}) {
                startNewGame({ difficulty, mode: 'ai' });
                await waitSeconds(warmupSeconds);
                resetSamples();
                await waitSeconds(durationSeconds);
                return readDiagnostics();
            },
            async runCombatScenario({ barracksPerSide = 4, warmupSeconds = 10, durationSeconds = 30 } = {}) {
                if (!Number.isInteger(barracksPerSide) || barracksPerSide < 1) {
                    throw new RangeError('Combat scenario needs at least one barracks per side');
                }
                startNewGame({ difficulty: 'normal', mode: 'ai' });
                enemyAIEnabled = false;
                const simulation = battleSimulation;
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
                    if (session.state !== 'PLAYING' || battleSimulation !== simulation) return;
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
                    resetSamples();
                    await waitSeconds(durationSeconds);
                } finally {
                    window.clearInterval(feeder);
                }
                return readDiagnostics();
            },
            prepareRewardScenario(mode = 'ready') {
                if (session.state !== 'PLAYING' || !battleSimulation) {
                    throw new Error('Start a match before preparing the reward scenario');
                }
                enemyAIEnabled = false;
                clearStrikes(matchState);
                matchState.rewards.player.strikeActiveUntilMs = {};
                rewardEffectsView.clear();
                matchState.rewards.player.cooldownUntilMs = gameplayClockMs;
                matchState.rewards.player.shieldUntilMs = 0;
                battlefieldView.syncShields(currentShieldState(), gameplayClockMs);
                const { world } = battleSimulation;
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
                const playerEconomy = battleSimulation.world.getComponent(
                    battleSimulation.playerBase,
                    ECS_COMPONENTS.economy
                );
                if (!playerEconomy) throw new Error('Player economy is unavailable in the reward scenario');
                playerEconomy.gold = mode === 'insufficient-gold' ? 0 : 1200;
                gold = playerEconomy.gold;
                matchState.combatPoints.player = 100;
                if (mode !== 'no-target') {
                    for (const x of [-56, -25, 7, 38]) {
                        rewardScenarioEntities.push(spawnScenarioStructure('turret', false, { x, y: 0, z: -15 }));
                    }
                    rewardScenarioEntities.push(spawnScenarioStructure('turret', false, { x: 0, y: 0, z: 30 }));
                }
                hudPresenter.invalidateRewards();
            },
            setNexusHealth(faction, value) {
                if (session.state !== 'PLAYING' || !battleSimulation) {
                    throw new Error('Start a match before setting a Nexus health');
                }
                if (!Number.isFinite(value) || value < 0) {
                    throw new RangeError('Nexus health must be a finite number of zero or more');
                }
                const base = faction === ECS_FACTIONS.player ? battleSimulation.playerBase : battleSimulation.enemyBase;
                const health = battleSimulation.world.getComponent(base, ECS_COMPONENTS.health);
                if (!health) throw new Error('That Nexus has already been destroyed');
                health.current = Math.min(value, health.max);
            },
            assertConsistency() {
                const report = checkVisualConsistency(battleSimulation?.world, battlefieldView);
                if (!isConsistent(report)) throw new Error(describeInconsistencies(report));
            },
            lifecycleCounts: () => battlefieldView.lifecycleCounts(),
            screenPointFor(x, z) {
                const point = new THREE.Vector3(x, 0, z).project(camera);
                const rect = renderer.domElement.getBoundingClientRect();
                return {
                    x: rect.left + (point.x + 1) / 2 * rect.width,
                    y: rect.top + (1 - point.y) / 2 * rect.height
                };
            },
            setHealth(entity, value) {
                if (session.state !== 'PLAYING' || !battleSimulation) {
                    throw new Error('Start a match before setting an entity health');
                }
                if (!Number.isFinite(value) || value < 0) {
                    throw new RangeError('Entity health must be a finite number of zero or more');
                }
                const health = battleSimulation.world.getComponent(entity, ECS_COMPONENTS.health);
                if (!health) throw new Error('That entity has no health');
                health.current = Math.min(value, health.max);
            },
            setEnemyAiEnabled(enabled) {
                enemyAIEnabled = enabled;
            },
            entities(filter) {
                const world = battleSimulation?.world;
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
                scene.traverse((object) => {
                    if (!(object instanceof THREE.Mesh)) return;
                    geometries.add(object.geometry);
                    if (Array.isArray(object.material)) for (const material of object.material) materials.add(material);
                    else materials.add(object.material);
                });
                const effectStats = combatEffects.stats();
                return {
                    geometries: renderer.info.memory.geometries,
                    textures: renderer.info.memory.textures,
                    sceneGeometries: geometries.size,
                    sceneMaterials: materials.size,
                    effectGeometries: effectStats.geometries,
                    effectMaterials: effectStats.materials
                };
            },
            async runStressScenario(explosionCount = 30, intervalMs = 200) {
                if (!Number.isInteger(explosionCount) || explosionCount < 1
                    || !Number.isFinite(intervalMs) || intervalMs < 1) {
                    throw new RangeError('Stress scenario requires a positive count and interval');
                }
                startNewGame();
                enemyAIEnabled = false;
                const simulation = battleSimulation;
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
                    const playerFactory = placeDiagnosticStructure(
                        simulation.world,
                        ECS_FACTIONS.player,
                        'barracks',
                        { x, y: 0, z: PLAYER_BASE_POSITION.z }
                    );
                    const enemyFactory = placeDiagnosticStructure(
                        simulation.world,
                        ECS_FACTIONS.enemy,
                        'barracks',
                        { x, y: 0, z: ENEMY_BASE_POSITION.z }
                    );
                    battlefieldView.declareWithoutVisual(playerFactory);
                    battlefieldView.declareWithoutVisual(enemyFactory);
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
                stats.soldiersTrained += battlefieldView.unitsProduced(simulation.drainProductionEvents());
                for (const factory of testFactories) {
                    simulation.world.removeEntity(factory);
                    battlefieldView.forgetWithoutVisual(factory);
                }
                for (const x of [-5, 0, 5]) spawnScenarioStructure('turret', false, { x, y: 0, z: 0 });
                resetSamples();
                let explosionIndex = 0;
                await new Promise((resolve) => {
                    const timer = window.setInterval(() => {
                        createCinematicExplosion(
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
        if (diagnosticsOptions && !diagnosticsOptions.blur) disableBackdropBlur(document);
        const scenario = diagnosticsOptions?.scenario;
        if (diagnosticsOptions && scenario) {
            // `?scenario=` runs a scenario on load and leaves its result on screen, so a
            // phone can be measured without a debugging console.
            const overlay = diagnosticsOverlay ?? new DiagnosticsOverlay(document.body);
            diagnosticsOverlay = overlay;
            const scenarioName = scenario === 'combat' ? 'combate' : 'partida (Normal)';
            overlay.showMessage(`Midiendo ${scenarioName}… no toques la pantalla (unos 40 s)`);
            const runScenario = async () => {
                const diagnostics = window.__gameDiagnostics;
                if (!diagnostics) return;
                const reading = scenario === 'combat'
                    ? await diagnostics.runCombatScenario()
                    : await diagnostics.runMatchScenario();
                const environment = diagnostics.environment();
                const heading = [
                    `RESULTADO · ${scenarioName} · ${reading.sampleCount ?? 0} fotogramas`,
                    `Ajustes: dpr ${diagnosticsOptions.maxPixelRatio ?? 'por defecto'} → renderer `
                        + `${environment.rendererPixelRatio} (${environment.drawingBuffer}) · `
                        + `ondas ${diagnosticsOptions.shockwaves ? 'sí' : 'no'} · humo ${diagnosticsOptions.smoke ? 'sí' : 'no'} · `
                        + `desenfoque ${diagnosticsOptions.blur ? 'sí' : 'no'} · barras ${diagnosticsOptions.bars ? 'sí' : 'no'}`,
                    `GPU: ${environment.gpuRenderer}`
                ];
                if (scenario === 'match') {
                    heading.push(`Nexo del jugador al final: ${reading.playerNexusHealth ?? 'partida terminada'}`);
                }
                overlay.showResult(formatDiagnosticsResult(heading, reading));
                console.info('[diagnostics] result', JSON.stringify({ options: diagnosticsOptions, environment, reading }));
            };
            window.setTimeout(() => {
                runScenario().catch((error: unknown) => {
                    overlay.showResult([`El escenario falló: ${error instanceof Error ? error.message : String(error)}`]);
                });
            }, 1000);
        }
    }

    let initialized = false;
    function initApp() {
        if (initialized) return;
        initialized = true;
        initEngine();
        ui.bindActions({
            startGame: (settings) => startNewGame(settings),
            restartGame: resetGame,
            exitToMenu: exitToMainMenu,
            pauseGame: togglePause,
            resumeGame: togglePause,
            toggleSellMode,
            cancelMode,
            confirmSale,
            selectBuilding: selectBuildingToPlace,
            trainUnit,
            activateReward: activatePlayerReward,
            toggleAutoZoom: () => {
                const enabled = !cameraController.autoZoomEnabled;
                cameraController.setAutoZoomEnabled(enabled);
                if (enabled) showToast('Zoom automático activado');
            }
        });
        unlockSubscriptions.push(unlocks.on('unlocked', ({ definition }) => {
            updateUnlockUI();
            if (session.state === 'PLAYING') {
                showToast(`RECOMPENSA: ${definition?.title ?? ''}`);
            }
        }));
        unlockSubscriptions.push(unlocks.on('expired', () => updateUnlockUI()));
        unlockSubscriptions.push(unlocks.on('consumed', () => updateUnlockUI()));
        updateUnlockUI();
        frameLoop = new GameFrameLoop(animate);
        frameLoop.start();
    }

    initApp();

    return {
        dispose() {
            frameLoop?.stop();
            inputController?.detach();
            placementGhost?.dispose();
            rewardEffectsView?.dispose();
            shieldRippleView?.dispose();
            renderCoordinator?.dispose();
            diagnosticsOverlay?.dispose();
            for (const unsubscribe of unlockSubscriptions.splice(0)) unsubscribe();
        },
        get state() {
            return session.state;
        }
    };
}
