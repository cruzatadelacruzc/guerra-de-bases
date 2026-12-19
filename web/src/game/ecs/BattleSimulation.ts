import type { ShieldInterception, SimulationShield } from './shieldHooks.ts';
import { COMPONENTS } from './components.ts';
import type { ComponentName, Entity, Faction } from './components.ts';
import { createInitialBattle } from './initialBattle.ts';
import type {
  ProjectileImpact,
  ProductionCompletedEvent,
  ResourceIncome,
  WeaponFireEvent
} from './systems.ts';
import {
  findNearestTarget,
  runMovementSystem,
  runProjectileSystem,
  runProductionSystem,
  runResourceGenerationSystem,
  runWeaponSystem
} from './systems.ts';
import { World } from './World.ts';

const FIXED_STEP_SECONDS = 1 / 30;
const MAX_FRAME_DELTA_SECONDS = 0.1;
const MAX_STEPS_PER_FRAME = 3;
const SOLDIER_QUERY = [
  COMPONENTS.soldier,
  COMPONENTS.faction,
  COMPONENTS.transform,
  COMPONENTS.movement,
  COMPONENTS.health
] satisfies readonly ComponentName[];
const TARGET_QUERY = [
  COMPONENTS.targetable,
  COMPONENTS.faction,
  COMPONENTS.transform,
  COMPONENTS.health
] satisfies readonly ComponentName[];
const WEAPON_QUERY = [
  COMPONENTS.weapon,
  COMPONENTS.faction,
  COMPONENTS.transform,
  COMPONENTS.health
] satisfies readonly ComponentName[];
const COLLIDER_QUERY = [
  COMPONENTS.collider,
  COMPONENTS.transform,
  COMPONENTS.health
] satisfies readonly ComponentName[];

/** The parts of one fixed step, in the order they run. */
export const SIMULATION_PHASES = [
  'queries',
  'targeting',
  'movement',
  'weapons',
  'production',
  'resources',
  'projectiles'
] as const;
export type SimulationPhase = typeof SIMULATION_PHASES[number];

/** Optional development timing hook; the simulation never reads what it records. */
export interface SimulationProfiler {
  now(): number;
  record(phase: SimulationPhase, milliseconds: number): void;
}

export class BattleSimulation {
  readonly world: World;
  readonly playerBase: Entity;
  readonly enemyBase: Entity;
  #accumulator = 0;
  #targets = new Map<Entity, Entity>();
  #soldiers: Entity[] = [];
  #candidates: Entity[] = [];
  #playerTargets: Entity[] = [];
  #enemyTargets: Entity[] = [];
  #weaponOwners: Entity[] = [];
  #generators: Entity[] = [];
  #factories: Entity[] = [];
  #projectiles: Entity[] = [];
  #obstacles: Entity[] = [];
  readonly #shield: SimulationShield | undefined;
  /** The simulation clock: gameplay milliseconds, advanced one fixed step at a time. */
  #clockMs = 0;
  #shieldInterceptions: ShieldInterception[] = [];
  #weaponEvents: WeaponFireEvent[] = [];
  #productionEvents: ProductionCompletedEvent[] = [];
  #projectileImpacts: ProjectileImpact[] = [];
  #generatedIncome: ResourceIncome = { player: 0, enemy: 0 };
  readonly #profiler: SimulationProfiler | undefined;
  #lastStepCount = 0;

  constructor(options: {
    enemyBaseIncome?: number;
    /**
     * Builds the shield rules once the world exists (they read it), so the game, the AI runner and the
     * test harness all plug in the same policy. Without it nothing is protected, intercepted or blocked.
     */
    createShield?: (world: World, bases: Readonly<Record<Faction, Entity>>) => SimulationShield;
    profiler?: SimulationProfiler;
  } = {}) {
    const battle = createInitialBattle(options.enemyBaseIncome);
    this.world = battle.world;
    this.playerBase = battle.playerBase;
    this.enemyBase = battle.enemyBase;
    this.#shield = options.createShield?.(this.world, { player: this.playerBase, enemy: this.enemyBase });
    this.#profiler = options.profiler;
  }

  /** The simulation clock in milliseconds; the shield's activation and expiry are judged against it. */
  get clockMs(): number {
    return this.#clockMs;
  }

  /** Aligns the simulation clock with the gameplay clock; the driver calls it before each `advance`. */
  setClockMs(clockMs: number): void {
    if (!Number.isFinite(clockMs) || clockMs < 0) {
      throw new RangeError('Simulation clock must be a finite, non-negative number of milliseconds');
    }
    this.#clockMs = clockMs;
  }

  /** Fixed steps run by the last `advance` call. */
  get lastStepCount(): number {
    return this.#lastStepCount;
  }

  advance(frameDeltaSeconds: number): void {
    if (!Number.isFinite(frameDeltaSeconds) || frameDeltaSeconds < 0) {
      throw new RangeError('Simulation delta must be a finite, non-negative number');
    }

    this.#accumulator += Math.min(frameDeltaSeconds, MAX_FRAME_DELTA_SECONDS);
    let steps = 0;

    while (this.#accumulator >= FIXED_STEP_SECONDS && steps < MAX_STEPS_PER_FRAME) {
      this.#advanceStep(FIXED_STEP_SECONDS);
      this.#accumulator -= FIXED_STEP_SECONDS;
      steps++;
    }

    if (steps === MAX_STEPS_PER_FRAME && this.#accumulator >= FIXED_STEP_SECONDS) {
      this.#accumulator = 0;
    }
    this.#lastStepCount = steps;
  }

