import assert from 'node:assert/strict';
import test from 'node:test';
import { apexHeightFor, ballisticPoint, muzzleOrigin } from './ballistics.ts';
import {
  firstDomeEntryAlong,
  footprintTouchesZone,
  isInsideDome,
  isInsideZone,
  nearestDomeSurfacePoint,
  resolveBoundaryMove,
  SHIELD_BOUNDARY_EPSILON,
  segmentDomeEntry
} from './shieldGeometry.ts';
import type { DomePoint, ShieldZone } from './shieldGeometry.ts';

const zone: ShieldZone = { cx: 0, cz: 60, radius: 12 };

test('the protected disc is closed: a soldier exactly on the edge is inside', () => {
  assert.equal(isInsideZone(zone, 0, 60), true);
  assert.equal(isInsideZone(zone, 12, 60), true);
  assert.equal(isInsideZone(zone, 0, 48), true);
  assert.equal(isInsideZone(zone, 12.001, 60), false);
  assert.equal(isInsideZone(zone, 9, 69), false);
});

test('a footprint is covered when fully inside, overlapping or tangent, and not when outside', () => {
  const half = 1.8;
  assert.equal(footprintTouchesZone(zone, 0, 60, half), true, 'fully inside');
  assert.equal(footprintTouchesZone(zone, 12, 60, half), true, 'centre on the edge');
  assert.equal(footprintTouchesZone(zone, 13.5, 60, half), true, 'overlapping, centre outside');
  assert.equal(footprintTouchesZone(zone, 13.8, 60, half), true, 'tangent along the axis counts as touching');
  assert.equal(footprintTouchesZone(zone, 13.81, 60, half), false, 'a hair outside');
  assert.equal(footprintTouchesZone(zone, 20, 60, half), false, 'clearly outside');
  // Corner case: the nearest corner of the square is what touches, not its centre distance.
  const corner = 12 / Math.SQRT2 + half;
  assert.equal(footprintTouchesZone(zone, corner - 0.01, 60 + corner - 0.01, half), true);
  assert.equal(footprintTouchesZone(zone, corner + 0.05, 60 + corner + 0.05, half), false);
});

test('the dome is the hemisphere over the disc', () => {
  assert.equal(isInsideDome(zone, { x: 0, y: 5, z: 60 }), true);
  assert.equal(isInsideDome(zone, { x: 0, y: 11.9, z: 60 }), true);
  assert.equal(isInsideDome(zone, { x: 0, y: 12.1, z: 60 }), false, 'above the apex');
  assert.equal(isInsideDome(zone, { x: 11, y: 6, z: 60 }), false, 'outside the curve');
  assert.equal(isInsideDome(zone, { x: 0, y: -1, z: 60 }), false, 'below ground is never in the dome');
});

test('the closest dome surface point lies straight out from the centre at the radius', () => {
  const point = nearestDomeSurfacePoint(zone, { x: 3, y: 4, z: 60 });
  assert.ok(Math.abs(Math.hypot(point.x - zone.cx, point.y, point.z - zone.cz) - zone.radius) < 1e-9);
  assert.ok(Math.abs(point.x / point.y - 3 / 4) < 1e-9);
  assert.deepEqual(nearestDomeSurfacePoint(zone, { x: 0, y: 0, z: 60 }), { x: 0, y: 12, z: 60 });
  assert.ok(nearestDomeSurfacePoint(zone, { x: 5, y: -3, z: 60 }).y >= 0);
});

test('a straight segment enters the dome at its first surface contact, or never', () => {
  const entry = segmentDomeEntry(zone, { x: 0, y: 1, z: 30 }, { x: 0, y: 1, z: 60 });
  assert.ok(entry);
  assert.ok(Math.abs(entry.point.z - (60 - Math.sqrt(144 - 1))) < 1e-9);
  assert.ok(Math.abs(Math.hypot(entry.point.x, entry.point.y, entry.point.z - 60) - 12) < 1e-9);

  assert.equal(segmentDomeEntry(zone, { x: 0, y: 1, z: 30 }, { x: 0, y: 1, z: 40 }), undefined, 'stops short');
  assert.equal(segmentDomeEntry(zone, { x: 20, y: 1, z: 30 }, { x: 20, y: 1, z: 90 }), undefined, 'passes beside it');
  assert.equal(segmentDomeEntry(zone, { x: 0, y: 14, z: 30 }, { x: 0, y: 14, z: 90 }), undefined, 'passes over it');
  const inside = segmentDomeEntry(zone, { x: 1, y: 1, z: 60 }, { x: 0, y: 1, z: 30 });
  assert.equal(inside?.t, 0, 'a segment that starts inside enters at once');
});

test('a segment clipping the dome edge, even with a long step, is caught', () => {
  const entry = segmentDomeEntry(zone, { x: -50, y: 1, z: 71 }, { x: 50, y: 1, z: 71 });
  assert.ok(entry, 'a 100 u step across the cap must not tunnel');
  assert.ok(entry.point.x < 0 && entry.point.x > -12);
});

