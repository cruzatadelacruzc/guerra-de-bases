import type { Entity, Faction } from '../ecs/components.ts';
import { COMPONENTS } from '../ecs/components.ts';
import { applyDamageSystem } from '../ecs/systems.ts';
import type { DamageResult } from '../ecs/systems.ts';
import type { ShieldDamage, ShieldInterception, SimulationShield } from '../ecs/shieldHooks.ts';
import type { World } from '../ecs/World.ts';
import { STRUCTURE_HALF_EXTENT } from '../definitions/structures.ts';
import { getRewardDefinition } from '../rewardSystem.ts';
import {
  footprintTouchesZone,
  isInsideDome,
  isInsideZone,
  nearestDomeSurfacePoint,
  resolveBoundaryMove,
  segmentDomeEntry
} from '../shieldGeometry.ts';
import type { DomePoint, ShieldZone } from '../shieldGeometry.ts';
import type { MatchState } from './MatchState.ts';

type Bases = Readonly<Record<Faction, Entity>>;

/** One faction's shield while it lasts: the area it protects and when it rose and falls, on the gameplay clock. */
export interface ActiveShield {
  readonly faction: Faction;
  readonly zone: ShieldZone;
  readonly fromMs: number;
  readonly untilMs: number;
}

export function opponentOf(faction: Faction): Faction {
  return faction === 'player' ? 'enemy' : 'player';
}

/** The protected area of `faction`: a disc around its Nexus, the radius coming from the reward definition. */
export function shieldZoneOf(world: World, bases: Bases, faction: Faction): ShieldZone | undefined {
  const nexus = world.getComponent(bases[faction], COMPONENTS.transform);
  if (!nexus) return undefined;
  return { cx: nexus.x, cz: nexus.z, radius: getRewardDefinition('defensive_shield').radius ?? 0 };
}

/**
 * The last shield `faction` raised, whether or not it still stands at `nowMs`: strikes look back at
 * the part of a frame during which it was up. Undefined if the faction never raised one.
 */
export function lastShieldOf(world: World, match: MatchState, bases: Bases, faction: Faction): ActiveShield | undefined {
  const untilMs = match.rewards[faction].shieldUntilMs;
  if (untilMs <= 0) return undefined;
  const zone = shieldZoneOf(world, bases, faction);
  if (!zone) return undefined;
  const durationMs = getRewardDefinition('defensive_shield').durationSeconds * 1000;
  return { faction, zone, fromMs: untilMs - durationMs, untilMs };
}

/** The shield `faction` has up at `nowMs`, if any. */
export function activeShieldOf(
  world: World,
  match: MatchState,
  bases: Bases,
  faction: Faction,
  nowMs: number
): ActiveShield | undefined {
  const shield = lastShieldOf(world, match, bases, faction);
  return shield && shield.untilMs > nowMs ? shield : undefined;
}

/**
 * Which shields stand at `nowMs`, as a short key. Where building is allowed depends on it, so a placement
 * preview is re-checked exactly when this changes, even if the pointer has not moved.
 */
export function shieldStateKey(match: MatchState, nowMs: number): string {
  return `${match.rewards.player.shieldUntilMs > nowMs ? 1 : 0}${match.rewards.enemy.shieldUntilMs > nowMs ? 1 : 0}`;
}

/** Every protected area standing at `nowMs`: what construction may not touch. */
export function activeShieldZones(world: World, match: MatchState, bases: Bases, nowMs: number): ShieldZone[] {
  const zones: ShieldZone[] = [];
  for (const faction of ['player', 'enemy'] as const) {
    const shield = activeShieldOf(world, match, bases, faction, nowMs);
    if (shield) zones.push(shield.zone);
  }
  return zones;
}

