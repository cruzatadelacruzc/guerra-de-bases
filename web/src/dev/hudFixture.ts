/**
 * Development-only page that mounts the real HUD components with a fake HudView, without the
 * game behind them. `?items=11` swaps the catalogue for one of 11 items (6 build + 5 army) so
 * the folding rule can be checked in a browser. `vite build` only builds web/index.html, so this
 * page never ships. Other parameters: gold, barracks, free, mode (none|placing|selling|confirming).
 */
import '@fontsource/orbitron/600.css';
import '@fontsource/orbitron/900.css';
import '@fontsource/rajdhani/600.css';
import '@fontsource/rajdhani/700.css';
import '../style.css';
import '../styles/hud.css';
import { STRUCTURE_DEFINITIONS } from '../game/definitions/structures.ts';
import { SOLDIER_PRODUCTION } from '../game/ecs/initialBattle.ts';
import type { GameActions } from '../ui/contracts.ts';
import { ACTION_CATALOG, structurePresentation } from '../ui/hud/actionCatalog.ts';
import type { ActionPresentation } from '../ui/hud/actionCatalog.ts';
import { ActionBar } from '../ui/hud/ActionBar.ts';
import { ActionHint } from '../ui/hud/ActionHint.ts';
import { FactionStrip } from '../ui/hud/FactionStrip.ts';
import type { ActionView, HudView, ModeView, ProducerView, RewardButtonState, RewardButtonView } from '../ui/hud/hudView.ts';
import { RewardButtons } from '../ui/hud/RewardButtons.ts';
import { uiIconMarkup } from '../ui/uiIcons.ts';

const params = new URLSearchParams(window.location.search);

function numberParam(name: string, fallback: number): number {
  const value = Number(params.get(name));
  return params.has(name) && Number.isFinite(value) ? value : fallback;
}

function presentations(): ActionPresentation[] {
  if (params.get('items') !== '11') return [...ACTION_CATALOG];
  const structures = ACTION_CATALOG.filter((entry) => entry.kind === 'structure');
  const units = ACTION_CATALOG.filter((entry) => entry.kind === 'unit');
  const cycle = (list: readonly ActionPresentation[], count: number): ActionPresentation[] =>
    Array.from({ length: count }, (_, index) => list[index % list.length]);
  return [...cycle(structures, 6), ...cycle(units, 5)];
}

const state = {
  gold: numberParam('gold', 500),
  barracks: numberParam('barracks', 2),
  free: numberParam('free', 1)
};

const barracks = structurePresentation('barracks');
const producer: ProducerView = { producer: barracks, total: state.barracks, free: state.free };
const seen = new Map<string, number>();
const actions: ActionView[] = presentations().map((presentation) => {
  const base = `${presentation.kind}:${presentation.id}`;
  const times = seen.get(base) ?? 0;
  seen.set(base, times + 1);
  return {
    key: times === 0 ? base : `${base}#${times}`,
    presentation,
    state: 'available',
    cost: 0,
    productionSeconds: presentation.kind === 'unit' ? SOLDIER_PRODUCTION[presentation.id].durationSeconds : null,
    progressPercent: 0,
    orders: 0,
    missingGold: 0,
    requirement: null
  };
});

const REWARD_TITLES: readonly (readonly [RewardButtonView['id'], string])[] = [
  ['artillery_strike', 'Artillería'],
  ['air_strike', 'Ataque aéreo'],
  ['defensive_shield', 'Escudo']
];
const rewards: RewardButtonView[] = REWARD_TITLES.map(([id, title]) => ({
  id,
  title,
  state: 'missing-points',
  pointsCost: 18,
  goldCost: 150,
  missingPoints: 6,
  missingGold: 0,
  remainingSeconds: 0,
  ringFraction: 0.66
}));

function setRewardState(state: RewardButtonState): void {
  for (const reward of rewards) {
    reward.state = state;
    reward.missingPoints = state === 'missing-points' ? 6 : 0;
    reward.missingGold = state === 'missing-gold' ? 40 : 0;
    reward.remainingSeconds = state === 'cooldown' || state === 'active' ? 12 : 0;
    reward.ringFraction = state === 'missing-points' ? 0.66 : state === 'cooldown' ? 0.4 : state === 'active' ? 0.7 : 1;
  }
}

const view: HudView = {
  player: { healthPercent: 83, critical: false, criticalEntered: false, gold: state.gold, combatPoints: 3 },
  enemy: { healthPercent: 71, critical: false, criticalEntered: false, gold: 53, combatPoints: 1 },
  actions,
  producers: [producer],
  rewards,
  mode: { kind: 'none' }
};

const MODES: Readonly<Record<string, ModeView>> = {
  none: { kind: 'none' },
  placing: { kind: 'placing', structure: structurePresentation('generator') },
  selling: { kind: 'selling' },
  confirming: { kind: 'confirmingSale', structure: barracks, refund: 105 }
};

