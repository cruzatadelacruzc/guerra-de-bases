import {
  aircraftHeight,
  apexHeightFor,
  ballisticPoint,
  bombPoint,
  bombReleaseHeight,
  muzzleOrigin
} from '../ballistics.ts';
import { COMPONENTS } from '../ecs/components.ts';
import type { Entity, Faction } from '../ecs/components.ts';
import type { World } from '../ecs/World.ts';
import {
  AIR_STRIKE_BOMB_FALL_SECONDS,
  AIR_STRIKE_BOMB_OFFSETS,
  AIR_STRIKE_FLIGHT_SECONDS,
  AIR_STRIKE_RUN_HALF_LENGTH,
  ARTILLERY_IMPACT_OFFSETS,
  ARTILLERY_LAUNCH_DELAY_SECONDS,
  ARTILLERY_SALVO_INTERVAL_SECONDS,
  ARTILLERY_SHELL_FLIGHT_SECONDS,
  artilleryStrikeDurationSeconds,
  getRewardDefinitionForDifficulty,
  getStrikePattern
} from '../rewardSystem.ts';
import type { Difficulty, StrikeAim, StrikeId } from '../rewardSystem.ts';
import { firstDomeEntryAlong, nearestDomeSurfacePoint, segmentDomeEntry } from '../shieldGeometry.ts';
import type { DomePoint } from '../shieldGeometry.ts';
import type { MatchState } from './MatchState.ts';
import { applyRewardDamage, lastShieldOf, opponentOf, protectingShield } from './shield.ts';
import type { ActiveShield } from './shield.ts';
import type { ActiveStrike, BombState, StrikeHit } from './strikeState.ts';
import { isStrikeTarget } from './strikeTargets.ts';

/** What happened to the strikes in one frame, for the presentation; the damage never depends on it. */
export type StrikeEvent =
  | { type: 'shell-launched'; strikeId: number; faction: Faction; index: number }
  | { type: 'bomb-released'; strikeId: number; faction: Faction; index: number }
  | { type: 'impact'; strikeId: number; faction: Faction; kind: StrikeId; index: number; x: number; z: number }
  | { type: 'strike-finished'; strikeId: number }
  /** The opposing shield stopped a shell or a falling bomb: ripple on `point`, the shot ends at `projectilePoint`. */
  | {
      type: 'intercepted';
      strikeId: number;
      /** The faction whose shield did it. */
      faction: Faction;
      kind: 'shell' | 'bomb';
      index: number;
      point: DomePoint;
      projectilePoint: DomePoint;
    }
  /** The aircraft entered the shield with bombs aboard: they are disarmed, a ripple marks where it crossed. */
  | { type: 'payload-disarmed'; strikeId: number; faction: Faction; point: DomePoint; bombs: readonly number[] }
  /** An explosion outside the dome reached protected entities and did them no harm. */
  | { type: 'absorbed'; strikeId: number; faction: Faction; point: DomePoint };

/** Damage per impact when the reward definition does not give one (the values GameApplication used). */
const FALLBACK_DAMAGE: Readonly<Record<StrikeId, number>> = Object.freeze({ artillery_strike: 120, air_strike: 220 });

/** THREE.MathUtils.lerp, literally. */
function lerp(a: number, b: number, t: number): number {
  return (1 - t) * a + t * b;
}

/**
 * Starts a strike on the gameplay clock and marks until when it shows as active. Aim, heading,
 * impact points, damage and radius are fixed here. An air strike needs the unit heading of its run.
 */