/** Does the area of `shield` cover this entity: the Nexus always, a structure by its footprint, a soldier by its centre? */
function isCovered(world: World, bases: Bases, shield: ActiveShield, entity: Entity): boolean {
  if (entity === bases[shield.faction]) return true;
  const transform = world.getComponent(entity, COMPONENTS.transform);
  if (!transform) return false;
  const building = world.getComponent(entity, COMPONENTS.building);
  if (building) return footprintTouchesZone(shield.zone, transform.x, transform.z, STRUCTURE_HALF_EXTENT[building.kind]);
  if (world.getComponent(entity, COMPONENTS.soldier)) return isInsideZone(shield.zone, transform.x, transform.z);
  return false;
}

/**
 * The one rule of protection. A target is protected when its faction's shield is up, the area covers
 * it, and the attack comes from outside the dome: `origin` is where it was launched, or undefined
 * for an attack that always comes from outside (a strike from the attacker's Nexus or aircraft).
 * An attack launched from inside the dome, by an infiltrated enemy, is never stopped.
 */
export function protectingShield(
  world: World,
  match: MatchState,
  bases: Bases,
  target: Entity,
  origin: Readonly<DomePoint> | undefined,
  nowMs: number
): ActiveShield | undefined {
  const faction = world.getComponent(target, COMPONENTS.faction);
  if (faction === undefined) return undefined;
  const shield = activeShieldOf(world, match, bases, faction, nowMs);
  if (!shield) return undefined;
  if (origin && isInsideDome(shield.zone, origin)) return undefined;
  return isCovered(world, bases, shield, target) ? shield : undefined;
}

/** Strikes launch from outside, so the shield covers an entity against them exactly when it is covered. */
export function isProtectedFromStrike(
  world: World,
  match: MatchState,
  bases: Bases,
  target: Entity,
  nowMs: number
): boolean {
  return protectingShield(world, match, bases, target, undefined, nowMs) !== undefined;
}

/** Reward damage bypasses the simulation's projectiles; it goes through the same rule here. */
export function applyRewardDamage(
  world: World,
  match: MatchState,
  bases: Bases,
  target: Entity,
  damage: number,
  nowMs: number
): DamageResult {
  const dealt = isProtectedFromStrike(world, match, bases, target, nowMs) ? 0 : damage;
  return applyDamageSystem(world, target, dealt);
}

/**
 * Called when `faction` raises its shield: the enemy soldiers already inside are the infiltrators.
 * They may fight and leave but, once out, cannot come back during this activation.
 */
export function registerInfiltrators(world: World, match: MatchState, bases: Bases, faction: Faction): void {
  const infiltrators = match.shieldInfiltrators[faction];
  infiltrators.clear();
  const zone = shieldZoneOf(world, bases, faction);
  if (!zone) return;
  for (const entity of world.query(COMPONENTS.soldier, COMPONENTS.faction, COMPONENTS.transform, COMPONENTS.health)) {
    if (world.getComponent(entity, COMPONENTS.faction) === faction) continue;
    const health = world.getComponent(entity, COMPONENTS.health);
    const transform = world.getComponent(entity, COMPONENTS.transform);
    if (health && transform && health.current > 0 && isInsideZone(zone, transform.x, transform.z)) infiltrators.add(entity);
  }
}

/** Forgets infiltrators that died or were removed, and all of them once the shield is down. */
export function pruneInfiltrators(world: World, match: MatchState, nowMs: number): void {
  for (const faction of ['player', 'enemy'] as const) {
    const infiltrators = match.shieldInfiltrators[faction];
    if (infiltrators.size === 0) continue;
    if (match.rewards[faction].shieldUntilMs <= nowMs) {
      infiltrators.clear();
      continue;
    }
    for (const entity of infiltrators) {
      const health = world.getComponent(entity, COMPONENTS.health);
      if (!health || health.current <= 0) infiltrators.delete(entity);
    }
  }
}

/**
 * The shield rules as the simulation uses them. One instance serves the game, the AI runner and the
 * test harness, so every mode protects, intercepts and blocks identically; it reads match state and
 * the world and owns nothing but the geometry it calls.
 */
