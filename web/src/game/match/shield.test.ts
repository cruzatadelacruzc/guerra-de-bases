import assert from 'node:assert/strict';
import test from 'node:test';
import { COMPONENTS } from '../ecs/components.ts';
import type { Entity, Faction } from '../ecs/components.ts';
import { createSoldier, SOLDIER_PRODUCTION } from '../ecs/initialBattle.ts';
import { runMovementSystem } from '../ecs/systems.ts';
import { SHIELD_BOUNDARY_EPSILON } from '../shieldGeometry.ts';
import { MatchHarness } from './matchHarness.ts';
import {
  activeShieldZones,
  applyRewardDamage,
  createShieldPolicy,
  isProtectedFromStrike,
  registerInfiltrators,
  shieldStateKey
} from './shield.ts';

const RADIUS = 12;
const NEXUS_Z = 60;

/** A harness whose player shield rises now and lasts five seconds, as the reward command would set it. */
function shieldedHarness(faction: Faction = 'player'): MatchHarness {
  const harness = new MatchHarness();
  raiseShield(harness, faction);
  return harness;
}

function raiseShield(harness: MatchHarness, faction: Faction = 'player'): void {
  harness.match.rewards[faction].shieldUntilMs = harness.nowMs + 5000;
  registerInfiltrators(harness.simulation.world, harness.match, harness.bases, faction);
}

function rifleman(harness: MatchHarness, faction: Faction, x: number, z: number, range = SOLDIER_PRODUCTION.rifleman.range): Entity {
  const definition = SOLDIER_PRODUCTION.rifleman;
  return createSoldier(harness.simulation.world, faction, { x, y: 0, z }, definition.speed, range, definition.health, 'rifleman');
}

function healthOf(harness: MatchHarness, entity: Entity): number {
  return harness.simulation.world.getComponent(entity, COMPONENTS.health)?.current ?? 0;
}

function distanceToCentre(harness: MatchHarness, entity: Entity): number {
  const at = harness.simulation.world.getComponent(entity, COMPONENTS.transform);
  if (!at) throw new Error('no transform');
  return Math.hypot(at.x, at.z - NEXUS_Z);
}

function protectedFromStrike(harness: MatchHarness, entity: Entity): boolean {
  return isProtectedFromStrike(harness.simulation.world, harness.match, harness.bases, entity, harness.nowMs);
}

test('the shield covers the Nexus, structures by footprint and soldiers by centre, only while it is up', () => {
  const harness = new MatchHarness();
  const inside = harness.addStructure('player', 'turret', { x: 0, y: 0, z: 55 });
  const generator = harness.addStructure('player', 'generator', { x: 0, y: 0, z: 49 });
  const overlapping = harness.addStructure('player', 'barracks', { x: 13.5, y: 0, z: 60 });
  const tangent = harness.addStructure('player', 'barracks', { x: -13.8, y: 0, z: 60 });
  const outside = harness.addStructure('player', 'generator', { x: 0, y: 0, z: 30 });
  const soldierIn = rifleman(harness, 'player', 5, 60);
  const soldierEdge = rifleman(harness, 'player', 12, 60);
  const soldierOut = rifleman(harness, 'player', 12.5, 60);
  const enemyInside = rifleman(harness, 'enemy', 0, 58);
  assert.equal(protectedFromStrike(harness, harness.simulation.playerBase), false, 'nothing is covered without a shield');

  raiseShield(harness);
  for (const covered of [harness.simulation.playerBase, inside, generator, overlapping, tangent, soldierIn, soldierEdge]) {
    assert.equal(protectedFromStrike(harness, covered), true, `entity ${covered} should be covered`);
  }
  for (const exposed of [outside, soldierOut, enemyInside, harness.simulation.enemyBase]) {
    assert.equal(protectedFromStrike(harness, exposed), false, `entity ${exposed} should not be covered`);
  }

  harness.nowMs = 4999;
  assert.equal(protectedFromStrike(harness, harness.simulation.playerBase), true);
  harness.nowMs = 5000;
  assert.equal(protectedFromStrike(harness, harness.simulation.playerBase), false, 'normal rules resume when it expires');
});

