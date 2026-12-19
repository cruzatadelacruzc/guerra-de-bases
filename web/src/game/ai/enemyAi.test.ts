import assert from 'node:assert/strict';
import test from 'node:test';
import type { Difficulty } from '../rewardSystem.ts';
import { decideEnemyTurn, rollEnemyAiTargets } from './enemyAi.ts';
import type { EnemyAiSnapshot, EnemyAiTargets } from './enemyAi.ts';
import { getEnemyAiProfile } from './enemyAiProfile.ts';
import { createShieldMemory } from './shieldAdvisor.ts';
import { sequenceRng } from './testRng.ts';

const NORMAL = getEnemyAiProfile('normal');
const TARGETS: EnemyAiTargets = { generator: 3, barracks: 2, turret: 2 };
const TARGETS_MET = { generator: 3, barracks: 2, turret: 2 };
const FACTORY = { entity: 7, position: { x: 10, y: 0, z: -40 } };

function snapshot(overrides: Partial<EnemyAiSnapshot> = {}): EnemyAiSnapshot {
  return {
    difficulty: 'normal',
    nowMs: 0,
    gold: 0,
    structureCounts: { generator: 0, barracks: 0, turret: 0 },
    idleFactories: [],
    combatPoints: 0,
    rewardCooldownUntilMs: 0,
    shieldActive: false,
    validRewardTargetCount: 0,
    nexusHealthRatio: 1,
    ...overrides
  };
}

function decide(state: EnemyAiSnapshot, values: readonly number[], difficulty: Difficulty = 'normal') {
  const rng = sequenceRng(values);
  const turn = decideEnemyTurn(state, TARGETS, getEnemyAiProfile(difficulty), rng);
  assert.equal(rng.remaining, 0, 'every scripted random value must be drawn');
  return turn;
}

test('targets are rolled in order within each range', () => {
  assert.deepEqual(rollEnemyAiTargets(NORMAL, sequenceRng([0, 0, 0])), { generator: 3, barracks: 2, turret: 2 });
  const rng = sequenceRng([0.999, 0.999, 0.999]);
  assert.deepEqual(rollEnemyAiTargets(NORMAL, rng), { generator: 4, barracks: 3, turret: 4 });
  assert.equal(rng.remaining, 0);
});

test('a successful roll builds a generator at a zone position', () => {
  const turn = decide(snapshot({ gold: 100 }), [0.5, 0.75, 0.25]);
  assert.deepEqual(turn.commands, [{ type: 'build', kind: 'generator', position: { x: 11, y: 0, z: -46 } }]);
});

test('a failed roll falls through to barracks', () => {
  const turn = decide(snapshot({ gold: 300 }), [0.6, 0.5, 0.5, 0.5]);
  assert.deepEqual(turn.commands, [{ type: 'build', kind: 'barracks', position: { x: 0, y: 0, z: -40 } }]);
});

test('without gold for any structure no build roll is drawn', () => {
  assert.deepEqual(decide(snapshot({ gold: 99 }), []).commands, []);
});

test('at most one structure per turn', () => {
  const turn = decide(snapshot({ gold: 1000 }), [0.1, 0.5, 0.5]);
  assert.equal(turn.commands.length, 1);
  assert.equal(turn.commands[0].type, 'build');
});

test('status reports whether every target is met', () => {
  assert.equal(decide(snapshot({ structureCounts: TARGETS_MET }), []).status, 'satisfied');
  assert.equal(decide(snapshot({ structureCounts: { ...TARGETS_MET, turret: 1 } }), []).status, 'building');
});

test('an idle barracks trains a tank when the roll and gold allow it', () => {
  const turn = decide(snapshot({ gold: 180, structureCounts: TARGETS_MET, idleFactories: [FACTORY] }), [0.3, 0.5]);
  assert.deepEqual(turn.commands, [
    { type: 'train', factory: 7, unit: 'tank', spawnPosition: { x: 10, y: 0, z: -37 } }
  ]);
});

test('a tank roll without gold trains nothing and draws no offset', () => {
  const turn = decide(snapshot({ gold: 179, structureCounts: TARGETS_MET, idleFactories: [FACTORY] }), [0.3]);
  assert.deepEqual(turn.commands, []);
});

test('a rifleman is requested even without gold', () => {
  const turn = decide(snapshot({ gold: 0, structureCounts: TARGETS_MET, idleFactories: [FACTORY] }), [0.5, 0.5]);
  assert.deepEqual(turn.commands, [
    { type: 'train', factory: 7, unit: 'rifleman', spawnPosition: { x: 10, y: 0, z: -37 } }
  ]);
});

