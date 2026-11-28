import { ACTION_GROUP_ORDER } from './actionCatalog.ts';
import type { ActionGroup } from './actionCatalog.ts';

/** Target width of one action tile, in CSS pixels; tiles grow up to it when there is room. */
export const TILE_WIDTH = 60;
/**
 * Narrowest an action tile gets before the bar folds a group. Above the 44 px touch minimum;
 * with it the current catalogue fits folded at 360 px without scrolling.
 */
export const MIN_TILE_WIDTH = 52;
/** Width of the category icon that opens a group. */
export const CATEGORY_WIDTH = 44;
/** Space between controls. */
export const BAR_GAP = 8;
/** Extra width of the vertical rule between two open groups (margin, padding and border). */
export const DIVIDER_WIDTH = 18;

export interface ActionBarLayout {
  /** Groups drawn with their tiles, in catalogue order; the rest show only their icon. */
  readonly expanded: readonly ActionGroup[];
  /** True when even the open group alone is wider than the bar, so it scrolls inside it. */
  readonly scrollOpenGroup: boolean;
}

const EVERY_GROUP_FOLDED: readonly ActionGroup[] = Object.freeze([]);

/**
 * An open group: every tile, each preceded by a gap. It has no category icon, because
 * you are already inside it: only the groups that are not open show theirs.
 */
function expandedWidth(count: number): number {
  return count === 0 ? 0 : count * (MIN_TILE_WIDTH + BAR_GAP);
}

function foldedWidth(count: number): number {
  return count === 0 ? 0 : CATEGORY_WIDTH;
}

/** Vender plus one gap before it and one between each pair of groups. */
export function fixedBarWidth(groupCount: number): number {
  return MIN_TILE_WIDTH + BAR_GAP * Math.max(1, groupCount);
}

/**
 * Decides which groups of the action bar are drawn open (§5.3):
 * 1. if every group fits expanded, all are expanded;
 * 2. otherwise only the open group is, and the others show their icon;
 * 3. if the open group does not fit even alone, it scrolls inside the bar.
 * `fixedWidth` is everything that never folds: Vender and the separators.
 */
export function layoutActionBar(
  available: number,
  counts: Readonly<Record<ActionGroup, number>>,
  fixedWidth: number,
  open: ActionGroup
): ActionBarLayout {
  const present = ACTION_GROUP_ORDER.filter((group) => counts[group] > 0);

  // Everything open: no category icons at all, a rule between groups instead.
  let everything = fixedWidth + DIVIDER_WIDTH * Math.max(0, present.length - 1);
  for (const group of present) everything += expandedWidth(counts[group]);
  if (everything <= available) return { expanded: present, scrollOpenGroup: false };

  if (counts[open] === 0) return { expanded: EVERY_GROUP_FOLDED, scrollOpenGroup: false };
  let onlyOpen = fixedWidth;
  for (const group of present) {
    onlyOpen += group === open ? expandedWidth(counts[group]) : foldedWidth(counts[group]);
  }
  return { expanded: [open], scrollOpenGroup: onlyOpen > available };
}