test('the shield of one faction protects only that faction', () => {
  const harness = shieldedHarness('enemy');
  const ownTurret = harness.addStructure('enemy', 'turret', { x: 0, y: 0, z: -55 });
  const foreignTurret = harness.addStructure('player', 'turret', { x: 0, y: 0, z: 55 });
  assert.equal(protectedFromStrike(harness, ownTurret), true);
  assert.equal(protectedFromStrike(harness, foreignTurret), false);
  assert.equal(harness.match.rewards.player.shieldUntilMs, 0);
});

test('a strike hurts what is outside the dome and nothing the dome covers, through the one damage rule', () => {
  const harness = shieldedHarness();
  const world = harness.simulation.world;
  const covered = harness.addStructure('player', 'turret', { x: 0, y: 0, z: 55 });
  const exposed = harness.addStructure('player', 'turret', { x: 0, y: 0, z: 30 });
  const before = healthOf(harness, covered);
  applyRewardDamage(world, harness.match, harness.bases, covered, 120, harness.nowMs);
  applyRewardDamage(world, harness.match, harness.bases, exposed, 120, harness.nowMs);
  assert.equal(healthOf(harness, covered), before, 'covered');
  assert.equal(healthOf(harness, exposed), before - 120, 'exposed');
  applyRewardDamage(world, harness.match, harness.bases, covered, 120, 5000);
  assert.equal(healthOf(harness, covered), before - 120, 'damage resumes once the shield is down');
});

test('hostile shots from outside are stopped on the dome, in view, and never reach what it covers', () => {
  const harness = shieldedHarness();
  const turret = harness.addStructure('player', 'generator', { x: 0, y: 0, z: 55 });
  rifleman(harness, 'enemy', 0, 30);
  const before = healthOf(harness, turret);
  let intercepted = 0;
  let impacts = 0;
  for (let frame = 0; frame < 120; frame++) {
    harness.advance(1 / 30);
    for (const stop of harness.simulation.drainShieldInterceptions()) {
      intercepted++;
      assert.equal(stop.faction, 'player');
      const surface = Math.hypot(stop.point.x, stop.point.y, stop.point.z - NEXUS_Z);
      assert.ok(Math.abs(surface - RADIUS) < 1e-6, `the stop is on the dome surface (${surface})`);
      assert.deepEqual(stop.projectilePoint, stop.point, 'a shot that crosses is removed where it touches');
    }
    impacts += harness.simulation.drainProjectileImpacts().filter((impact) => impact.target === turret).length;
  }
  assert.ok(intercepted > 5, 'the dome stopped the shots');
  assert.equal(impacts, 0, 'no impact, so no explosion on the turret');
  assert.equal(healthOf(harness, turret), before);
});

test('shots cross the dome freely when they are friendly or come from inside', () => {
  const harness = shieldedHarness();
  // A friendly turret inside shoots an enemy outside: the shot leaves the dome.
  harness.addStructure('player', 'turret', { x: 0, y: 0, z: 52 });
  const enemyOutside = rifleman(harness, 'enemy', 0, 36, 0);
  for (let frame = 0; frame < 150; frame++) harness.advance(1 / 30);
  assert.ok(healthOf(harness, enemyOutside) < SOLDIER_PRODUCTION.rifleman.health, 'the friendly shot got out and hit');
  assert.equal(harness.simulation.drainShieldInterceptions().length, 0, 'nothing of ours was stopped');
});