function recompute(): void {
  view.player.gold = state.gold;
  producer.total = state.barracks;
  producer.free = Math.min(state.free, state.barracks);
  for (const action of actions) {
    const { presentation } = action;
    action.cost = presentation.kind === 'structure'
      ? STRUCTURE_DEFINITIONS[presentation.id].cost
      : SOLDIER_PRODUCTION[presentation.id].cost;
    action.missingGold = Math.max(0, action.cost - state.gold);
    action.requirement = null;
    if (presentation.kind === 'unit' && producer.total === 0) {
      action.state = 'requirement';
      action.requirement = producer.producer;
    } else if (presentation.kind === 'unit' && producer.free === 0) {
      action.state = 'busy';
      action.requirement = producer.producer;
    } else {
      action.state = state.gold < action.cost ? 'unaffordable' : 'available';
    }
  }
}

function setMode(name: string): void {
  view.mode = MODES[name] ?? MODES.none;
}

const calls: string[] = [];
const fakeActions: GameActions = {
  startGame: () => undefined,
  restartGame: () => undefined,
  exitToMenu: () => undefined,
  pauseGame: () => undefined,
  resumeGame: () => undefined,
  toggleSellMode: () => {
    calls.push('toggleSellMode');
    setMode(view.mode.kind === 'selling' ? 'none' : 'selling');
  },
  cancelMode: () => {
    calls.push('cancelMode');
    setMode('none');
  },
  confirmSale: () => {
    calls.push('confirmSale');
    setMode('selling');
  },
  selectBuilding: (type) => {
    calls.push(`selectBuilding:${type}`);
    view.mode = { kind: 'placing', structure: structurePresentation(type) };
  },
  trainUnit: (type) => {
    calls.push(`trainUnit:${type}`);
    const unit = actions.find((action) => action.presentation.kind === 'unit' && action.presentation.id === type);
    if (!unit) return;
    state.gold -= unit.cost;
    unit.orders++;
    unit.progressPercent = 10;
    state.free = Math.max(0, state.free - 1);
    recompute();
  },
  activateReward: (id) => {
    calls.push(`activateReward:${id}`);
    return true;
  },
  toggleAutoZoom: () => undefined
};

const root = document.getElementById('fixture-root');
if (!root) throw new Error('Fixture root is missing');
root.innerHTML = `
  <div class="hud-strip">
    <div id="fx-player"></div>
    <button type="button" class="hud-pause" aria-label="Pausar partida">${uiIconMarkup('pause')}</button>
    <div id="fx-enemy"></div>
  </div>
  <div id="fx-controls" style="position:absolute;left:8px;top:64px;display:flex;flex-wrap:wrap;gap:4px;max-width:70%"></div>
  <button type="button" class="hud-auto" aria-pressed="true" aria-label="Zoom automático activado">${uiIconMarkup('focus')}<span>AUTO</span></button>
  <div id="fx-rewards"></div>
  <div class="hud-bottom"><div id="fx-bar"></div></div>
  <div id="fx-hint"></div>`;

function element(id: string): HTMLElement {
  const found = document.getElementById(id);
  if (!found) throw new Error(`Fixture element #${id} is missing`);
  return found;
}

const playerStrip = new FactionStrip(element('fx-player'), 'player');
const enemyStrip = new FactionStrip(element('fx-enemy'), 'enemy');
const hint = new ActionHint(element('fx-hint'));
const bar = new ActionBar(element('fx-bar'), hint);
const rewardButtons = new RewardButtons(element('fx-rewards'), hint);

const controls: readonly (readonly [string, () => void])[] = [
  ['oro 0', () => { state.gold = 0; }],
  ['oro 60', () => { state.gold = 60; }],
  ['oro 500', () => { state.gold = 500; }],
  ['sin barracas', () => { state.barracks = 0; state.free = 0; }],
  ['barracas 0/2 libres', () => { state.barracks = 2; state.free = 0; }],
  ['barracas 2/2 libres', () => { state.barracks = 2; state.free = 2; }],
  ['modo: ninguno', () => setMode('none')],
  ['modo: colocar', () => setMode('placing')],
  ['modo: vender', () => setMode('selling')],
  ['modo: confirmar', () => setMode('confirming')],
  ['recompensa: faltan CP', () => setRewardState('missing-points')],
  ['recompensa: falta oro', () => setRewardState('missing-gold')],
  ['recompensa: sin objetivo', () => setRewardState('no-target')],
  ['recompensa: recarga', () => setRewardState('cooldown')],
  ['recompensa: activa', () => setRewardState('active')],
  ['recompensa: lista', () => setRewardState('ready')],
  ['reiniciar barra', () => bar.reset()]
];
for (const [label, run] of controls) {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = label;
  button.dataset.fixture = label;
  button.style.cssText = 'font:12px sans-serif;padding:4px 6px;background:#111c2b;color:#cbd5e1;border:1px solid #475569;border-radius:4px';
  button.addEventListener('click', () => {
    run();
    recompute();
  });
  element('fx-controls').append(button);
}

root.addEventListener('click', (event) => {
  const target = event.target;
  if (!(target instanceof Element)) return;
  const button = target.closest('button');
  if (!(button instanceof HTMLButtonElement)) return;
  if (bar.handleClick(button, fakeActions) || rewardButtons.handleClick(button, fakeActions)) event.stopPropagation();
});

recompute();
function frame(): void {
  playerStrip.render(view.player);
  enemyStrip.render(view.enemy);
  bar.render(view);
  rewardButtons.render(view.rewards);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

Reflect.set(window, 'hudFixture', { view, state, calls, setMode, recompute, reset: () => bar.reset() });