test('structure spending reduces the gold left for training', () => {
  const counts = { ...TARGETS_MET, generator: 0 };
  const enough = decide(snapshot({ gold: 280, structureCounts: counts, idleFactories: [FACTORY] }), [0.1, 0.5, 0.5, 0.3, 0.5]);
  assert.deepEqual(enough.commands.map((command) => command.type === 'train' ? command.unit : command.type), ['build', 'tank']);
  const short = decide(snapshot({ gold: 279, structureCounts: counts, idleFactories: [FACTORY] }), [0.1, 0.5, 0.5, 0.3]);
  assert.deepEqual(short.commands.map((command) => command.type), ['build']);
});

test('training spending reduces the gold seen by rewards', () => {
  const base = { gold: 230, structureCounts: TARGETS_MET, combatPoints: 20, validRewardTargetCount: 3 };
  const oneOrder = decide(snapshot({ ...base, idleFactories: [FACTORY] }), [0.5, 0.5]);
  assert.deepEqual(oneOrder.commands.at(-1), { type: 'activateReward', reward: 'artillery_strike' });
  const secondFactory = { entity: 8, position: { x: -10, y: 0, z: -40 } };
  const twoOrders = decide(snapshot({ ...base, idleFactories: [FACTORY, secondFactory] }), [0.5, 0.5, 0.5, 0.5]);
  assert.deepEqual(twoOrders.commands.map((command) => command.type), ['train', 'train']);
});

test('rewards wait for the cooldown', () => {
  const ready = { gold: 1000, structureCounts: TARGETS_MET, combatPoints: 100, validRewardTargetCount: 3 };
  const turn = decide(snapshot({ ...ready, nowMs: 1000, rewardCooldownUntilMs: 2000 }), []);
  assert.deepEqual(turn.commands, []);
});

test('low Nexus health alone no longer raises the shield: it needs a threat to weigh', () => {
  const shieldOnly = { gold: 1000, structureCounts: TARGETS_MET, combatPoints: 100, validRewardTargetCount: 0 };
  for (const nexusHealthRatio of [0.2, 0.55, 0.9]) {
    assert.deepEqual(decide(snapshot({ ...shieldOnly, nexusHealthRatio }), []).commands, [], `nexus at ${nexusHealthRatio}`);
  }
});

test('each difficulty prefers its own offensive reward; the shield is the advisor\'s alone', () => {
  const expected = { easy: 'artillery_strike', normal: 'artillery_strike', hard: 'air_strike' } as const;
  for (const difficulty of ['easy', 'normal', 'hard'] as const) {
    const state = snapshot({
      difficulty,
      gold: 1000,
      structureCounts: TARGETS_MET,
      combatPoints: 100,
      validRewardTargetCount: 3,
      nexusHealthRatio: 0.2
    });
    assert.deepEqual(decide(state, [], difficulty).commands, [{ type: 'activateReward', reward: expected[difficulty] }], difficulty);
  }
});

/** A shield situation for the AI at (0, -60) facing `count` riflemen walking at its dome from `distance` units away. */
function situationFacing(count: number, distance: number, overrides: Partial<NonNullable<EnemyAiSnapshot['shield']>> = {}) {
  const hostile = Array.from({ length: count }, (_, index) => ({
    x: (index - count / 2) * 1.5,
    z: -60 + distance,
    health: 100,
    dps: 12 / 0.35,
    speed: 8,
    range: 14
  }));
  return {
    nexus: { x: 0, z: -60, health: 1200, ratio: 1 },
    radius: 12,
    durationSeconds: 5,
    goldCost: 220,
    pointsCost: 14,
    income: 12,
    hostile,
    own: [],
    assets: [{ x: 0, z: -60, health: 1200, covered: true }, { x: 6, z: -48, health: 380, covered: true }],
    idleBarracks: [],
    ...overrides
  };
}

test('a credible wave on its way makes the AI raise the shield, holding every other order back', () => {
  const state = snapshot({
    gold: 500,
    combatPoints: 20,
    structureCounts: { generator: 0, barracks: 0, turret: 0 },
    idleFactories: [FACTORY],
    validRewardTargetCount: 3,
    shield: situationFacing(12, 33)
  });
  const rng = sequenceRng([]);
  const turn = decideEnemyTurn(state, TARGETS, NORMAL, rng);
  assert.deepEqual(turn.commands, [{ type: 'activateReward', reward: 'defensive_shield' }]);
  assert.equal(rng.remaining, 0, 'holding gold back draws no random numbers');
});

/** Short of the shield's gold by 40, with a wave far enough away for the income to close the gap before it arrives. */
const SHORT_FOR_THE_SHIELD = {
  gold: 180,
  combatPoints: 20,
  structureCounts: { generator: 0, barracks: 0, turret: 0 },
  idleFactories: [FACTORY],
  validRewardTargetCount: 3,
  shield: situationFacing(12, 50)
};