test('an infiltrator keeps fighting: its shots from inside hit what the dome covers', () => {
  const harness = new MatchHarness();
  const turret = harness.addStructure('player', 'generator', { x: 0, y: 0, z: 50 });
  const full = healthOf(harness, turret);
  rifleman(harness, 'enemy', 0, 52.5, 14);
  raiseShield(harness);
  assert.equal(harness.match.shieldInfiltrators.player.size, 1);
  let hits = 0;
  for (let frame = 0; frame < 60; frame++) {
    harness.advance(1 / 30);
    hits += harness.simulation.drainProjectileImpacts().filter((impact) => impact.target === turret && !impact.absorbed).length;
  }
  assert.ok(hits > 0, 'the infiltrator hurts the turret');
  assert.ok(healthOf(harness, turret) < full);
  assert.equal(harness.simulation.drainShieldInterceptions().length, 0);
});

test('a shot already in flight when the shield rises is stopped where it is, with the ripple on its launch path', () => {
  const harness = new MatchHarness();
  const turret = harness.addStructure('player', 'generator', { x: 0, y: 0, z: 55 });
  const full = healthOf(harness, turret);
  rifleman(harness, 'enemy', 0, 36, 14);
  let shotSeen = false;
  for (let frame = 0; frame < 60 && !shotSeen; frame++) {
    harness.advance(1 / 60);
    shotSeen = harness.simulation.world.query(COMPONENTS.projectile).length > 0;
  }
  assert.ok(shotSeen, 'a shot is in the air');
  // Let it get inside the dome area, then raise the shield around it.
  let inside = false;
  for (let frame = 0; frame < 120 && !inside; frame++) {
    harness.advance(1 / 240);
    const shots = harness.simulation.world.query(COMPONENTS.projectile);
    inside = shots.some((shot) => {
      const at = harness.simulation.world.getComponent(shot, COMPONENTS.transform);
      return at !== undefined && Math.hypot(at.x, at.y, at.z - NEXUS_Z) < RADIUS;
    });
  }
  assert.ok(inside, 'a shot is already inside the dome volume');
  raiseShield(harness);
  harness.advance(1 / 30);
  const stops = harness.simulation.drainShieldInterceptions();
  assert.ok(stops.length >= 1, 'the shot in flight was stopped');
  const stop = stops[0];
  assert.ok(Math.abs(Math.hypot(stop.point.x, stop.point.y, stop.point.z - NEXUS_Z) - RADIUS) < 1e-6, 'ripple on the surface');
  assert.ok(Math.hypot(stop.projectilePoint.x, stop.projectilePoint.y, stop.projectilePoint.z - NEXUS_Z) < RADIUS, 'removed inside');
  assert.equal(healthOf(harness, turret), full);
});

test('a shot that stops short of a covered target without ever touching the dome is absorbed, not an impact on the turret', () => {
  const harness = shieldedHarness();
  // The turret centre is inside the dome; a shot stops 1.2 short of it, which is outside the dome.
  const turret = harness.addStructure('player', 'generator', { x: 0, y: 0, z: 48.6 });
  const full = healthOf(harness, turret);
  assert.equal(protectedFromStrike(harness, turret), true);
  rifleman(harness, 'enemy', 0, 20);
  let absorbedImpacts = 0;
  let interceptions = 0;
  for (let frame = 0; frame < 150; frame++) {
    harness.advance(1 / 30);
    interceptions += harness.simulation.drainShieldInterceptions().length;
    for (const impact of harness.simulation.drainProjectileImpacts()) {
      if (impact.target !== turret) continue;
      assert.ok(impact.absorbed, 'the hit was taken by the shield');
      assert.ok(Math.abs(Math.hypot(impact.absorbed.point.x, impact.absorbed.point.y, impact.absorbed.point.z - NEXUS_Z) - RADIUS) < 1e-6);
      absorbedImpacts++;
    }
  }
  assert.ok(absorbedImpacts + interceptions > 0, 'the shield acted');
  assert.equal(healthOf(harness, turret), full, 'the target took nothing');
});

