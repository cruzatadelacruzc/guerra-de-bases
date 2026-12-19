import type { Faction } from '../game/ecs/components.ts';
import type { DomePoint } from '../game/shieldGeometry.ts';
import type { ShieldRippleView } from './ShieldRippleView.ts';

/** What the view needs of any strike event: only the ones carrying a dome point mean something to it. */
interface RippleSource {
  readonly type: string;
  readonly faction?: Faction;
  readonly point?: DomePoint;
}

interface ShieldStop {
  readonly faction: Faction;
  readonly point: DomePoint;
}

interface ImpactLike {
  readonly absorbed?: ShieldStop;
}

const STRIKE_EVENTS_WITH_RIPPLE: ReadonlySet<string> = new Set(['intercepted', 'payload-disarmed', 'absorbed']);

/**
 * Turns what the domain reports about the shield into what the player sees: a ripple on the dome where it
 * stopped a shot, a shell, a bomb or a payload, and no explosion on a target the shield protected. It
 * decides nothing about the rules: it draws the points and factions the domain gave it.
 */
export class ShieldFeedback {
  readonly #ripples: ShieldRippleView;
  readonly #centreOf: (faction: Faction) => Readonly<{ x: number; z: number }>;

  constructor(ripples: ShieldRippleView, centreOf: (faction: Faction) => Readonly<{ x: number; z: number }>) {
    this.#ripples = ripples;
    this.#centreOf = centreOf;
  }

  /** A ripple where `faction`'s shield stopped something, on the dome around its Nexus. */
  ripple(point: Readonly<DomePoint>, faction: Faction): void {
    this.#ripples.spawn(point, this.#centreOf(faction), faction);
  }

  /** Shots the simulation's shield stopped this frame. */
  interceptions(stops: readonly ShieldStop[]): void {
    for (const stop of stops) this.ripple(stop.point, stop.faction);
  }

  /** Strike events: shells and bombs stopped, payloads disarmed, blasts the dome took. Others draw nothing here. */
  strikeEvents(events: readonly RippleSource[]): void {
    for (const event of events) {
      if (!STRIKE_EVENTS_WITH_RIPPLE.has(event.type) || !event.point || !event.faction) continue;
      this.ripple(event.point, event.faction);
    }
  }

  /**
   * Draws the ripple for each hit the shield took and returns the impacts that are still real hits: the
   * ones to show an explosion for. A hit on a protected target gets a ripple, never an explosion.
   */
  impacts<T extends ImpactLike>(impacts: readonly T[]): readonly T[] {
    let absorbed = false;
    for (const impact of impacts) {
      if (!impact.absorbed) continue;
      absorbed = true;
      this.ripple(impact.absorbed.point, impact.absorbed.faction);
    }
    return absorbed ? impacts.filter((impact) => !impact.absorbed) : impacts;
  }
}
