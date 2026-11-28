import type { GameActions, RewardId } from '../contracts.ts';
import { createRewardIcon } from '../rewardPresentation.ts';
import { createUiIcon } from '../uiIcons.ts';
import type { ActionHint } from './ActionHint.ts';
import { rewardHint, rewardPill } from './hudMessages.ts';
import type { RewardButtonState, RewardButtonView } from './hudView.ts';

const SVG_NS = 'http://www.w3.org/2000/svg';
const RING_RADIUS = 21;
const RING_LENGTH = 2 * Math.PI * RING_RADIUS;
const STATES: readonly RewardButtonState[] = [
  'missing-points',
  'missing-gold',
  'no-target',
  'cooldown',
  'active',
  'ready'
];

interface ButtonRefs {
  readonly button: HTMLButtonElement;
  readonly ring: SVGCircleElement;
  readonly pillText: HTMLElement;
  readonly coin: SVGSVGElement;
  state: RewardButtonState | null;
  title: string;
  pillLabel: string;
  ringPercent: number;
}

function isRewardId(value: string): value is RewardId {
  return value === 'artillery_strike' || value === 'air_strike' || value === 'defensive_shield';
}

/** The label a screen reader gets; it never carries a countdown, so it only changes with the state. */
function accessibleLabel(reward: Readonly<RewardButtonView>): string {
  if (reward.state === 'cooldown') return `${reward.title}, en recarga`;
  if (reward.state === 'active') return `${reward.title}, en curso`;
  return rewardHint(reward) ?? `${reward.title}, lista para activar`;
}

/**
 * The three reward buttons (§5.6): a ring and a short pill each, always on screen. They are
 * created once; a frame only writes the values that changed. Tapping a ready reward activates
 * it, tapping any other explains what is missing next to the button.
 */
export class RewardButtons {
  private readonly root: HTMLElement;
  private readonly hint: ActionHint;
  private readonly buttons = new Map<RewardId, ButtonRefs>();
  private latest: readonly Readonly<RewardButtonView>[] = [];

  constructor(root: HTMLElement, hint: ActionHint) {
    this.root = root;
    this.hint = hint;
    root.classList.add('hud-rewards');
    root.setAttribute('role', 'group');
    root.setAttribute('aria-label', 'Apoyo táctico');
  }

  /** New match: the buttons are drawn again from scratch. */
  reset(): void {
    this.buttons.clear();
    this.root.replaceChildren();
    this.latest = [];
  }

  render(rewards: readonly Readonly<RewardButtonView>[]): void {
    this.latest = rewards;
    if (this.buttons.size !== rewards.length) this.build(rewards);
    for (const reward of rewards) {
      const refs = this.buttons.get(reward.id);
      if (refs) this.write(refs, reward);
    }
  }

  /** Handles a tap on any `data-hud-reward` control; returns whether the tap was for the rewards. */
  handleClick(button: HTMLButtonElement, actions: GameActions): boolean {
    const id = button.dataset.hudReward;
    if (id === undefined) return false;
    if (!isRewardId(id)) return true;
    const reward = this.latest.find((entry) => entry.id === id);
    if (!reward) return true;
    const reason = rewardHint(reward);
    if (reason !== null) {
      this.hint.show(button, reason);
      return true;
    }
    actions.activateReward(id);
    return true;
  }

  private build(rewards: readonly Readonly<RewardButtonView>[]): void {
    this.buttons.clear();
    const children: HTMLButtonElement[] = [];
    for (const reward of rewards) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'hud-reward';
      button.dataset.hudReward = reward.id;

      const face = document.createElement('span');
      face.className = 'hud-reward-face';
      const svg = document.createElementNS(SVG_NS, 'svg');
      svg.setAttribute('viewBox', '0 0 48 48');
      svg.setAttribute('class', 'hud-reward-ring');
      svg.setAttribute('aria-hidden', 'true');
      const track = document.createElementNS(SVG_NS, 'circle');
      track.setAttribute('class', 'hud-reward-track');
      const ring = document.createElementNS(SVG_NS, 'circle');
      ring.setAttribute('class', 'hud-reward-progress');
      for (const circle of [track, ring]) {
        circle.setAttribute('cx', '24');
        circle.setAttribute('cy', '24');
        circle.setAttribute('r', String(RING_RADIUS));
      }
      ring.setAttribute('transform', 'rotate(-90 24 24)');
      svg.append(track, ring);
      face.append(svg, createRewardIcon(reward.id));

      const pill = document.createElement('span');
      pill.className = 'hud-reward-pill';
      const coin = createUiIcon('coin');
      coin.classList.add('hud-reward-coin');
      const pillText = document.createElement('span');
      pill.append(coin, pillText);

      button.append(face, pill);
      children.push(button);
      this.buttons.set(reward.id, { button, ring, pillText, coin, state: null, title: '', pillLabel: '', ringPercent: -1 });
    }
    this.root.replaceChildren(...children);
  }

  private write(refs: ButtonRefs, reward: Readonly<RewardButtonView>): void {
    if (refs.state !== reward.state || refs.title !== reward.title) {
      refs.state = reward.state;
      refs.title = reward.title;
      for (const state of STATES) refs.button.classList.toggle(`is-${state}`, state === reward.state);
      refs.button.setAttribute('aria-disabled', String(reward.state !== 'ready'));
      refs.button.setAttribute('aria-label', accessibleLabel(reward));
      refs.coin.classList.toggle('is-shown', reward.state === 'missing-gold');
    }
    const text = rewardPill(reward);
    if (refs.pillLabel !== text) {
      refs.pillLabel = text;
      refs.pillText.textContent = text;
    }
    const percent = Math.round(Math.min(1, Math.max(0, reward.ringFraction)) * 100);
    if (refs.ringPercent !== percent) {
      refs.ringPercent = percent;
      refs.ring.setAttribute('stroke-dasharray', `${(RING_LENGTH * percent) / 100} ${RING_LENGTH}`);
    }
  }
}
