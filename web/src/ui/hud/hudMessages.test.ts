import assert from 'node:assert/strict';
import test from 'node:test';
import { ACTION_CATALOG, structurePresentation } from './actionCatalog.ts';
import type { ActionView, ModeView, ProducerView, RewardButtonView } from './hudView.ts';
import { actionHint, modeText, producerChip, rewardHint, rewardPill } from './hudMessages.ts';

const BARRACKS = structurePresentation('barracks');
const TURRET = structurePresentation('turret');
const GENERATOR = structurePresentation('generator');
const RIFLEMAN = ACTION_CATALOG.find((entry) => entry.kind === 'unit' && entry.id === 'rifleman');
if (!RIFLEMAN) throw new Error('The catalogue has no rifleman');

function action(
  presentation: ActionView['presentation'],
  overrides: Partial<ActionView> = {}
): ActionView {
  return {
    key: `${presentation.kind}:${presentation.id}`,
    presentation,
    state: 'available',
    cost: 0,
    productionSeconds: null,
    progressPercent: 0,
    orders: 0,
    missingGold: 0,
    requirement: null,
    ...overrides
  };
}

function reward(overrides: Partial<RewardButtonView>): RewardButtonView {
  return {
    id: 'artillery_strike',
    title: 'Artillería',
    state: 'ready',
    pointsCost: 18,
    goldCost: 120,
    missingPoints: 0,
    missingGold: 0,
    remainingSeconds: 0,
    ringFraction: 1,
    ...overrides
  };
}

test('an available action has no hint', () => {
  assert.equal(actionHint(action(TURRET)), null);
  assert.equal(actionHint(action(TURRET, { state: 'selected' })), null);
});

test('an unaffordable action names the missing gold and the full name', () => {
  assert.equal(
    actionHint(action(TURRET, { state: 'unaffordable', missingGold: 30 })),
    'Faltan 30 de oro para Torreta láser'
  );
});

test('a unit whose producer is missing asks to build it first', () => {
  assert.equal(
    actionHint(action(RIFLEMAN, { state: 'requirement', requirement: BARRACKS })),
    'Construye una Barraca primero'
  );
});

test('a unit whose producers are all busy says there are none free', () => {
  assert.equal(
    actionHint(action(RIFLEMAN, { state: 'busy', requirement: BARRACKS })),
    'Sin Barracas libres'
  );
});

test('the producer chip shows free and total, or that none exists', () => {
  const some: ProducerView = { producer: BARRACKS, total: 2, free: 1 };
  assert.equal(producerChip(some), 'Barracas 1/2 libres');
  const none: ProducerView = { producer: BARRACKS, total: 0, free: 0 };
  assert.equal(producerChip(none), 'Sin Barraca');
});

test('each mode has its own instruction', () => {
  const placing: ModeView = { kind: 'placing', structure: GENERATOR };
  assert.equal(modeText(placing), 'Toca un lugar libre');
  assert.equal(modeText({ kind: 'selling' }), 'Toca una estructura tuya');
  const confirming: ModeView = { kind: 'confirmingSale', structure: BARRACKS, refund: 105 };
  assert.equal(modeText(confirming), 'Barraca · +105 de oro');
  assert.equal(modeText({ kind: 'none' }), '');
});

test('a ready reward has no hint and shows LISTO', () => {
  assert.equal(rewardHint(reward({ state: 'ready' })), null);
  assert.equal(rewardPill(reward({ state: 'ready' })), 'LISTO');
});

test('a reward that lacks points shows its progress and what is missing', () => {
  const missing = reward({ state: 'missing-points', pointsCost: 18, missingPoints: 6 });
  assert.equal(rewardPill(missing), '12/18 CP');
  assert.equal(rewardHint(missing), 'Artillería: faltan 6 CP');
});

test('a reward that lacks gold shows the missing amount', () => {
  const missing = reward({ state: 'missing-gold', missingGold: 40 });
  assert.equal(rewardPill(missing), '−40');
  assert.equal(rewardPill(reward({ state: 'missing-gold', missingGold: 1250 })), '−1,3k');
  assert.equal(rewardPill(reward({ state: 'missing-gold', missingGold: 2000 })), '−2k');
  assert.equal(rewardHint(missing), 'Artillería: faltan 40 de oro');
});

test('a reward without targets says so', () => {
  const none = reward({ state: 'no-target' });
  assert.equal(rewardPill(none), 'sin objetivo');
  assert.equal(rewardHint(none), 'Artillería: no hay objetivos');
});

test('cooldown and active rewards show their seconds', () => {
  const cooling = reward({ state: 'cooldown', remainingSeconds: 7.2 });
  assert.equal(rewardPill(cooling), '8 s');
  assert.equal(rewardHint(cooling), 'Recarga: 8 s');
  const active = reward({ state: 'active', remainingSeconds: 3 });
  assert.equal(rewardPill(active), '3 s');
  assert.equal(rewardHint(active), 'Artillería en curso');
});
