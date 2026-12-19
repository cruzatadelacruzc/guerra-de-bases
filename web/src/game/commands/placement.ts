import { COMPONENTS } from '../ecs/components.ts';
import type { Faction, Position } from '../ecs/components.ts';
import type { World } from '../ecs/World.ts';
import { STRUCTURE_CLEARANCE, STRUCTURE_HALF_EXTENT } from '../definitions/structures.ts';
import type { BuildableStructureKind } from '../definitions/structures.ts';
import { footprintTouchesZone } from '../shieldGeometry.ts';
import type { ShieldZone } from '../shieldGeometry.ts';

/**
 * Build zone, as a depth from the center line into each faction's own half
 * (player z > 0, enemy z < 0). Inclusive, because the player's tap is rounded
 * after the raycast and can land exactly on a border.
 */
export const BUILD_ZONE = Object.freeze({ minDepth: 5, maxDepth: 73, maxAbsX: 53 } as const);
export type PlacementRejection = 'outside-zone' | 'shielded-area' | 'too-close';

export function validatePlacement(
  world: World,
  faction: Faction,
  position: Position,
  kind: BuildableStructureKind,
  shieldZones: readonly ShieldZone[] = []
): { readonly ok: true } | { readonly ok: false; readonly reason: PlacementRejection } {
  const depth = faction === 'player' ? position.z : -position.z;
  if (depth < BUILD_ZONE.minDepth || depth > BUILD_ZONE.maxDepth || Math.abs(position.x) > BUILD_ZONE.maxAbsX) {
    return { ok: false, reason: 'outside-zone' };
  }
  // Nothing may be built where a shield stands: not inside it, not touching it. The same footprint
  // geometry decides who the shield covers, so what is covered and what is refused cannot disagree.
  const half = STRUCTURE_HALF_EXTENT[kind];
  for (const zone of shieldZones) {
    if (footprintTouchesZone(zone, position.x, position.z, half)) return { ok: false, reason: 'shielded-area' };
  }
  // Footprints are axis-aligned squares: refuse only when the new one, plus a small clearance, overlaps an own structure.
  const reach = STRUCTURE_HALF_EXTENT[kind] + STRUCTURE_CLEARANCE;
  for (const entity of world.query(COMPONENTS.building, COMPONENTS.faction, COMPONENTS.transform)) {
    if (world.getComponent(entity, COMPONENTS.faction) !== faction) continue;
    const other = world.getComponent(entity, COMPONENTS.transform);
    const building = world.getComponent(entity, COMPONENTS.building);
    if (!other || !building) continue;
    const required = reach + STRUCTURE_HALF_EXTENT[building.kind];
    if (Math.abs(other.x - position.x) < required && Math.abs(other.z - position.z) < required) {
      return { ok: false, reason: 'too-close' };
    }
  }
  return { ok: true };
}
