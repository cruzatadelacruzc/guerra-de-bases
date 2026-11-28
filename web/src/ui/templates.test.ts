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
test('the HUD template has the reward buttons and the AUTO button, and no drawer', () => {
  assert.match(gameHudTemplate, /id="hud-rewards"/);
  assert.match(gameHudTemplate, /id="btn-auto-zoom"[^>]*aria-pressed="true"/);
  assert.match(gameHudTemplate, />AUTO</);
  for (const leftover of ['game-controls', 'btn-toggle-controls', 'tactical-reward', 'tactical-rewards-panel']) {
    assert.doesNotMatch(gameHudTemplate, new RegExp(leftover), leftover);
  }
});
