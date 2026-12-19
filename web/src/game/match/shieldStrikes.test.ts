import assert from 'node:assert/strict';
import test from 'node:test';
import { apexHeightFor, ballisticPoint, muzzleOrigin } from '../ballistics.ts';
import { COMPONENTS } from '../ecs/components.ts';
import type { Entity, Faction } from '../ecs/components.ts';
import { AIR_STRIKE_FLIGHT_SECONDS, ARTILLERY_SHELL_FLIGHT_SECONDS } from '../rewardSystem.ts';
import type { StrikeAim } from '../rewardSystem.ts';
import { firstDomeEntryAlong } from '../shieldGeometry.ts';
import { advanceStrikes, scheduleStrike } from './rewardExecution.ts';
import type { StrikeEvent } from './rewardExecution.ts';
import { registerInfiltrators } from './shield.ts';
import { addBuilding, createStrikeWorld } from './strikeScenarios.ts';
import type { StrikeWorld } from './strikeScenarios.ts';

const RADIUS = 12;
const FRAME = 1 / 30;

/** Both factions are mirror images: the defender's Nexus is at (0, ±60), the attacker's at the opposite end. */
function sideOf(attacker: Faction) {
  const defender: Faction = attacker === 'player' ? 'enemy' : 'player';
  const sign = defender === 'player' ? 1 : -1;
  return { attacker, defender, nexusZ: 60 * sign, sign };
}

const BOTH: readonly Faction[] = ['enemy', 'player'];

function health(w: StrikeWorld, entity: Entity): number {
  return w.world.getComponent(entity, COMPONENTS.health)?.current ?? 0;
}

/** The shield of `faction` stands from `fromMs` for five seconds, exactly as the reward command sets it. */
function raise(w: StrikeWorld, faction: Faction, fromMs: number): void {
  w.match.rewards[faction].shieldUntilMs = fromMs + 5000;
  registerInfiltrators(w.world, w.match, w.bases, faction);
}

/** Runs frames of 1/30 s from `startMs`, returning every strike event, with the gameplay clock the way the game keeps it. */
function run(w: StrikeWorld, seconds: number, startMs = 0): StrikeEvent[] {
  const all: StrikeEvent[] = [];
  const events: StrikeEvent[] = [];
  let nowMs = startMs;
  for (let frame = 0; frame < Math.round(seconds / FRAME); frame++) {
    nowMs += FRAME * 1000;
    advanceStrikes(w.world, w.match, w.bases, FRAME, nowMs, events);
    all.push(...events);
  }
  return all;
}

function onDome(point: { x: number; y: number; z: number }, centreZ: number): boolean {
  return Math.abs(Math.hypot(point.x, point.y, point.z - centreZ) - RADIUS) < 1e-6;
}

const kinds = (events: readonly StrikeEvent[], type: StrikeEvent['type']) => events.filter((event) => event.type === type);

