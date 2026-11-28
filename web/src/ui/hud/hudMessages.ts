import { formatSeconds } from './hudFormat.ts';
import type { ActionView, ModeView, ProducerView, RewardButtonView } from './hudView.ts';

/** Why an action cannot be used right now; null when it is available. */
export function actionHint(action: Readonly<ActionView>): string | null {
  switch (action.state) {
    case 'unaffordable':
      return `Faltan ${action.missingGold} de oro para ${action.presentation.fullName}`;
    case 'requirement':
      return action.requirement ? `Construye ${action.requirement.indefiniteName} primero` : null;
    case 'busy':
      return action.requirement ? `Sin ${action.requirement.pluralName} libres` : null;
    case 'available':
    case 'selected':
      return null;
  }
}

/** Why a reward cannot be activated right now; null when it is ready. */
export function rewardHint(reward: Readonly<RewardButtonView>): string | null {
  switch (reward.state) {
    case 'missing-points':
      return `${reward.title}: faltan ${reward.missingPoints} CP`;
    case 'missing-gold':
      return `${reward.title}: faltan ${reward.missingGold} de oro`;
    case 'no-target':
      return `${reward.title}: no hay objetivos`;
    case 'cooldown':
      return `Recarga: ${formatSeconds(reward.remainingSeconds)}`;
    case 'active':
      return `${reward.title} en curso`;
    case 'ready':
      return null;
  }
}

/** The short label under a reward button. */
/** A gold amount that always fits the 52 px reward pill: 40, 950, 1,2k (comma, like `formatGold`). */
function compactAmount(amount: number): string {
  if (amount < 1000) return String(amount);
  return `${(amount / 1000).toFixed(1).replace(/\.0$/, '').replace('.', ',')}k`;
}

export function rewardPill(reward: Readonly<RewardButtonView>): string {
  switch (reward.state) {
    case 'missing-points':
      return `${reward.pointsCost - reward.missingPoints}/${reward.pointsCost} CP`;
    case 'missing-gold':
      return `−${compactAmount(reward.missingGold)}`;
    case 'no-target':
      return 'sin objetivo';
    case 'cooldown':
    case 'active':
      return formatSeconds(reward.remainingSeconds);
    case 'ready':
      return 'LISTO';
  }
}

/** What the action bar says while a mode is active. */
export function modeText(mode: Readonly<ModeView>): string {
  switch (mode.kind) {
    case 'none':
      return '';
    case 'placing':
      return 'Toca un lugar libre';
    case 'selling':
      return 'Toca una estructura tuya';
    case 'confirmingSale':
      return `${mode.structure.shortName} · +${mode.refund} de oro`;
  }
}

/** The "Barracas 1/2 libres" line above the army group. */
export function producerChip(producer: Readonly<ProducerView>): string {
  if (producer.total === 0) return `Sin ${producer.producer.fullName}`;
  return `${producer.producer.pluralName} ${producer.free}/${producer.total} libres`;
}
