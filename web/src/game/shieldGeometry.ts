/**
 * Pure geometry of the defensive shield. The protected area is a disc on the XZ plane centred on
 * the Nexus; the visible dome is the hemisphere of the same radius standing on it. Everything the
 * game decides about the shield (who is protected, where a shot is stopped, whether a unit may
 * step forward, whether a structure may be built) is computed here, and only here, so the rules
 * and the dome the player sees cannot drift apart. No state, no ECS, no rendering.
 */

/** The protected area: centre on the ground (the Nexus) and the radius of disc and dome. */
export interface ShieldZone {
  readonly cx: number;
  readonly cz: number;
  readonly radius: number;
}

export interface DomePoint {
  x: number;
  y: number;
  z: number;
}

/** Where a path first touches the dome: how far along it (0..1) and the point itself. */
export interface DomeEntry {
  readonly t: number;
  readonly point: DomePoint;
}

/** A unit stopped at the boundary stands this far outside it, so floating point never lets it in. */
export const SHIELD_BOUNDARY_EPSILON = 0.01;

/** Samples taken along a whole curved path when looking for its first contact with the dome. */
const ARC_SAMPLES = 64;
const BISECTION_STEPS = 40;

/** A soldier is protected when its centre is inside the closed disc. */
export function isInsideZone(zone: ShieldZone, x: number, z: number): boolean {
  const dx = x - zone.cx;
  const dz = z - zone.cz;
  return dx * dx + dz * dz <= zone.radius * zone.radius;
}

/**
 * A structure is protected (and may not be built) when its square footprint, `halfExtent` from its
 * centre each way, touches or overlaps the disc. Tangent counts as touching.
 */
export function footprintTouchesZone(zone: ShieldZone, x: number, z: number, halfExtent: number): boolean {
  const ex = Math.max(0, Math.abs(x - zone.cx) - halfExtent);
  const ez = Math.max(0, Math.abs(z - zone.cz) - halfExtent);
  return ex * ex + ez * ez <= zone.radius * zone.radius;
}

/** Strictly inside the dome: a point above the ground whose distance to the centre is under the radius. */
export function isInsideDome(zone: ShieldZone, point: Readonly<DomePoint>): boolean {
  if (point.y < 0) return false;
  const dx = point.x - zone.cx;
  const dz = point.z - zone.cz;
  return dx * dx + point.y * point.y + dz * dz < zone.radius * zone.radius;
}

/** The point of the dome surface closest to `point`: straight out from the centre, never below the ground. */
export function nearestDomeSurfacePoint(zone: ShieldZone, point: Readonly<DomePoint>): DomePoint {
  const dx = point.x - zone.cx;
  const dy = Math.max(0, point.y);
  const dz = point.z - zone.cz;
  const length = Math.hypot(dx, dy, dz);
  if (length < 1e-9) return { x: zone.cx, y: zone.radius, z: zone.cz };
  const scale = zone.radius / length;
  return { x: zone.cx + dx * scale, y: dy * scale, z: zone.cz + dz * scale };
}

/**
 * First contact of the straight segment `a`→`b` with the dome. A segment that starts inside the dome
 * enters at `t = 0`; one that never gets in returns undefined.
 */
export function segmentDomeEntry(zone: ShieldZone, a: Readonly<DomePoint>, b: Readonly<DomePoint>): DomeEntry | undefined {
  if (isInsideDome(zone, a)) return { t: 0, point: { x: a.x, y: a.y, z: a.z } };
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const dz = b.z - a.z;
  const fx = a.x - zone.cx;
  const fz = a.z - zone.cz;
  const quadratic = dx * dx + dy * dy + dz * dz;
  if (quadratic === 0) return undefined;
  const linear = 2 * (fx * dx + a.y * dy + fz * dz);
  const constant = fx * fx + a.y * a.y + fz * fz - zone.radius * zone.radius;
  const discriminant = linear * linear - 4 * quadratic * constant;
  if (discriminant < 0) return undefined;
  const t = (-linear - Math.sqrt(discriminant)) / (2 * quadratic);
  if (t < 0 || t > 1) return undefined;
  const point = { x: a.x + dx * t, y: a.y + dy * t, z: a.z + dz * t };
  if (point.y < 0) return undefined;
  return { t, point };
}

/**
 * First contact with the dome of a curved path `at(t)` between `t0` and `t1`, found by sampling the
 * interval and bisecting the first crossing, so a shot cannot skip over a thin cap of the dome.
 * A path already inside at `t0` enters at `t0`.
 */