test('a hostile shot crossing the dome toward a target outside is stopped too', () => {
  const harness = shieldedHarness();
  const behind = harness.addStructure('player', 'generator', { x: 0, y: 0, z: 74 });
  const full = healthOf(harness, behind);
  rifleman(harness, 'enemy', 0, 62 - 28, 40);
  let intercepted = 0;
  for (let frame = 0; frame < 120; frame++) {
    harness.advance(1 / 30);
    intercepted += harness.simulation.drainShieldInterceptions().length;
  }
  assert.ok(intercepted > 0, 'the shot toward the generator behind the dome never gets through it');
  assert.equal(healthOf(harness, behind), full, 'the generator behind the dome took no shot');
  assert.equal(protectedFromStrike(harness, behind), false, 'the generator itself is not covered, only shielded from the line of fire');
});

test('an enemy walking at the dome is held outside it, and parked there, not circling', () => {
  const harness = shieldedHarness();
  const walker = rifleman(harness, 'enemy', 0, 20, 0);
  const radii: number[] = [];
  for (let frame = 0; frame < 140; frame++) {
    // 140 frames of 1/30 s: the whole time the shield stands.
    harness.advance(1 / 30);
    radii.push(distanceToCentre(harness, walker));
  }
  assert.ok(Math.min(...radii) > RADIUS, `never inside (min ${Math.min(...radii)})`);
  assert.ok(Math.abs(radii[radii.length - 1] - (RADIUS + SHIELD_BOUNDARY_EPSILON)) < 1e-6, 'parked on the boundary, a hair outside');
  const tail = radii.slice(-30);
  assert.ok(Math.max(...tail) - Math.min(...tail) < 1e-6, 'and not moving');
  const at = harness.simulation.world.getComponent(walker, COMPONENTS.transform);
  assert.ok(at && Math.abs(at.x) < 1e-3, 'it stays on its line, not sliding around the dome');
});

test('an enemy cannot cross the dome with one huge step, and an ally walks in and out freely', () => {
  const harness = shieldedHarness();
  const policy = createShieldPolicy(harness.simulation.world, harness.match, harness.bases);
  const enemy = rifleman(harness, 'enemy', 0, 0, 0);
  const ally = rifleman(harness, 'player', 0, 0, 0);
  const stopped = policy.constrainStep(enemy, { x: 0, z: 0 }, { x: 0, z: 120 }, 0, 1, 120, harness.nowMs);
  assert.ok(stopped && stopped.z < NEXUS_Z - RADIUS + 0.1, 'stopped on the near side');
  assert.equal(policy.constrainStep(ally, { x: 0, z: 0 }, { x: 0, z: 120 }, 0, 1, 120, harness.nowMs), undefined, 'allies are never held');
  assert.equal(policy.constrainStep(enemy, { x: 0, z: 0 }, { x: 0, z: 120 }, 0, 1, 120, 5000), undefined, 'nothing is held once it falls');
});

test('infiltrators move freely until they leave, and cannot come back during that activation', () => {
  const harness = new MatchHarness();
  const policy = createShieldPolicy(harness.simulation.world, harness.match, harness.bases);
  const infiltrator = rifleman(harness, 'enemy', 0, 55, 0);
  const latecomer = rifleman(harness, 'enemy', 0, 30, 0);
  raiseShield(harness);
  const infiltrators = harness.match.shieldInfiltrators.player;
  assert.deepEqual([...infiltrators], [infiltrator]);

  assert.equal(policy.constrainStep(infiltrator, { x: 0, z: 55 }, { x: 0, z: 56 }, 0, 1, 1, harness.nowMs), undefined);
  assert.ok(infiltrators.has(infiltrator), 'still inside, still free');
  assert.equal(policy.constrainStep(infiltrator, { x: 0, z: 70 }, { x: 0, z: 74 }, 0, 1, 4, harness.nowMs), undefined);
  assert.equal(infiltrators.has(infiltrator), false, 'it stepped out of the zone: no longer an infiltrator');
  const back = policy.constrainStep(infiltrator, { x: 0, z: 74 }, { x: 0, z: 62 }, 0, -1, 12, harness.nowMs);
  assert.ok(back && Math.hypot(back.x, back.z - NEXUS_Z) >= RADIUS + SHIELD_BOUNDARY_EPSILON - 1e-9, 'it cannot re-enter');
  assert.equal(infiltrators.has(latecomer), false);
});