export class ShieldPolicy implements SimulationShield {
  readonly #world: World;
  readonly #match: MatchState;
  readonly #bases: Bases;

  constructor(world: World, match: MatchState, bases: Bases) {
    this.#world = world;
    this.#match = match;
    this.#bases = bases;
  }

  activeShield(faction: Faction, nowMs: number): ActiveShield | undefined {
    return activeShieldOf(this.#world, this.#match, this.#bases, faction, nowMs);
  }

  activeZones(nowMs: number): ShieldZone[] {
    return activeShieldZones(this.#world, this.#match, this.#bases, nowMs);
  }

  resolveDamage(
    target: Entity,
    damage: number,
    origin: Readonly<DomePoint>,
    impact: Readonly<DomePoint>,
    nowMs: number
  ): ShieldDamage {
    const shield = protectingShield(this.#world, this.#match, this.#bases, target, origin, nowMs);
    if (!shield || damage <= 0) return { damage };
    return { damage: 0, absorbed: { faction: shield.faction, point: nearestDomeSurfacePoint(shield.zone, impact) } };
  }

  interceptProjectile(
    target: Entity,
    origin: Readonly<DomePoint>,
    from: Readonly<DomePoint>,
    to: Readonly<DomePoint>,
    nowMs: number
  ): ShieldInterception | undefined {
    const faction = this.#world.getComponent(target, COMPONENTS.faction);
    if (faction === undefined) return undefined;
    const shield = this.activeShield(faction, nowMs);
    if (!shield) return undefined;
    // A shot launched inside the dome (by an infiltrated enemy) was never outside it: it may leave and hit.
    if (isInsideDome(shield.zone, origin)) return undefined;
    const entry = segmentDomeEntry(shield.zone, from, to);
    if (!entry) return undefined;
    if (entry.t > 0) {
      return { faction, kind: 'projectile', point: entry.point, projectilePoint: entry.point };
    }
    // The shield rose around a shot already in flight: it is stopped where it is, and the ripple marks
    // where its launch path met the dome, so the stop is not a new impact behind the moving shot.
    const crossing = segmentDomeEntry(shield.zone, origin, from);
    return {
      faction,
      kind: 'projectile',
      point: crossing?.point ?? nearestDomeSurfacePoint(shield.zone, from),
      projectilePoint: { x: from.x, y: from.y, z: from.z }
    };
  }

  constrainStep(
    entity: Entity,
    from: Readonly<{ x: number; z: number }>,
    to: Readonly<{ x: number; z: number }>,
    dirX: number,
    dirZ: number,
    travel: number,
    nowMs: number
  ): { x: number; z: number } | undefined {
    const faction = this.#world.getComponent(entity, COMPONENTS.faction);
    if (faction === undefined) return undefined;
    const owner = opponentOf(faction);
    const shield = this.activeShield(owner, nowMs);
    if (!shield) return undefined;
    const infiltrators = this.#match.shieldInfiltrators[owner];
    if (infiltrators.has(entity)) {
      // An infiltrator moves freely, and loses that freedom the moment it steps out.
      if (!isInsideZone(shield.zone, to.x, to.z)) infiltrators.delete(entity);
      return undefined;
    }
    if (isInsideZone(shield.zone, from.x, from.z)) return undefined;
    const move = resolveBoundaryMove(shield.zone, from, to, dirX, dirZ, travel);
    return move.blocked ? { x: move.x, z: move.z } : undefined;
  }

  /** Per frame housekeeping: forgets infiltrators that died and clears them when the shield falls. */
  tick(nowMs: number): void {
    pruneInfiltrators(this.#world, this.#match, nowMs);
  }
}

export function createShieldPolicy(world: World, match: MatchState, bases: Bases): ShieldPolicy {
  return new ShieldPolicy(world, match, bases);
}