  getTarget(entity: Entity): Entity | undefined {
    return this.world.getComponent(entity, COMPONENTS.targeting)?.target;
  }

  drainWeaponEvents(): WeaponFireEvent[] {
    return this.#weaponEvents.splice(0);
  }

  drainProjectileImpacts(): ProjectileImpact[] {
    return this.#projectileImpacts.splice(0);
  }

  drainShieldInterceptions(): ShieldInterception[] {
    return this.#shieldInterceptions.splice(0);
  }

  drainProductionEvents(): ProductionCompletedEvent[] {
    return this.#productionEvents.splice(0);
  }

  drainGeneratedIncome(): ResourceIncome {
    const income = this.#generatedIncome;
    this.#generatedIncome = { player: 0, enemy: 0 };
    return income;
  }

  #lap(profiler: SimulationProfiler, phase: SimulationPhase, start: number): number {
    const now = profiler.now();
    profiler.record(phase, now - start);
    return now;
  }

  #advanceStep(deltaSeconds: number): void {
    this.#clockMs += deltaSeconds * 1000;
    const profiler = this.#profiler;
    let mark = profiler ? profiler.now() : 0;
    this.world.queryInto(this.#soldiers, SOLDIER_QUERY);
    this.world.queryInto(this.#candidates, TARGET_QUERY);
    this.world.queryInto(this.#weaponOwners, WEAPON_QUERY);
    this.world.queryInto(this.#obstacles, COLLIDER_QUERY);
    this.#playerTargets.length = 0;
    this.#enemyTargets.length = 0;
    for (const entity of this.#candidates) {
      const faction = this.world.getComponent(entity, COMPONENTS.faction);
      if (faction === 'player') this.#playerTargets.push(entity);
      else if (faction === 'enemy') this.#enemyTargets.push(entity);
    }
    if (profiler) mark = this.#lap(profiler, 'queries', mark);
    this.#targets.clear();

    for (const soldier of this.#soldiers) {
      const targeting = this.world.getComponent(soldier, COMPONENTS.targeting);
      if (targeting) targeting.target = undefined;
      const health = this.world.getComponent(soldier, COMPONENTS.health);
      if (!health || health.current <= 0) continue;
      const faction = this.world.getComponent(soldier, COMPONENTS.faction);
      const candidates = faction === 'player' ? this.#enemyTargets : this.#playerTargets;
      const target = findNearestTarget(this.world, soldier, candidates);
      if (target !== undefined) {
        this.#targets.set(soldier, target);
        if (targeting) targeting.target = target;
      }
    }

    for (const weaponOwner of this.#weaponOwners) {
      if (this.world.getComponent(weaponOwner, COMPONENTS.soldier)) continue;
      const targeting = this.world.getComponent(weaponOwner, COMPONENTS.targeting);
      if (targeting) targeting.target = undefined;
      const faction = this.world.getComponent(weaponOwner, COMPONENTS.faction);
      const candidates = faction === 'player' ? this.#enemyTargets : this.#playerTargets;
      const target = findNearestTarget(this.world, weaponOwner, candidates);
      const weapon = this.world.getComponent(weaponOwner, COMPONENTS.weapon);
      const ownerPosition = this.world.getComponent(weaponOwner, COMPONENTS.transform);
      const targetPosition = target === undefined
        ? undefined
        : this.world.getComponent(target, COMPONENTS.transform);
      if (target === undefined || !weapon || !ownerPosition || !targetPosition) continue;
      const distance = Math.hypot(
        targetPosition.x - ownerPosition.x,
        targetPosition.z - ownerPosition.z
      );
      if (distance <= weapon.range) {
        this.#targets.set(weaponOwner, target);
        if (targeting) targeting.target = target;
      }
    }
    if (profiler) mark = this.#lap(profiler, 'targeting', mark);

    for (const soldier of this.#soldiers) {
      const target = this.#targets.get(soldier);
      if (target === undefined) continue;
      const targetPosition = this.world.getComponent(target, COMPONENTS.transform);
      if (!targetPosition) continue;
      const health = this.world.getComponent(soldier, COMPONENTS.health);
      if (health && health.current > 0) {
        runMovementSystem(
          this.world,
          soldier,
          targetPosition,
          deltaSeconds,
          this.#obstacles,
          this.#shield,
          this.#clockMs
        );
      }
    }
    if (profiler) mark = this.#lap(profiler, 'movement', mark);

    for (const weaponOwner of this.#weaponOwners) {
      const event = runWeaponSystem(
        this.world,
        weaponOwner,
        this.#targets.get(weaponOwner),
        deltaSeconds
      );
      if (event) this.#weaponEvents.push(event);
    }
    if (profiler) mark = this.#lap(profiler, 'weapons', mark);

    runProductionSystem(this.world, deltaSeconds, this.#productionEvents, this.#factories);
    if (profiler) mark = this.#lap(profiler, 'production', mark);
    const income = runResourceGenerationSystem(this.world, deltaSeconds, this.#generators, {
      player: this.playerBase,
      enemy: this.enemyBase
    });
    this.#generatedIncome.player += income.player;
    this.#generatedIncome.enemy += income.enemy;
    if (profiler) mark = this.#lap(profiler, 'resources', mark);
    runProjectileSystem(
      this.world,
      deltaSeconds,
      this.#projectileImpacts,
      this.#projectiles,
      this.#shield,
      this.#clockMs,
      this.#shieldInterceptions
    );
    if (profiler) this.#lap(profiler, 'projectiles', mark);
  }
}
