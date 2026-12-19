import assert from 'node:assert/strict';
import test from 'node:test';
import { createMatchState, spendCombatPoints } from './MatchState.ts';

test('a match starts with no points, streaks, losses or result', () => {
  assert.deepEqual(createMatchState(), {
    combatPoints: { player: 0, enemy: 0 },
    killStreak: { player: 0, enemy: 0 },
    playerUnitsDestroyed: 0,
    playerUnitsLost: 0,
    outcome: null,
    rewards: {
      player: { cooldownUntilMs: 0, shieldUntilMs: 0, strikeActiveUntilMs: {} },
      enemy: { cooldownUntilMs: 0, shieldUntilMs: 0, strikeActiveUntilMs: {} }
    },
    shieldInfiltrators: { player: new Set(), enemy: new Set() },
    strikes: { active: [], nextId: 1 }
  });
});

test('spending combat points only touches that faction', () => {
  const state = createMatchState();
  state.combatPoints.player = 20;
  state.combatPoints.enemy = 15;
  spendCombatPoints(state, 'player', 10);
  assert.deepEqual(state.combatPoints, { player: 10, enemy: 15 });
});
