import type { Faction } from '../game/ecs/components.ts';

/** Faction colours of the shield: the dome and the ripples that mark what it stopped. */
export const SHIELD_COLORS: Readonly<Record<Faction, number>> = { player: 0x22d3ee, enemy: 0xfb7185 };