export function scheduleStrike(
  match: MatchState,
  faction: Faction,
  id: StrikeId,
  aim: StrikeAim,
  heading: Readonly<StrikeAim> | undefined,
  difficulty: Difficulty,
  nowMs: number
): ActiveStrike {
  const base = {
    id: match.strikes.nextId,
    faction,
    aimX: aim.x,
    aimZ: aim.z,
    damagePerImpact: getRewardDefinitionForDifficulty(id, difficulty).damage ?? FALLBACK_DAMAGE[id],
    radius: getStrikePattern(id, difficulty).radius,
    startedAtMs: nowMs,
    elapsedSeconds: 0
  };
  let strike: ActiveStrike;
  let durationSeconds: number;
  if (id === 'artillery_strike') {
    strike = {
      ...base,
      kind: 'artillery_strike',
      shells: ARTILLERY_IMPACT_OFFSETS.map((offset, index) => ({
        x: aim.x + offset.x,
        z: aim.z + offset.z,
        launchAtSeconds: ARTILLERY_LAUNCH_DELAY_SECONDS + index * ARTILLERY_SALVO_INTERVAL_SECONDS,
        originX: 0,
        originY: 0,
        originZ: 0,
        apex: 0,
        launched: false,
        landed: false
      }))
    };
    durationSeconds = artilleryStrikeDurationSeconds(ARTILLERY_IMPACT_OFFSETS.length);
  } else {
    // Nothing has been written to the match yet, so a missing heading leaves it untouched.
    if (heading === undefined) throw new Error('An air strike needs a heading');
    strike = {
      ...base,
      kind: 'air_strike',
      heading: Object.freeze({ x: heading.x, z: heading.z }),
      startX: aim.x - heading.x * AIR_STRIKE_RUN_HALF_LENGTH,
      startZ: aim.z - heading.z * AIR_STRIKE_RUN_HALF_LENGTH,
      endX: aim.x + heading.x * AIR_STRIKE_RUN_HALF_LENGTH,
      endZ: aim.z + heading.z * AIR_STRIKE_RUN_HALF_LENGTH,
      bombs: AIR_STRIKE_BOMB_OFFSETS.map((offset) => ({
        x: aim.x + offset.x,
        z: aim.z + offset.z,
        released: false,
        releaseX: 0,
        releaseZ: 0,
        releaseProgress: 0,
        fallElapsedSeconds: 0,
        landed: false
      }))
    };
    durationSeconds = AIR_STRIKE_FLIGHT_SECONDS;
  }
  match.strikes.nextId++;
  match.strikes.active.push(strike);
  match.rewards[faction].strikeActiveUntilMs[id] = nowMs + durationSeconds * 1000;
  return strike;
}

interface DueImpact {
  readonly strike: ActiveStrike;
  readonly index: number;
  /** When, inside the frame, the impact's counter crossed its threshold. */
  readonly nominalMs: number;
}

function compareDue(a: DueImpact, b: DueImpact): number {
  return a.nominalMs - b.nominalMs || a.strike.id - b.strike.id || a.index - b.index;
}

function isFinished(strike: ActiveStrike): boolean {
  if (strike.kind === 'artillery_strike') {
    for (const shell of strike.shells) if (!shell.landed) return false;
    return true;
  }
  if (Math.min(1, strike.elapsedSeconds / AIR_STRIKE_FLIGHT_SECONDS) < 1) return false;
  for (const bomb of strike.bombs) if (!bomb.landed) return false;
  return true;
}

/** The part of one frame during which `shield` stood, on the gameplay clock. */
interface ShieldFrameWindow {
  readonly shield: ActiveShield;
  readonly startMs: number;
  readonly endMs: number;
}

/**
 * The opposing shield during this frame, if it was up at any moment of it. A strike always attacks
 * from outside, so what it meets is the shield of the faction it attacks.
 */
function shieldWindow(
  world: World,
  match: MatchState,
  bases: Readonly<Record<Faction, Entity>>,
  strike: ActiveStrike,
  frameStartMs: number,
  nowMs: number
): ShieldFrameWindow | undefined {
  const shield = lastShieldOf(world, match, bases, opponentOf(strike.faction));
  if (!shield) return undefined;
  const startMs = Math.max(frameStartMs, shield.fromMs);
  const endMs = Math.min(nowMs, shield.untilMs);
  return startMs < endMs ? { shield, startMs, endMs } : undefined;
}

/** Progress of a flight at `ms`, interpolated linearly between its progress at the frame's two ends. */
function progressAt(ms: number, frameStartMs: number, deltaMs: number, before: number, after: number): number {
  if (deltaMs <= 0) return after;
  return before + ((ms - frameStartMs) / deltaMs) * (after - before);
}

interface Interception {
  /** Where the shot was removed. */
  readonly at: DomePoint;
  /** Where its path meets the dome surface: the ripple goes here. */
  readonly surface: DomePoint;
  /** Progress of the flight when it was stopped. */
  readonly progress: number;
}