test('a shell arc crossing the dome is found in 3D at its real height, and one flying over is not', () => {
  const origin = muzzleOrigin({ x: 0, z: -60 }, 1, 3);
  const inside: DomePoint = { x: 0, y: 0, z: 56 };
  const apex = apexHeightFor(origin, inside);
  const at = (t: number): DomePoint => ballisticPoint(origin, inside, apex, t, { x: 0, y: 0, z: 0 });
  const entry = firstDomeEntryAlong(zone, at);
  assert.ok(entry, 'a shell landing inside the dome must hit it');
  assert.ok(Math.abs(Math.hypot(entry.point.x - zone.cx, entry.point.y, entry.point.z - zone.cz) - 12) < 1e-6);
  assert.ok(entry.point.y > 3, `it meets the dome in the air, not at the ground rim (y=${entry.point.y})`);
  assert.ok(entry.t > 0.9, 'a long shot comes down on the dome late in its flight');

  // Landing just behind the dome: the horizontal path crosses the circle but the arc is far above it.
  const behind: DomePoint = { x: 0, y: 0, z: 76 };
  const behindApex = apexHeightFor(origin, behind);
  const over = firstDomeEntryAlong(zone, (t) => ballisticPoint(origin, behind, behindApex, t, { x: 0, y: 0, z: 0 }));
  assert.equal(over, undefined, 'the shell flies over the dome and lands outside');
});

test('an arc already inside at the start of the interval enters there', () => {
  const at = (t: number): DomePoint => ({ x: t, y: 1, z: 60 });
  assert.equal(firstDomeEntryAlong(zone, at, 0.25, 0.5)?.t, 0.25);
});

function stepToward(position: { x: number; z: number }, target: { x: number; z: number }, speed: number) {
  const dx = target.x - position.x;
  const dz = target.z - position.z;
  const distance = Math.hypot(dx, dz);
  const travel = Math.min(speed, distance);
  const dirX = dx / distance;
  const dirZ = dz / distance;
  const to = { x: position.x + dirX * travel, z: position.z + dirZ * travel };
  return resolveBoundaryMove(zone, position, to, dirX, dirZ, travel);
}

test('an enemy walking at the dome stops just outside it and never gets in', () => {
  let position = { x: 0, z: 30 };
  for (let i = 0; i < 400; i++) {
    const next = stepToward(position, { x: 0, z: 60 }, 0.27);
    position = { x: next.x, z: next.z };
    assert.ok(Math.hypot(position.x, position.z - 60) >= 12 + SHIELD_BOUNDARY_EPSILON - 1e-9);
  }
  assert.ok(Math.abs(Math.hypot(position.x, position.z - 60) - (12 + SHIELD_BOUNDARY_EPSILON)) < 1e-6);
  assert.ok(Math.abs(position.x) < 1e-6, 'pushing straight at the dome, it stays where it hit');
});

test('a step far larger than the dome cannot cross it', () => {
  const move = resolveBoundaryMove(zone, { x: 0, z: 0 }, { x: 0, z: 120 }, 0, 1, 120);
  assert.equal(move.blocked, true);
  assert.ok(Math.hypot(move.x, move.z - 60) >= 12 + SHIELD_BOUNDARY_EPSILON - 1e-9);
  assert.ok(move.z < 60, 'stopped on the near side');
});

test('a step that does not reach the dome is untouched', () => {
  const move = resolveBoundaryMove(zone, { x: 0, z: 30 }, { x: 0, z: 31 }, 0, 1, 1);
  assert.deepEqual(move, { x: 0, z: 31, blocked: false });
});

test('an enemy aiming past the dome slides around it toward where it wants to go, without reversing', () => {
  let position = { x: -11, z: 40 };
  const target = { x: 25, z: 70 };
  let previousAngle = Math.atan2(position.z - 60, position.x);
  let direction = 0;
  let reversals = 0;
  for (let i = 0; i < 300; i++) {
    if (Math.hypot(position.x - target.x, position.z - target.z) < 0.5) break;
    const next = stepToward(position, target, 0.27);
    position = { x: next.x, z: next.z };
    assert.ok(Math.hypot(position.x, position.z - 60) > 12, 'never inside, even where the step grazes the edge');
    if (next.blocked) assert.ok(Math.hypot(position.x, position.z - 60) >= 12 + SHIELD_BOUNDARY_EPSILON - 1e-9);
    const angle = Math.atan2(position.z - 60, position.x);
    const delta = angle - previousAngle;
    if (Math.abs(delta) > 1e-6) {
      const sign = Math.sign(delta);
      if (direction !== 0 && sign !== direction) reversals++;
      direction = sign;
    }
    previousAngle = angle;
  }
  assert.equal(reversals, 0, 'an enemy sliding around the dome keeps its direction');
  assert.ok(Math.hypot(position.x - target.x, position.z - target.z) < 1, 'it slides around the dome and reaches its target');
});

test('a unit parked at the boundary does not move when pushed straight at the dome', () => {
  const parked = { x: 0, z: 60 - (12 + SHIELD_BOUNDARY_EPSILON) };
  for (let i = 0; i < 50; i++) {
    const next = resolveBoundaryMove(zone, parked, { x: 0, z: parked.z + 0.27 }, 0, 1, 0.27);
    assert.ok(Math.abs(next.x) < 1e-9 && Math.abs(next.z - parked.z) < 1e-9);
  }
});