test('infiltrator state is per activation: it forgets the dead and everything when the shield falls', () => {
  const harness = new MatchHarness();
  const policy = createShieldPolicy(harness.simulation.world, harness.match, harness.bases);
  const survivor = rifleman(harness, 'enemy', 2, 58);
  const doomed = rifleman(harness, 'enemy', -2, 58);
  raiseShield(harness);
  assert.equal(harness.match.shieldInfiltrators.player.size, 2);
  harness.setHealth(doomed, 0);
  policy.tick(harness.nowMs);
  assert.deepEqual([...harness.match.shieldInfiltrators.player], [survivor], 'a dead infiltrator is dropped');
  harness.simulation.world.removeEntity(survivor);
  policy.tick(harness.nowMs);
  assert.equal(harness.match.shieldInfiltrators.player.size, 0, 'so is a removed one');
  rifleman(harness, 'enemy', 0, 58);
  raiseShield(harness);
  assert.equal(harness.match.shieldInfiltrators.player.size, 1);
  policy.tick(harness.nowMs + 5001);
  assert.equal(harness.match.shieldInfiltrators.player.size, 0, 'nothing survives the shield');
});

test('a new match starts with no infiltrators, so reused entity ids carry no stale state', () => {
  const first = new MatchHarness();
  rifleman(first, 'enemy', 0, 58);
  raiseShield(first);
  assert.equal(first.match.shieldInfiltrators.player.size, 1);
  const second = new MatchHarness();
  assert.equal(second.match.shieldInfiltrators.player.size, 0);
  assert.equal(second.match.shieldInfiltrators.enemy.size, 0);
});

test('active zones list every standing shield, for construction to respect', () => {
  const harness = new MatchHarness();
  const world = harness.simulation.world;
  assert.deepEqual(activeShieldZones(world, harness.match, harness.bases, harness.nowMs), []);
  raiseShield(harness, 'player');
  raiseShield(harness, 'enemy');
  const zones = activeShieldZones(world, harness.match, harness.bases, harness.nowMs);
  assert.deepEqual(zones.map((zone) => [zone.cz, zone.radius]), [[60, 12], [-60, 12]]);
  assert.deepEqual(activeShieldZones(world, harness.match, harness.bases, 5000), []);
});

test('the shield rules are identical for either faction', () => {
  const harness = shieldedHarness('enemy');
  const turret = harness.addStructure('enemy', 'turret', { x: 0, y: 0, z: -55 });
  rifleman(harness, 'player', 0, -30);
  for (let frame = 0; frame < 120; frame++) harness.advance(1 / 30);
  assert.equal(healthOf(harness, turret), 380);
  assert.ok(harness.simulation.drainShieldInterceptions().every((stop) => stop.faction === 'enemy'));
});

test('the placement preview is rechecked when a shield rises or falls: the key changes exactly then', () => {
  const harness = new MatchHarness();
  const idle = shieldStateKey(harness.match, 0);
  assert.equal(shieldStateKey(harness.match, 1000), idle);
  harness.match.rewards.player.shieldUntilMs = 5000;
  const raised = shieldStateKey(harness.match, 1000);
  assert.notEqual(raised, idle, 'it changes when the shield rises');
  assert.equal(shieldStateKey(harness.match, 4999), raised, 'and holds while it stands');
  assert.equal(shieldStateKey(harness.match, 5000), idle, 'and changes again when it expires');
  harness.match.rewards.enemy.shieldUntilMs = 4000;
  assert.notEqual(shieldStateKey(harness.match, 1000), raised, 'either faction counts');
});