function interceptAlongArc(
  shieldUp: ShieldFrameWindow,
  at: (progress: number) => DomePoint,
  frameStartMs: number,
  deltaMs: number,
  before: number,
  after: number
): Interception | undefined {
  const from = progressAt(shieldUp.startMs, frameStartMs, deltaMs, before, after);
  const to = progressAt(shieldUp.endMs, frameStartMs, deltaMs, before, after);
  const entry = firstDomeEntryAlong(shieldUp.shield.zone, at, from, to);
  if (!entry) return undefined;
  // A path that was already inside when the shield rose met the dome earlier: that crossing is the ripple.
  let surface = entry.point;
  if (entry.t <= from) {
    const earlier = firstDomeEntryAlong(shieldUp.shield.zone, at, 0, from);
    surface = earlier && earlier.t > 0 ? earlier.point : nearestDomeSurfacePoint(shieldUp.shield.zone, entry.point);
  }
  return { at: entry.point, surface, progress: entry.t };
}

function interceptAlongLine(
  shieldUp: ShieldFrameWindow,
  at: (progress: number) => DomePoint,
  frameStartMs: number,
  deltaMs: number,
  before: number,
  after: number
): Interception | undefined {
  const from = progressAt(shieldUp.startMs, frameStartMs, deltaMs, before, after);
  const to = progressAt(shieldUp.endMs, frameStartMs, deltaMs, before, after);
  const start = at(from);
  const entry = segmentDomeEntry(shieldUp.shield.zone, start, at(to));
  if (!entry) return undefined;
  const progress = from + entry.t * (to - from);
  let surface = entry.point;
  if (entry.t <= 0) {
    // Inside already when the shield rose (or released inside it): the ripple is where its path met the dome, if it did.
    const earlier = segmentDomeEntry(shieldUp.shield.zone, at(0), start);
    surface = earlier && earlier.t > 0 ? earlier.point : nearestDomeSurfacePoint(shieldUp.shield.zone, start);
  }
  return { at: entry.point, surface, progress };
}

/** How far along the aircraft's run it passes over a bomb's impact point: where that bomb leaves it. */
function bombAlongTrack(strike: ActiveStrike & { kind: 'air_strike' }, bomb: BombState): number {
  const runX = strike.endX - strike.startX;
  const runZ = strike.endZ - strike.startZ;
  const length = runX * runX + runZ * runZ;
  if (length === 0) return 0;
  return ((bomb.x - strike.startX) * runX + (bomb.z - strike.startZ) * runZ) / length;
}

function applyImpact(
  world: World,
  match: MatchState,
  bases: Readonly<Record<Faction, Entity>>,
  strike: ActiveStrike,
  x: number,
  z: number,
  atMs: number,
  hits: StrikeHit[] | undefined
): ActiveShield | undefined {
  let shielded: ActiveShield | undefined;
  for (const entity of world.query(COMPONENTS.targetable, COMPONENTS.faction, COMPONENTS.transform, COMPONENTS.health)) {
    if (!isStrikeTarget(world, entity, strike.faction)) continue;
    const position = world.getComponent(entity, COMPONENTS.transform);
    if (!position) continue;
    if (Math.hypot(position.x - x, position.z - z) > strike.radius) continue;
    const protection = protectingShield(world, match, bases, entity, undefined, atMs);
    if (protection) shielded = protection;
    if (hits === undefined) {
      applyRewardDamage(world, match, bases, entity, strike.damagePerImpact, atMs);
      continue;
    }
    const before = world.getComponent(entity, COMPONENTS.health)?.current ?? 0;
    const after = applyRewardDamage(world, match, bases, entity, strike.damagePerImpact, atMs).current;
    hits.push({ entity, healthLoss: before - after });
  }
  return shielded;
}

