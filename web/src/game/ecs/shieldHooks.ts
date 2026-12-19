import type { DomePoint } from '../shieldGeometry.ts';
import type { Entity, Faction } from './components.ts';

/** What the shield stopped, for the view: a ripple on the dome surface and where the shot ended. */
export interface ShieldInterception {
  /** The faction whose shield stopped it. */
  readonly faction: Faction;
  /** What was stopped. */
  readonly kind: 'projectile' | 'shell' | 'bomb' | 'payload';
  /** Where it touched the dome surface: the ripple goes here. */
  readonly point: DomePoint;
  /** Where the stopped shot was removed (the same as `point` unless the shield rose around it). */
  readonly projectilePoint: DomePoint;
}

/** A hit the shield took without letting it through, at the dome surface nearest the impact. */
export interface ShieldAbsorption {
  readonly faction: Faction;
  readonly point: DomePoint;
}

export interface ShieldDamage {
  /** What the target still takes: 0 when the shield protects it from this attack. */
  readonly damage: number;
  /** Set when the shield took the hit. */
  readonly absorbed?: ShieldAbsorption;
}

/**
 * What the ECS simulation asks of the defensive shield. The rules live behind this interface (in
 * the match layer's shield policy) so the simulation never knows about match state, and every
 * simulation mode (the game, the AI runner, the test harness) plugs in the same implementation.
 * `nowMs` is the simulation clock, so activation and expiry do not depend on the frame rate.
 */
export interface SimulationShield {
  /** The one source-aware damage rule: `origin` is where the attack was launched. */
  resolveDamage(
    target: Entity,
    damage: number,
    origin: Readonly<DomePoint>,
    impact: Readonly<DomePoint>,
    nowMs: number
  ): ShieldDamage;
  /** A hostile projectile stopped by the dome during the step `from`→`to`, or undefined. */
  interceptProjectile(
    target: Entity,
    origin: Readonly<DomePoint>,
    from: Readonly<DomePoint>,
    to: Readonly<DomePoint>,
    nowMs: number
  ): ShieldInterception | undefined;
  /** Where an enemy's step ends when the opposing shield forbids entering; undefined when it does not apply. */
  constrainStep(
    entity: Entity,
    from: Readonly<{ x: number; z: number }>,
    to: Readonly<{ x: number; z: number }>,
    dirX: number,
    dirZ: number,
    travel: number,
    nowMs: number
  ): { x: number; z: number } | undefined;
}
