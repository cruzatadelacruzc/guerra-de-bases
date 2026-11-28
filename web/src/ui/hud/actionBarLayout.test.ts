import assert from 'node:assert/strict';
import test from 'node:test';
import { ACTION_CATALOG } from './actionCatalog.ts';
import type { ActionGroup } from './actionCatalog.ts';
import {
  BAR_GAP,
  CATEGORY_WIDTH,
  DIVIDER_WIDTH,
  MIN_TILE_WIDTH,
  TILE_WIDTH,
  fixedBarWidth,
  layoutActionBar
} from './actionBarLayout.ts';

/** Vender plus the gaps around the two groups. */
const FIXED_WIDTH = fixedBarWidth(2);

function catalogCounts(): Record<ActionGroup, number> {
  const counts: Record<ActionGroup, number> = { build: 0, army: 0 };
  for (const entry of ACTION_CATALOG) counts[entry.group]++;
  return counts;
}

function groupWidth(count: number, expanded: boolean): number {
  return expanded ? count * (MIN_TILE_WIDTH + BAR_GAP) : CATEGORY_WIDTH;
}

function totalWidth(
  layout: ReturnType<typeof layoutActionBar>,
  counts: Record<ActionGroup, number>
): number {
  let total = FIXED_WIDTH;
  for (const group of ['build', 'army'] as const) {
    total += groupWidth(counts[group], layout.expanded.includes(group));
  }
  // Both groups open: a rule between them instead of category icons.
  if (layout.expanded.length === 2) total += DIVIDER_WIDTH;
  return total;
}

test('the layout constants match the design', () => {
  assert.equal(TILE_WIDTH, 60);
  assert.equal(CATEGORY_WIDTH, 44);
  assert.equal(BAR_GAP, 8);
  assert.equal(DIVIDER_WIDTH, 18);
});

test('tiles may shrink to the minimum, never below the 44 px touch target', () => {
  assert.ok(MIN_TILE_WIDTH >= 44);
  assert.ok(MIN_TILE_WIDTH <= TILE_WIDTH);
});

test('the fixed width covers Vender and one gap per group', () => {
  assert.equal(fixedBarWidth(2), MIN_TILE_WIDTH + 2 * BAR_GAP);
  assert.equal(fixedBarWidth(0), MIN_TILE_WIDTH + BAR_GAP);
});

test('everything expands when it all fits', () => {
  const layout = layoutActionBar(844, catalogCounts(), FIXED_WIDTH, 'build');
  assert.deepEqual(layout.expanded, ['build', 'army']);
  assert.equal(layout.scrollOpenGroup, false);
});

test('at 360 px the current catalogue shows only the open group', () => {
  const counts = catalogCounts();
  assert.deepEqual(layoutActionBar(360, counts, FIXED_WIDTH, 'build').expanded, ['build']);
  assert.deepEqual(layoutActionBar(360, counts, FIXED_WIDTH, 'army').expanded, ['army']);
  assert.equal(layoutActionBar(360, counts, FIXED_WIDTH, 'build').scrollOpenGroup, false);
});

test('on a 390 px phone (374 px of bar) the current catalogue is still folded; it opens fully from 386 px of bar', () => {
  assert.deepEqual(layoutActionBar(374, catalogCounts(), FIXED_WIDTH, 'army').expanded, ['army']);
  assert.deepEqual(layoutActionBar(386, catalogCounts(), FIXED_WIDTH, 'army').expanded, ['build', 'army']);
});

test('an open group wider than the bar scrolls inside it', () => {
  const layout = layoutActionBar(200, catalogCounts(), FIXED_WIDTH, 'build');
  assert.deepEqual(layout.expanded, ['build']);
  assert.equal(layout.scrollOpenGroup, true);
});

test('with 11 items the bar never exceeds the available width unless the open group scrolls', () => {
  const counts: Record<ActionGroup, number> = { build: 6, army: 5 };
  for (const available of [360, 390, 600, 844, 1180]) {
    for (const open of ['build', 'army'] as const) {
      const layout = layoutActionBar(available, counts, FIXED_WIDTH, open);
      if (layout.scrollOpenGroup) continue;
      assert.ok(totalWidth(layout, counts) <= available, `${available} px, ${open} open`);
    }
  }
  assert.equal(layoutActionBar(390, counts, FIXED_WIDTH, 'build').scrollOpenGroup, true);
});

test('with 11 items a wide screen still expands everything', () => {
  const layout = layoutActionBar(1180, { build: 6, army: 5 }, FIXED_WIDTH, 'army');
  assert.deepEqual(layout.expanded, ['build', 'army']);
});

test('the open group is the one that expands when the bar folds', () => {
  const counts = { build: 6, army: 5 } as const;
  assert.deepEqual(layoutActionBar(600, counts, FIXED_WIDTH, 'army').expanded, ['army']);
  assert.deepEqual(layoutActionBar(600, counts, FIXED_WIDTH, 'build').expanded, ['build']);
});

test('the open group does not count a category icon of its own, only the folded ones do', () => {
  const counts = { build: 3, army: 2 } as const;
  const folded = layoutActionBar(10_000, counts, FIXED_WIDTH, 'build');
  assert.deepEqual(folded.expanded, ['build', 'army']);
  // build open, army folded: 3 tiles + 1 icon, with no icon for build.
  const exactlyBuildOnly = FIXED_WIDTH + 3 * (MIN_TILE_WIDTH + BAR_GAP) + CATEGORY_WIDTH;
  const layout = layoutActionBar(exactlyBuildOnly, counts, FIXED_WIDTH, 'build');
  assert.deepEqual(layout.expanded, ['build']);
  assert.equal(layout.scrollOpenGroup, false);
  assert.equal(layoutActionBar(exactlyBuildOnly - 1, counts, FIXED_WIDTH, 'build').scrollOpenGroup, true);
});