export function firstDomeEntryAlong(
  zone: ShieldZone,
  at: (t: number) => DomePoint,
  t0 = 0,
  t1 = 1
): DomeEntry | undefined {
  const start = at(t0);
  if (isInsideDome(zone, start)) return { t: t0, point: start };
  const samples = Math.max(4, Math.ceil(ARC_SAMPLES * (t1 - t0)));
  let previousT = t0;
  for (let i = 1; i <= samples; i++) {
    const t = t0 + ((t1 - t0) * i) / samples;
    if (isInsideDome(zone, at(t))) {
      let low = previousT;
      let high = t;
      for (let step = 0; step < BISECTION_STEPS; step++) {
        const middle = (low + high) / 2;
        if (isInsideDome(zone, at(middle))) high = middle;
        else low = middle;
      }
      return { t: high, point: at(high) };
    }
    previousT = t;
  }
  return undefined;
}

export interface BoundaryMove {
  readonly x: number;
  readonly z: number;
  /** True when the step would have crossed into the zone and was stopped at the boundary. */
  readonly blocked: boolean;
}

/** `t` of the first point where the segment `a`→`b` is on or inside the circle, for a segment starting outside. */
function circleEntry(zone: ShieldZone, ax: number, az: number, bx: number, bz: number): number | undefined {
  const dx = bx - ax;
  const dz = bz - az;
  const fx = ax - zone.cx;
  const fz = az - zone.cz;
  const quadratic = dx * dx + dz * dz;
  if (quadratic === 0) return undefined;
  const linear = 2 * (fx * dx + fz * dz);
  const constant = fx * fx + fz * fz - zone.radius * zone.radius;
  if (constant < 0) return 0;
  const discriminant = linear * linear - 4 * quadratic * constant;
  if (discriminant < 0) return undefined;
  const t = (-linear - Math.sqrt(discriminant)) / (2 * quadratic);
  return t >= 0 && t <= 1 ? t : undefined;
}

/**
 * Where an enemy that started a step outside the zone ends it. The step is the segment `from`→`to`
 * of length `travel` along the unit direction (`dirX`, `dirZ`). A step that would enter the zone
 * stops on the boundary, `SHIELD_BOUNDARY_EPSILON` outside it, and slides along the tangent by the
 * part of the remaining step that points along the boundary: a unit pushing straight at the dome
 * stays put at the edge, one pushing at an angle slides toward where it wants to go, and none runs
 * laps or flips direction.
 */
export function resolveBoundaryMove(
  zone: ShieldZone,
  from: Readonly<{ x: number; z: number }>,
  to: Readonly<{ x: number; z: number }>,
  dirX: number,
  dirZ: number,
  travel: number
): BoundaryMove {
  const entry = circleEntry(zone, from.x, from.z, to.x, to.z);
  const endsInside = isInsideZone(zone, to.x, to.z);
  if (entry === undefined && !endsInside) return { x: to.x, z: to.z, blocked: false };
  const t = entry ?? 0;
  let hitX = from.x + (to.x - from.x) * t;
  let hitZ = from.z + (to.z - from.z) * t;
  const reach = Math.hypot(hitX - zone.cx, hitZ - zone.cz) || 1;
  const outside = zone.radius + SHIELD_BOUNDARY_EPSILON;
  hitX = zone.cx + ((hitX - zone.cx) / reach) * outside;
  hitZ = zone.cz + ((hitZ - zone.cz) / reach) * outside;
  const normalX = (hitX - zone.cx) / outside;
  const normalZ = (hitZ - zone.cz) / outside;
  const tangentX = -normalZ;
  const tangentZ = normalX;
  const along = dirX * tangentX + dirZ * tangentZ;
  const consumed = Math.hypot(hitX - from.x, hitZ - from.z);
  const slide = Math.max(0, travel - consumed) * along;
  let x = hitX + tangentX * slide;
  let z = hitZ + tangentZ * slide;
  // A tangent step leaves the circle by a hair; the projection keeps it exactly outside.
  const length = Math.hypot(x - zone.cx, z - zone.cz);
  if (length < outside) {
    x = zone.cx + ((x - zone.cx) / (length || 1)) * outside;
    z = zone.cz + ((z - zone.cz) / (length || 1)) * outside;
  }
  return { x, z, blocked: true };
}