test('saving gold for a shield it cannot yet pay for orders nothing and draws no random numbers', () => {
  const rng = sequenceRng([]);
  const turn = decideEnemyTurn(snapshot(SHORT_FOR_THE_SHIELD), TARGETS, NORMAL, rng);
  assert.deepEqual(turn.commands, [], 'no build, no training and no reward: the gold is kept');
  assert.equal(rng.remaining, 0);
});

/** A wave about to turn on the dome after bringing down an exposed structure: the AI keeps gold for the shield. */
function aboutToNeedTheShield() {
  const facing = situationFacing(12, 40);
  return { ...facing, income: 40, assets: [...facing.assets, { x: 0, z: -30, health: 150, covered: false }] };
}

test('gold kept for the shield is only its price: what is above it is spent, and below it nothing is', () => {
  const planned = { combatPoints: 20, structureCounts: TARGETS_MET, idleFactories: [FACTORY], shield: aboutToNeedTheShield() };
  // 300 gold: 220 stay, 80 are spent on one rifleman (the tank roll fails).
  const turn = decide(snapshot({ ...planned, gold: 300 }), [0.9, 0.5]);
  assert.deepEqual(turn.commands, [{ type: 'train', factory: 7, unit: 'rifleman', spawnPosition: { x: 10, y: 0, z: -37 } }]);
  // 260 gold: only 40 above the price, not enough for anything: nothing is ordered and no random number is drawn.
  const rng = sequenceRng([]);
  assert.deepEqual(decideEnemyTurn(snapshot({ ...planned, gold: 260 }), TARGETS, NORMAL, rng).commands, []);
  assert.equal(rng.remaining, 0);
  // A tank (180) does not fit above the price at 300: the roll is spent and nothing is ordered.
  assert.deepEqual(decide(snapshot({ ...planned, gold: 300 }), [0.1]).commands, []);
});

test('gold kept for the shield is not spent on a strike either', () => {
  const planned = { combatPoints: 40, structureCounts: TARGETS_MET, validRewardTargetCount: 3, shield: aboutToNeedTheShield() };
  // 300 gold covers the 220 of the shield but not also the 180 of the artillery strike: the strike waits.
  assert.deepEqual(decide(snapshot({ ...planned, gold: 300 }), []).commands, []);
  // With enough for both, it is cast as usual.
  assert.deepEqual(decide(snapshot({ ...planned, gold: 420 }), []).commands, [{ type: 'activateReward', reward: 'artillery_strike' }]);
});

test('after saving gold for a shield, the random numbers go on exactly as if it had not', () => {
  const calm = snapshot({ gold: 500, idleFactories: [FACTORY], combatPoints: 0 });
  const draws = [0.1, 0.1, 0.5, 0.5, 0.5];
  const memory = createShieldMemory();
  const saving = sequenceRng([]);
  decideEnemyTurn(snapshot(SHORT_FOR_THE_SHIELD), TARGETS, NORMAL, saving, memory);
  assert.equal(saving.remaining, 0);
  const afterSaving = sequenceRng(draws);
  const turn = decideEnemyTurn({ ...calm, nowMs: 1000 }, TARGETS, NORMAL, afterSaving, memory);
  assert.equal(afterSaving.remaining, 0, 'the same draws are consumed');
  assert.deepEqual(turn.commands, decide(calm, draws).commands, 'and give the same orders');
});

test('without a threat the turn is exactly what it always was, and draws the same random numbers', () => {
  const plain = snapshot({ gold: 500, idleFactories: [FACTORY], combatPoints: 0 });
  const withCalmShield = snapshot({ gold: 500, idleFactories: [FACTORY], combatPoints: 0, shield: situationFacing(0, 0) });
  const draws = [0.1, 0.1, 0.5, 0.5, 0.5];
  assert.deepEqual(decide(withCalmShield, draws).commands, decide(plain, draws).commands);
});

test('the AI keeps the CP the shield needs from a lower-priority strike when a real threat is near', () => {
  const base = { gold: 1000, combatPoints: 12, structureCounts: TARGETS_MET, validRewardTargetCount: 3 };
  // Calm: the strike is cast as usual.
  assert.deepEqual(decide(snapshot({ ...base, shield: situationFacing(0, 0) }), []).commands, [
    { type: 'activateReward', reward: 'artillery_strike' }
  ]);
  // A wave comes and 12 CP is within reach of the 14 the shield costs: it is not spent on the strike.
  const threatened = decide(snapshot({ ...base, shield: situationFacing(12, 50) }), []).commands;
  assert.ok(!threatened.some((command) => command.type === 'activateReward'), JSON.stringify(threatened));
});
