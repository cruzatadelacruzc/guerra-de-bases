import assert from 'node:assert/strict';
import test from 'node:test';
import { gameHudTemplate } from './templates.ts';

test('the HUD template has the action bar and its hint, and no build or train buttons', () => {
  assert.match(gameHudTemplate, /id="hud-action-bar"/);
  assert.match(gameHudTemplate, /id="hud-action-hint"/);
  for (const id of ['build-generator', 'build-barracks', 'build-turret', 'demolish-mode', 'train-rifleman', 'train-tank']) {
    assert.doesNotMatch(gameHudTemplate, new RegExp(`id="${id}"`), id);
  }
});

test('the HUD template no longer uses the lightning bolt for gold', () => {
  assert.doesNotMatch(gameHudTemplate, /⚡/);
});
