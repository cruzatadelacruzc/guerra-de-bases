import type { BuildingKind } from '../ecs/components.ts';

/** Structures a faction can place; the Nexus exists from the start and is never built. */
export type BuildableStructureKind = Exclude<BuildingKind, 'hq'>;

export interface StructureDefinition {
  readonly cost: number;
  readonly health: number;
}

/** Single source of construction rules shared by the player, the enemy AI and the UI. */
export const STRUCTURE_DEFINITIONS: Readonly<Record<BuildableStructureKind, StructureDefinition>> = Object.freeze({
  generator: Object.freeze({ cost: 100, health: 380 }),
  barracks: Object.freeze({ cost: 150, health: 380 }),
  turret: Object.freeze({ cost: 125, health: 380 })
});

/**
 * Half the side of each structure's square footprint, measured from its mesh
 * (generator 2.6, barracks 3.5, turret 3.2 wide). Placement uses it so that two
 * structures are refused only when their footprints would touch.
 *
 * The Nexus is the exception: its mesh is 8.8 wide, but it keeps the reach it always
 * had (a generator still needs 3.8 from its centre) so the enemy AI, which builds
 * around its own Nexus, plays exactly as before. Giving it its real footprint is a
 * separate balance decision.
 */
export const STRUCTURE_HALF_EXTENT: Readonly<Record<BuildingKind, number>> = Object.freeze({
  generator: 1.3,
  barracks: 1.8,
  turret: 1.6,
  hq: 2.2
});

/** Free ground kept between two footprints; small, because taps land on whole units. */
export const STRUCTURE_CLEARANCE = 0.3;

export const NEXUS_HEALTH = 1200;