for (const attacker of BOTH) {
  const { defender, nexusZ, sign } = sideOf(attacker);
  const label = `${attacker} strikes ${defender}'s shield`;

  test(`${label}: artillery is stopped at the 3D dome surface, in the air, and nothing covered is hurt`, () => {
    const w = createStrikeWorld();
    const covered = addBuilding(w, defender, 'generator', 0, nexusZ - 6 * sign);
    const turret = addBuilding(w, defender, 'turret', 4, nexusZ - 3 * sign);
    const before = [health(w, covered), health(w, turret)];
    raise(w, defender, 0);
    scheduleStrike(w.match, attacker, 'artillery_strike', { x: 0, z: nexusZ - 6 * sign }, undefined, w.difficulty, 0);
    const events = run(w, 6);

    const stops = kinds(events, 'intercepted') as Extract<StrikeEvent, { type: 'intercepted' }>[];
    assert.equal(stops.length, 3, 'every shell met the dome');
    for (const stop of stops) {
      assert.equal(stop.kind, 'shell');
      assert.equal(stop.faction, defender);
      assert.ok(onDome(stop.point, nexusZ), 'the ripple is on the dome surface');
      assert.ok(stop.point.y >= 0, 'never below the ground');
      assert.deepEqual(stop.projectilePoint, stop.point);
    }
    assert.ok(stops.some((stop) => stop.point.y > 1), 'at least one met the dome high in the air, where its arc really crossed');
    assert.equal(kinds(events, 'impact').length, 0, 'no landing, no explosion on the protected structures');
    assert.deepEqual([health(w, covered), health(w, turret)], before);
    const strike = w.match.strikes.active[0];
    assert.ok(strike === undefined || strike.kind === 'artillery_strike');
  });

  test(`${label}: a shell flying over the dome is not stopped by it, and one clipping it is`, () => {
    // Impact points are searched with the real arc: one that lands behind the dome with the arc far above it,
    // and one that lands outside the circle whose arc nonetheless crosses the dome.
    const zone = { cx: 0, cz: nexusZ, radius: RADIUS };
    const origin = muzzleOrigin({ x: 0, z: -nexusZ }, 1, 3);
    let over: { x: number; z: number } | undefined;
    let clip: { x: number; z: number } | undefined;
    for (let x = -30; x <= 30; x += 1) {
      for (let depth = 30; depth <= 80; depth += 1) {
        const impact = { x, y: 0, z: sign * depth };
        if (Math.hypot(x, impact.z - nexusZ) <= RADIUS + 0.5) continue;
        const apex = apexHeightFor(origin, impact);
        const entry = firstDomeEntryAlong(zone, (t) => ballisticPoint(origin, impact, apex, t, { x: 0, y: 0, z: 0 }));
        if (!entry && Math.abs(depth - 76) < 1 && x === 0) over = { x, z: impact.z };
        if (entry && !clip) clip = { x, z: impact.z };
      }
    }
    assert.ok(over, 'a shell that lands behind the dome and flies over it exists');
    assert.ok(clip, 'a shell that lands outside the circle but crosses the dome exists');

    const flyOver = createStrikeWorld();
    const exposed = addBuilding(flyOver, defender, 'generator', over.x, over.z);
    const exposedFull = health(flyOver, exposed);
    raise(flyOver, defender, 0);
    // Only the first shell of the salvo is checked: it lands exactly on the aim.
    scheduleStrike(flyOver.match, attacker, 'artillery_strike', over, undefined, flyOver.difficulty, 0);
    const overEvents = run(flyOver, 4);
    const firstShell = (overEvents.filter((event) => event.type === 'impact') as Extract<StrikeEvent, { type: 'impact' }>[])
      .find((event) => event.index === 0);
    assert.ok(firstShell, 'the shell that flies over lands');
    assert.ok(health(flyOver, exposed) < exposedFull, 'and hurts what is there');
    assert.equal(
      (overEvents.filter((event) => event.type === 'intercepted') as Extract<StrikeEvent, { type: 'intercepted' }>[])
        .filter((event) => event.index === 0).length,
      0,
      'the dome let it pass overhead'
    );

    const clipping = createStrikeWorld();
    const beside = addBuilding(clipping, defender, 'generator', clip.x, clip.z);
    const fullHealth = health(clipping, beside);
    raise(clipping, defender, 0);
    scheduleStrike(clipping.match, attacker, 'artillery_strike', clip, undefined, clipping.difficulty, 0);
    const clipEvents = run(clipping, 4);
    const stopped = (clipEvents.filter((event) => event.type === 'intercepted') as Extract<StrikeEvent, { type: 'intercepted' }>[])
      .find((event) => event.index === 0);
    assert.ok(stopped, 'the clipping shell is stopped at the dome');
    assert.ok(onDome(stopped.point, nexusZ));
    assert.ok(
      !(clipEvents.filter((event) => event.type === 'impact') as Extract<StrikeEvent, { type: 'impact' }>[]).some((event) => event.index === 0),
      'and never lands'
    );
    assert.ok(health(clipping, beside) >= fullHealth - 2 * 120, 'the first shell did not reach what it was aimed at');
  });

  test(`${label}: the air strike flies on, its payload is disarmed on entering the dome and nothing explodes on the base`, () => {
    const w = createStrikeWorld();
    const covered = [
      addBuilding(w, defender, 'generator', 0, nexusZ - 5 * sign),
      addBuilding(w, defender, 'barracks', 5, nexusZ - 2 * sign)
    ];
    const before = covered.map((entity) => health(w, entity));
    raise(w, defender, 0);
    const heading: StrikeAim = attacker === 'enemy' ? { x: -1, z: 0 } : { x: 1, z: 0 };
    scheduleStrike(w.match, attacker, 'air_strike', { x: 0, z: nexusZ - 4 * sign }, heading, w.difficulty, 0);
    const events = run(w, AIR_STRIKE_FLIGHT_SECONDS + 1);

    const disarmed = kinds(events, 'payload-disarmed') as Extract<StrikeEvent, { type: 'payload-disarmed' }>[];
    const stopped = kinds(events, 'intercepted') as Extract<StrikeEvent, { type: 'intercepted' }>[];
    assert.ok(disarmed.length + stopped.length > 0, 'the shield acted on the strike');
    for (const event of disarmed) {
      assert.equal(event.faction, defender);
      assert.ok(onDome(event.point, nexusZ), 'the ripple marks where the aircraft crossed the surface');
      assert.ok(event.point.y > 5, `the aircraft flies high (y=${event.point.y.toFixed(2)})`);
    }
    for (const event of stopped) assert.ok(onDome(event.point, nexusZ));
    assert.equal(kinds(events, 'impact').length, 0, 'no bomb exploded on the protected base');
    assert.deepEqual(covered.map((entity) => health(w, entity)), before);
    assert.equal(kinds(events, 'strike-finished').length, 1, 'the aircraft finished its run');
    assert.equal(w.match.strikes.active.length, 0);
  });

  test(`${label}: a bomb released inside the dome volume cannot bypass it`, () => {
    const w = createStrikeWorld();
    const covered = addBuilding(w, defender, 'generator', 0, nexusZ - 4 * sign);
    const full = health(w, covered);
    raise(w, defender, 0);
    const heading: StrikeAim = { x: 1, z: 0 };
    scheduleStrike(w.match, attacker, 'air_strike', { x: 0, z: nexusZ - 4 * sign }, heading, w.difficulty, 0);
    const strike = w.match.strikes.active[0];
    assert.equal(strike.kind, 'air_strike');
    if (strike.kind !== 'air_strike') return;
    // Put the aircraft over the dome with one bomb already dropped: released at the centre, height of the aircraft.
    const bomb = strike.bombs[0];
    bomb.released = true;
    bomb.releaseX = 0;
    bomb.releaseZ = nexusZ - 4 * sign;
    bomb.releaseProgress = 0.5;
    strike.elapsedSeconds = AIR_STRIKE_FLIGHT_SECONDS * 0.5;
    const events = run(w, 0.5, 2500);
    const stopped = (kinds(events, 'intercepted') as Extract<StrikeEvent, { type: 'intercepted' }>[]).filter((event) => event.kind === 'bomb');
    assert.equal(stopped.length >= 1, true, 'the bomb was stopped');
    assert.ok(onDome(stopped[0].point, nexusZ), 'with the ripple on the dome surface');
    assert.ok(bomb.intercepted, 'and it was removed where it was');
    assert.equal(health(w, covered), full);
  });

  test(`${label}: an explosion outside the dome spares what it covers and hurts what it does not`, () => {
    const w = createStrikeWorld();
    const lineZ = nexusZ - 22 * sign;
    const exposed = addBuilding(w, defender, 'generator', 0, lineZ - 2 * sign);
    const covered = addBuilding(w, defender, 'generator', 0, nexusZ - 10.5 * sign);
    const exposedBefore = health(w, exposed);
    const coveredBefore = health(w, covered);
    raise(w, defender, 0);
    scheduleStrike(w.match, attacker, 'artillery_strike', { x: 0, z: nexusZ - 20 * sign }, undefined, w.difficulty, 0);
    const events = run(w, 4);

    assert.ok(kinds(events, 'impact').length > 0, 'the shells landed outside the dome');
    assert.ok(health(w, exposed) < exposedBefore, 'what stands outside takes the blast');
    assert.equal(health(w, covered), coveredBefore, 'what the dome covers takes none of it');
    const absorbed = kinds(events, 'absorbed') as Extract<StrikeEvent, { type: 'absorbed' }>[];
    assert.ok(absorbed.length > 0, 'the dome shows it took the blast');
    assert.ok(absorbed.every((event) => event.faction === defender && onDome(event.point, nexusZ)));
  });

  test(`${label}: a shield that falls before the shell arrives lets it land, and one that rises around it stops it`, () => {
    const aim = { x: 0, z: nexusZ - 6 * sign };
    // Falls at 2 s, before the first shell (launched 0.7 s, in flight 2.2 s) reaches the dome.
    const early = createStrikeWorld();
    const target = addBuilding(early, defender, 'generator', aim.x, aim.z);
    const full = health(early, target);
    early.match.rewards[defender].shieldUntilMs = 2000;
    const earlyEvents = run(early, 4);
    assert.equal(earlyEvents.length, 0);
    scheduleStrike(early.match, attacker, 'artillery_strike', aim, undefined, early.difficulty, 0);
    const events = run(early, 4, 0);
    assert.equal(kinds(events, 'intercepted').length, 0, 'nothing was stopped by a shield that had fallen');
    assert.ok(health(early, target) < full, 'the strike landed and did its damage');

    // Rises at 2.4 s, while the first shell is in the air but still outside the dome: it is stopped at the surface.
    const rising = createStrikeWorld();
    const hit = addBuilding(rising, defender, 'generator', aim.x, aim.z);
    const hitFull = health(rising, hit);
    scheduleStrike(rising.match, attacker, 'artillery_strike', aim, undefined, rising.difficulty, 0);
    const out: StrikeEvent[] = [];
    let nowMs = 0;
    const frameEvents: StrikeEvent[] = [];
    for (let frame = 0; frame < 120; frame++) {
      nowMs += FRAME * 1000;
      if (nowMs >= 2400 && rising.match.rewards[defender].shieldUntilMs === 0) raise(rising, defender, nowMs);
      advanceStrikes(rising.world, rising.match, rising.bases, FRAME, nowMs, frameEvents);
      out.push(...frameEvents);
    }
    assert.ok(kinds(out, 'intercepted').length >= 1, 'a shield that rose in time stopped shells');
    assert.ok((kinds(out, 'intercepted') as Extract<StrikeEvent, { type: 'intercepted' }>[]).every((event) => onDome(event.point, nexusZ)));
    assert.ok(health(rising, hit) >= hitFull - 120 * 2, 'the first shells did not land on it');
  });

  test(`${label}: a shield that rises around a shell already inside the dome stops it, with the ripple where it crossed`, () => {
    const w = createStrikeWorld();
    const target = addBuilding(w, defender, 'generator', 0, nexusZ - 6 * sign);
    const full = health(w, target);
    scheduleStrike(w.match, attacker, 'artillery_strike', { x: 0, z: nexusZ - 6 * sign }, undefined, w.difficulty, 0);
    const out: StrikeEvent[] = [];
    const frameEvents: StrikeEvent[] = [];
    let nowMs = 0;
    let risen = false;
    for (let frame = 0; frame < 150 && !risen; frame++) {
      nowMs += FRAME * 1000;
      // The first shell lands at 0.7 + 2.2 = 2.9 s; its arc has been inside the dome for a few frames by 2.85 s.
      if (nowMs >= 2850) {
        raise(w, defender, nowMs);
        risen = true;
      }
      advanceStrikes(w.world, w.match, w.bases, FRAME, nowMs, frameEvents);
      out.push(...frameEvents);
    }
    for (let frame = 0; frame < 60; frame++) {
      nowMs += FRAME * 1000;
      advanceStrikes(w.world, w.match, w.bases, FRAME, nowMs, frameEvents);
      out.push(...frameEvents);
    }
    const stops = kinds(out, 'intercepted') as Extract<StrikeEvent, { type: 'intercepted' }>[];
    assert.ok(stops.length >= 1);
    const first = stops.find((event) => event.index === 0);
    assert.ok(first, 'the shell already inside was stopped');
    assert.ok(onDome(first.point, nexusZ), 'ripple on the surface, where its arc met the dome');
    assert.ok(
      Math.hypot(first.projectilePoint.x, first.projectilePoint.y, first.projectilePoint.z - nexusZ) < RADIUS,
      'the shell is removed inside the dome, where the shield rose around it'
    );
    assert.ok(health(w, target) >= full - 240);
  });
}

test('a strike can still attack unprotected external targets while another structure is covered', () => {
  const w = createStrikeWorld();
  const covered = addBuilding(w, 'player', 'generator', 0, 55);
  const exposed = addBuilding(w, 'player', 'generator', 25, 20);
  const full = health(w, covered);
  raise(w, 'player', 0);
  scheduleStrike(w.match, 'enemy', 'artillery_strike', { x: 25, z: 20 }, undefined, w.difficulty, 0);
  const events = run(w, 4);
  assert.equal(kinds(events, 'intercepted').length, 0);
  assert.ok(health(w, exposed) < full, 'the exposed generator took the strike');
  assert.equal(health(w, covered), full);
});

test('strike flights last as long as the rules say', () => {
  assert.equal(ARTILLERY_SHELL_FLIGHT_SECONDS, 2.2);
  assert.equal(AIR_STRIKE_FLIGHT_SECONDS, 5.2);
});