/**
 * Advances every strike in flight by one frame of `deltaSeconds`, which ends at `nowMs`, the way
 * GameApplication's animation did: each impact lands on the same frame as before, exactly once.
 * The impacts that fall due in the frame are applied in nominal-time order (then strike id, then
 * index) against the targets of that moment. `events` is emptied and then filled for the
 * presentation, after the damage.
 *
 * While the opposing shield is up, a shell or bomb whose real 3D path touches the dome is removed
 * there and never lands; an aircraft that enters the dome with bombs aboard disarms them. Nothing
 * a strike does can hurt an entity the shield covers, whether or not its path met the dome.
 *
 * `onImpactApplied` is only for tests: when given, it is called after each impact's damage with
 * the health each target lost. When omitted, no per-impact hit list is built and the health
 * before each hit is not read; execution and damage are the same either way.
 */
export function advanceStrikes(
  world: World,
  match: MatchState,
  bases: Readonly<Record<Faction, Entity>>,
  deltaSeconds: number,
  nowMs: number,
  events: StrikeEvent[],
  onImpactApplied?: (strikeId: number, index: number, hits: readonly StrikeHit[]) => void
): void {
  events.length = 0;
  if (match.outcome !== null) return;
  const active = match.strikes.active;
  if (active.length === 0) return;
  const deltaMs = deltaSeconds * 1000;
  const frameStartMs = nowMs - deltaMs;
  let due: DueImpact[] | undefined;

  for (const strike of active) {
    const before = strike.elapsedSeconds;
    strike.elapsedSeconds += deltaSeconds;
    const shieldUp = shieldWindow(world, match, bases, strike, frameStartMs, nowMs);
    if (strike.kind === 'artillery_strike') {
      for (let index = 0; index < strike.shells.length; index++) {
        const shell = strike.shells[index];
        const flight = strike.elapsedSeconds - shell.launchAtSeconds;
        if (flight < 0 || shell.landed) continue;
        if (!shell.launched) {
          // The arc is fixed the moment the shell leaves: from the attacker's Nexus to the impact point.
          const nexus = world.getComponent(bases[strike.faction], COMPONENTS.transform);
          const origin = muzzleOrigin(nexus ?? { x: shell.x, z: shell.z }, index, strike.shells.length);
          shell.originX = origin.x;
          shell.originY = origin.y;
          shell.originZ = origin.z;
          shell.apex = apexHeightFor(origin, { x: shell.x, y: 0, z: shell.z });
          shell.launched = true;
          events.push({ type: 'shell-launched', strikeId: strike.id, faction: strike.faction, index });
        }
        const progress = Math.min(1, flight / ARTILLERY_SHELL_FLIGHT_SECONDS);
        if (shieldUp) {
          const origin = { x: shell.originX, y: shell.originY, z: shell.originZ };
          const impact = { x: shell.x, y: 0, z: shell.z };
          const previous = Math.min(1, Math.max(0, (before - shell.launchAtSeconds) / ARTILLERY_SHELL_FLIGHT_SECONDS));
          const stopped = interceptAlongArc(
            shieldUp,
            (p) => ballisticPoint(origin, impact, shell.apex, p, { x: 0, y: 0, z: 0 }),
            frameStartMs,
            deltaMs,
            previous,
            progress
          );
          if (stopped) {
            shell.landed = true;
            shell.intercepted = stopped.at;
            events.push({
              type: 'intercepted',
              strikeId: strike.id,
              faction: shieldUp.shield.faction,
              kind: 'shell',
              index,
              point: stopped.surface,
              projectilePoint: stopped.at
            });
            continue;
          }
        }
        if (progress < 1) continue;
        shell.landed = true;
        (due ??= []).push({
          strike,
          index,
          nominalMs: frameStartMs + (shell.launchAtSeconds + ARTILLERY_SHELL_FLIGHT_SECONDS - before) * 1000
        });
      }
      continue;
    }
    const progressBefore = Math.min(1, before / AIR_STRIKE_FLIGHT_SECONDS);
    const progress = Math.min(1, strike.elapsedSeconds / AIR_STRIKE_FLIGHT_SECONDS);
    const x = lerp(strike.startX, strike.endX, progress);
    const z = lerp(strike.startZ, strike.endZ, progress);
    if (shieldUp) {
      // The aircraft flies on; if it carries bombs into the dome, the bombs it has not dropped are disarmed.
      const entry = interceptAlongArc(
        shieldUp,
        (p) => ({ x: lerp(strike.startX, strike.endX, p), y: aircraftHeight(p), z: lerp(strike.startZ, strike.endZ, p) }),
        frameStartMs,
        deltaMs,
        progressBefore,
        progress
      );
      if (entry) {
        const disarmed: number[] = [];
        for (let index = 0; index < strike.bombs.length; index++) {
          const bomb = strike.bombs[index];
          if (bomb.released || bomb.landed || bomb.disarmed) continue;
          if (bombAlongTrack(strike, bomb) < entry.progress) continue;
          bomb.disarmed = true;
          bomb.landed = true;
          disarmed.push(index);
        }
        if (disarmed.length > 0) {
          events.push({
            type: 'payload-disarmed',
            strikeId: strike.id,
            faction: shieldUp.shield.faction,
            point: entry.surface,
            bombs: disarmed
          });
        }
      }
    }
    for (let index = 0; index < strike.bombs.length; index++) {
      const bomb = strike.bombs[index];
      // Each bomb drops as the aircraft passes over its impact point.
      if (!bomb.released && !bomb.disarmed
        && (x - bomb.x) * (strike.endX - strike.startX) + (z - bomb.z) * (strike.endZ - strike.startZ) >= 0) {
        bomb.released = true;
        bomb.releaseX = x;
        bomb.releaseZ = z;
        bomb.releaseProgress = progress;
        events.push({ type: 'bomb-released', strikeId: strike.id, faction: strike.faction, index });
      }
      if (!bomb.released || bomb.landed) continue;
      const fallBefore = bomb.fallElapsedSeconds;
      bomb.fallElapsedSeconds += deltaSeconds;
      const fallProgress = Math.min(1, bomb.fallElapsedSeconds / AIR_STRIKE_BOMB_FALL_SECONDS);
      if (shieldUp) {
        const releaseHeight = bombReleaseHeight(bomb.releaseProgress);
        const stopped = interceptAlongLine(
          shieldUp,
          (p) => bombPoint(bomb.releaseX, bomb.releaseZ, releaseHeight, bomb.x, bomb.z, p, { x: 0, y: 0, z: 0 }),
          frameStartMs,
          deltaMs,
          Math.min(1, fallBefore / AIR_STRIKE_BOMB_FALL_SECONDS),
          fallProgress
        );
        if (stopped) {
          bomb.landed = true;
          bomb.intercepted = stopped.at;
          events.push({
            type: 'intercepted',
            strikeId: strike.id,
            faction: shieldUp.shield.faction,
            kind: 'bomb',
            index,
            point: stopped.surface,
            projectilePoint: stopped.at
          });
          continue;
        }
      }
      if (fallProgress < 1) continue;
      bomb.landed = true;
      (due ??= []).push({
        strike,
        index,
        nominalMs: frameStartMs + (AIR_STRIKE_BOMB_FALL_SECONDS - fallBefore) * 1000
      });
    }
  }

  if (due !== undefined) {
    due.sort(compareDue);
    for (const { strike, index, nominalMs } of due) {
      const point = strike.kind === 'artillery_strike' ? strike.shells[index] : strike.bombs[index];
      let shielded: ActiveShield | undefined;
      if (onImpactApplied) {
        const hits: StrikeHit[] = [];
        shielded = applyImpact(world, match, bases, strike, point.x, point.z, nominalMs, hits);
        onImpactApplied(strike.id, index, hits);
      } else {
        shielded = applyImpact(world, match, bases, strike, point.x, point.z, nominalMs, undefined);
      }
      events.push({ type: 'impact', strikeId: strike.id, faction: strike.faction, kind: strike.kind, index, x: point.x, z: point.z });
      if (shielded) {
        events.push({
          type: 'absorbed',
          strikeId: strike.id,
          faction: shielded.faction,
          point: nearestDomeSurfacePoint(shielded.zone, { x: point.x, y: 0, z: point.z })
        });
      }
    }
  }

  // An air strike also ends on a frame without impacts: when the aircraft finishes its run.
  let kept = 0;
  for (const strike of active) {
    if (isFinished(strike)) events.push({ type: 'strike-finished', strikeId: strike.id });
    else active[kept++] = strike;
  }
  active.length = kept;
}

/** Drops every strike in flight; nothing pending lands afterwards. */
export function clearStrikes(match: MatchState): void {
  match.strikes.active.length = 0;
}
