/**
 * Pure ballistic and flight geometry shared by the domain (strike interception) and the view
 * (drawing). The numbers here are the ones the strikes were always drawn with; the domain now
 * reads them too, so what the player sees is exactly what the shield intercepts.
 */
export interface ArcPoint {
  x: number;
  y: number;
  z: number;
}

const APEX_PER_DISTANCE = 0.35;
const MIN_APEX_HEIGHT = 10;
const MAX_APEX_HEIGHT = 40;

/** Height a shell climbs above the straight line between its ends, growing with the horizontal range. */
export function apexHeightFor(origin: Readonly<ArcPoint>, target: Readonly<ArcPoint>): number {
  const distance = Math.hypot(target.x - origin.x, target.z - origin.z);
  return Math.min(MAX_APEX_HEIGHT, Math.max(MIN_APEX_HEIGHT, distance * APEX_PER_DISTANCE));
}

/**
 * Position along a parabolic arc at `t` in [0, 1]: straight across the ground,
 * rising `apexHeight` above the line between the ends at the midpoint.
 */
export function ballisticPoint<T extends ArcPoint>(
  origin: Readonly<ArcPoint>,
  target: Readonly<ArcPoint>,
  apexHeight: number,
  t: number,
  out: T
): T {
  const progress = Math.min(1, Math.max(0, t));
  out.x = origin.x + (target.x - origin.x) * progress;
  out.z = origin.z + (target.z - origin.z) * progress;
  out.y = origin.y + (target.y - origin.y) * progress + 4 * apexHeight * progress * (1 - progress);
  return out;
}

/** Shells leave from just above the Nexus dome, side by side. */
export const ARTILLERY_MUZZLE_HEIGHT = 5.5;
export const ARTILLERY_MUZZLE_SPACING = 1.2;
// Low enough to stay on screen when the camera frames the target, above the tallest buildings.
export const AIR_STRIKE_CRUISE_HEIGHT = 8;
export const AIR_STRIKE_FLIGHT_ARC_HEIGHT = 1.2;
/** A bomb leaves this far below the aircraft and lands this high above its impact point. */
export const BOMB_DROP_OFFSET = 0.6;

/** Where shell `index` of `shellCount` leaves a Nexus at `base`: side by side, centred, above the dome. */
export function muzzleOrigin(
  base: Readonly<{ x: number; z: number }>,
  index: number,
  shellCount: number
): ArcPoint {
  const middle = (shellCount - 1) / 2;
  return { x: base.x + (index - middle) * ARTILLERY_MUZZLE_SPACING, y: ARTILLERY_MUZZLE_HEIGHT, z: base.z };
}

/** Aircraft height at `progress` in [0, 1] of its run: cruise height plus a gentle arc. */
export function aircraftHeight(progress: number): number {
  return AIR_STRIKE_CRUISE_HEIGHT + Math.sin(progress * Math.PI) * AIR_STRIKE_FLIGHT_ARC_HEIGHT;
}

/** Height at which a bomb leaves an aircraft that was at `releaseProgress` of its run. */
export function bombReleaseHeight(releaseProgress: number): number {
  return aircraftHeight(releaseProgress) - BOMB_DROP_OFFSET;
}

/**
 * Position of a bomb at `fallProgress` in [0, 1] of its fall: straight from where it was released
 * to just above its impact point.
 */
export function bombPoint<T extends ArcPoint>(
  releaseX: number,
  releaseZ: number,
  releaseHeight: number,
  impactX: number,
  impactZ: number,
  fallProgress: number,
  out: T
): T {
  const progress = Math.min(1, Math.max(0, fallProgress));
  out.x = releaseX + (impactX - releaseX) * progress;
  out.y = releaseHeight + (BOMB_DROP_OFFSET - releaseHeight) * progress;
  out.z = releaseZ + (impactZ - releaseZ) * progress;
  return out;
}