const OTHER: Readonly<Record<Faction, Faction>> = { player: 'enemy', enemy: 'player' };
const NEXUS_Z_OF: Readonly<Record<Faction, number>> = { player: NEXUS_Z, enemy: -NEXUS_Z };
const STEP_MS = 1000 / 30;

/** One walker seen from above the Nexus it circles: how near it came, how far round it went, whether it ever turned back. */
class PathTracer {
  minRadius = Number.POSITIVE_INFINITY;
  /** Total angle travelled round the Nexus, in radians, whichever way. */
  arc = 0;
  /** Times the walker reversed along its path: a step pointing against the one before. */
  reversals = 0;
  /** Times it changed the direction in which it goes round the Nexus. */
  turnsAround = 0;
  /** The last time the walker moved at all, in gameplay milliseconds. */
  lastMovedMs = 0;
  readonly #cx: number;
  readonly #cz: number;
  #x: number;
  #z: number;
  #angle: number;
  #heading = 0;
  #step: { x: number; z: number } | undefined;

  constructor(cz: number, x: number, z: number) {
    this.#cx = 0;
    this.#cz = cz;
    this.#x = x;
    this.#z = z;
    this.#angle = Math.atan2(x - this.#cx, z - cz);
    this.minRadius = Math.hypot(x - this.#cx, z - cz);
  }

  record(x: number, z: number, nowMs: number): void {
    const dx = x - this.#x;
    const dz = z - this.#z;
    if (Math.hypot(dx, dz) > 1e-9) {
      this.lastMovedMs = nowMs;
      if (this.#step && dx * this.#step.x + dz * this.#step.z < 0) this.reversals++;
      this.#step = { x: dx, z: dz };
    }
    const angle = Math.atan2(x - this.#cx, z - this.#cz);
    let turn = angle - this.#angle;
    while (turn > Math.PI) turn -= 2 * Math.PI;
    while (turn < -Math.PI) turn += 2 * Math.PI;
    this.arc += Math.abs(turn);
    const heading = Math.sign(turn);
    if (heading !== 0) {
      if (this.#heading !== 0 && heading !== this.#heading) this.turnsAround++;
      this.#heading = heading;
    }
    this.minRadius = Math.min(this.minRadius, Math.hypot(x - this.#cx, z - this.#cz));
    this.#angle = angle;
    this.#x = x;
    this.#z = z;
  }
}

function positionOf(harness: MatchHarness, entity: Entity): { x: number; z: number } {
  const at = harness.simulation.world.getComponent(entity, COMPONENTS.transform);
  if (!at) throw new Error('no transform');
  return { x: at.x, z: at.z };
}

const CHARGES: Readonly<Record<string, ReadonlyArray<{ distance: number; degrees: number }>>> = {
  // Distances are not multiples of the step a soldier takes in a second, so no one lands exactly on the edge by luck.
  'a spread line': Array.from({ length: 12 }, (_, k) => ({ distance: 28 + 1.31 * k, degrees: -80 + 14.5 * k })),
  'a column down one line': Array.from({ length: 6 }, (_, k) => ({ distance: 26 + 3.1 * k, degrees: 20 })),
  'a converging crowd': Array.from({ length: 8 }, (_, k) => ({ distance: 30 + 0.9 * k, degrees: -35 + 10 * k }))
};

for (const defender of ['player', 'enemy'] as const) {
  const side = defender === 'player' ? 1 : -1;
  for (const [formation, ranks] of Object.entries(CHARGES)) {
    test(`${defender} shield, ${formation} charging it for the whole five seconds: nobody gets in, jitters, circles or turns back`, () => {
      const harness = new MatchHarness();
      const cz = NEXUS_Z_OF[defender];
      const walkers = ranks.map(({ distance, degrees }) => {
        const angle = (degrees * Math.PI) / 180;
        const x = Math.sin(angle) * distance;
        const z = cz - side * Math.cos(angle) * distance;
        const entity = rifleman(harness, OTHER[defender], x, z, 0);
        return { entity, tracer: new PathTracer(cz, x, z), before: { x, z } };
      });
      raiseShield(harness, defender);
      let settledAt: Array<{ x: number; z: number }> = [];
      while (harness.nowMs < 4950) {
        harness.advance(1 / 60);
        if (harness.nowMs >= 4450 && settledAt.length === 0) settledAt = walkers.map(({ entity }) => positionOf(harness, entity));
        for (const { entity, tracer } of walkers) {
          const at = positionOf(harness, entity);
          tracer.record(at.x, at.z, harness.nowMs);
        }
      }
      assert.ok(harness.match.rewards[defender].shieldUntilMs > harness.nowMs, 'the shield still stands');
      walkers.forEach(({ entity, tracer }, index) => {
        const at = positionOf(harness, entity);
        const radius = Math.hypot(at.x, at.z - cz);
        assert.ok(tracer.minRadius > RADIUS, `walker ${index} never touched the protected disc (${tracer.minRadius})`);
        assert.ok(Math.abs(radius - (RADIUS + SHIELD_BOUNDARY_EPSILON)) < 1e-9, `walker ${index} is parked a hair outside (${radius})`);
        assert.equal(tracer.reversals, 0, `walker ${index} never turned back`);
        assert.ok(tracer.arc < 1e-6, `walker ${index} was held where it met the dome, not sliding round it (${tracer.arc})`);
        assert.ok(Math.hypot(at.x - settledAt[index].x, at.z - settledAt[index].z) < 1e-9, `walker ${index} stood still for the last half second`);
        assert.ok(tracer.lastMovedMs < 4450, `walker ${index} stopped moving once it met the dome`);
      });
      // Nobody was kept out by anything but the shield: the moment it falls they walk in.
      while (harness.nowMs < 7000) harness.advance(1 / 60);
      for (const { entity } of walkers) {
        assert.ok(distanceTo(harness, entity, cz) <= RADIUS, 'once the shield is down the charge goes in');
      }
      assert.equal(harness.match.shieldInfiltrators[defender].size, 0);
    });
  }
}

function distanceTo(harness: MatchHarness, entity: Entity, cz: number): number {
  const at = positionOf(harness, entity);
  return Math.hypot(at.x, at.z - cz);
}

/**
 * An enemy soldier walking to a point, one movement step at a time, as the simulation moves it: the same
 * movement system, the same colliders and the same shield policy. The simulation itself always sends a
 * soldier to its nearest target, and the Nexus at the dome's centre is always nearer than anything behind
 * it, so a target that forces a walk round the dome can only be set here, directly.
 * `start` and `target` are given for a player's Nexus at z = 60 and mirrored for an enemy one.
 */
function walkAround(
  defender: Faction,
  start: { x: number; z: number },
  target: { x: number; z: number },
  shieldMs: number,
  untilMs: number
): { tracer: PathTracer; arrivedMs: number | undefined; end: { x: number; z: number } } {
  const harness = new MatchHarness();
  const side = defender === 'player' ? 1 : -1;
  const world = harness.simulation.world;
  const walker = rifleman(harness, OTHER[defender], start.x, side * start.z, 0);
  const goal = { x: target.x, y: 0, z: side * target.z };
  harness.match.rewards[defender].shieldUntilMs = shieldMs;
  registerInfiltrators(world, harness.match, harness.bases, defender);
  const policy = createShieldPolicy(world, harness.match, harness.bases);
  const obstacles = world.query(COMPONENTS.collider, COMPONENTS.transform, COMPONENTS.health);
  const tracer = new PathTracer(NEXUS_Z_OF[defender], start.x, side * start.z);
  let arrivedMs: number | undefined;
  for (let nowMs = 0; nowMs < untilMs; nowMs += STEP_MS) {
    runMovementSystem(world, walker, goal, STEP_MS / 1000, obstacles, policy, nowMs);
    const at = positionOf(harness, walker);
    tracer.record(at.x, at.z, nowMs);
    if (arrivedMs === undefined && Math.hypot(at.x - goal.x, at.z - goal.z) < 1e-6) arrivedMs = nowMs;
  }
  return { tracer, arrivedMs, end: positionOf(harness, walker) };
}

for (const defender of ['player', 'enemy'] as const) {
  test(`${defender} shield: a soldier whose way is across the dome goes round it within the five seconds, hugging it, never inside`, () => {
    const start = { x: -14, z: 48 };
    const target = { x: 14, z: 54 };
    const shielded = walkAround(defender, start, target, 5000, 5000);
    const free = walkAround(defender, start, target, 0, 5000);
    assert.ok(free.tracer.minRadius < 10, `without a shield the straight line crosses the disc (${free.tracer.minRadius})`);
    assert.ok(shielded.arrivedMs !== undefined && free.arrivedMs !== undefined, 'both get there');
    assert.ok(shielded.arrivedMs < 5000, 'round the dome and there before it falls');
    assert.ok(shielded.arrivedMs > free.arrivedMs, 'the way round takes longer than the way across');
    const { tracer } = shielded;
    assert.ok(tracer.minRadius > RADIUS, `never inside (${tracer.minRadius})`);
    assert.ok(tracer.minRadius < RADIUS + 0.1, `and it did go along the edge (${tracer.minRadius})`);
    assert.equal(tracer.reversals, 0, 'no step against the one before');
    assert.equal(tracer.turnsAround, 0, 'one way round, never back and forth');
    assert.ok(tracer.arc > 1.9 && tracer.arc < Math.PI, `about the angle between start and target, not a lap (${tracer.arc})`);
  });

  test(`${defender} shield: a target behind the dome is reached by going round once; a target dead behind it parks the soldier at the edge`, () => {
    // The shield is held for a minute here on purpose, to see where each walker ends up: the five seconds are not enough to get round.
    for (const offset of [0.5, 3, 6]) {
      const { tracer, arrivedMs, end } = walkAround(defender, { x: 0, z: 35.7 }, { x: offset, z: 84 }, 60000, 60000);
      assert.ok(arrivedMs !== undefined, `with the target ${offset} off the line it gets there (ended at ${end.x}, ${end.z})`);
      assert.ok(tracer.minRadius > RADIUS, `offset ${offset}: never inside (${tracer.minRadius})`);
      assert.equal(tracer.reversals, 0, `offset ${offset}: no step turns back`);
      assert.equal(tracer.turnsAround, 0, `offset ${offset}: it never changes the way it goes round`);
      assert.ok(tracer.arc <= Math.PI, `offset ${offset}: at most half a turn round the dome, never a lap (${tracer.arc})`);
    }
    const parked = walkAround(defender, { x: 0, z: 35.7 }, { x: 0, z: 84 }, 60000, 60000);
    const side = defender === 'player' ? 1 : -1;
    assert.equal(parked.arrivedMs, undefined, 'dead behind the dome there is no way round: it waits');
    assert.ok(Math.abs(parked.end.x) < 1e-9, 'on its own line');
    assert.ok(Math.abs(parked.end.z - (NEXUS_Z_OF[defender] - side * (RADIUS + SHIELD_BOUNDARY_EPSILON))) < 1e-9, 'a hair outside the dome');
    assert.ok(parked.tracer.arc < 1e-6 && parked.tracer.reversals === 0, 'not circling, not jittering');
    assert.ok(parked.tracer.lastMovedMs < 5000, 'and still for the rest of the minute');
  });
}
