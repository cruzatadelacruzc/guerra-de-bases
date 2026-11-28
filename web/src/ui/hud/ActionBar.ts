import type { GameActions } from '../contracts.ts';
import { createUiIcon } from '../uiIcons.ts';
import { ACTION_GROUP_ICON, ACTION_GROUP_LABEL, ACTION_GROUP_ORDER } from './actionCatalog.ts';
import type { ActionGroup } from './actionCatalog.ts';
import { fixedBarWidth, layoutActionBar } from './actionBarLayout.ts';
import type { ActionBarLayout } from './actionBarLayout.ts';
import type { ActionHint } from './ActionHint.ts';
import { formatSeconds } from './hudFormat.ts';
import { actionHint, modeText, producerChip } from './hudMessages.ts';
import type { ActionState, ActionView, HudView, ModeView, ProducerView } from './hudView.ts';

const STATE_CLASSES: readonly (readonly [ActionState, string])[] = [
  ['unaffordable', 'is-unaffordable'],
  ['requirement', 'is-requirement'],
  ['busy', 'is-busy'],
  ['selected', 'is-selected']
];

interface TileRefs {
  readonly button: HTMLButtonElement;
  readonly costText: HTMLElement;
  readonly fill: HTMLElement | null;
  readonly badge: HTMLElement | null;
  state: ActionState | null;
  cost: number;
  progress: number;
  orders: number;
}

interface ChipRefs {
  readonly element: HTMLElement;
  readonly producer: Readonly<ProducerView>;
  total: number;
  free: number;
}

function isGroup(value: string): value is ActionGroup {
  return (ACTION_GROUP_ORDER as readonly string[]).includes(value);
}

/** Slide-in time when the bar regroups; short enough to never get in the way of a tap. */
const BAR_MOTION_MS = 220;
const BAR_MOTION_EASING = 'cubic-bezier(0.2, 0.8, 0.2, 1)';

/** Identity of a bar control across rebuilds, or null if it is not one that glides. */
function controlKey(control: HTMLElement): string | null {
  if (control.dataset.hudAction !== undefined) return `a:${control.dataset.hudAction}`;
  if (control.dataset.hudGroup !== undefined) return `g:${control.dataset.hudGroup}`;
  if (control.dataset.hudSell !== undefined) return 's';
  return null;
}

function element<Tag extends keyof HTMLElementTagNameMap>(
  tag: Tag,
  className: string
): HTMLElementTagNameMap[Tag] {
  const node = document.createElement(tag);
  node.className = className;
  return node;
}

function labelledButton(className: string, label: string): HTMLButtonElement {
  const button = element('button', className);
  button.type = 'button';
  button.setAttribute('aria-label', label);
  return button;
}

function sameGroups(a: readonly ActionGroup[], b: readonly ActionGroup[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

/**
 * The bottom action bar (§5.3, §5.4): build and army groups that fold to fit, a fixed Vender
 * tile, and a mode line that replaces them while placing or selling. The DOM is rebuilt only when
 * the mode, the visible groups or the number of actions change; every frame only writes the
 * values that changed.
 */
export class ActionBar {
  private readonly root: HTMLElement;
  private readonly hint: ActionHint;
  private readonly counts: Record<ActionGroup, number> = { build: 0, army: 0 };
  private readonly tiles = new Map<string, TileRefs>();
  private readonly chips: ChipRefs[] = [];
  private view: Readonly<HudView> | null = null;
  private open: ActionGroup = 'build';
  private available = 0;
  private layoutDirty = true;
  private layout: ActionBarLayout = { expanded: [], scrollOpenGroup: false };
  private builtBar = false;
  private builtMode: ModeView | null = null;
  private builtOpen: ActionGroup = 'build';
  private builtCount = -1;
  private scrollRow: HTMLElement | null = null;
  private moreCue: HTMLElement | null = null;

  constructor(root: HTMLElement, hint: ActionHint) {
    this.root = root;
    this.hint = hint;
    root.classList.add('hud-bar');
    root.setAttribute('role', 'toolbar');
    root.setAttribute('aria-label', 'Acciones');
    if (typeof ResizeObserver !== 'undefined') {
      // Only stores the width; the layout is evaluated by the next render.
      new ResizeObserver((entries) => {
        const entry = entries[entries.length - 1];
        if (!entry) return;
        const width = Math.floor(entry.contentRect.width);
        if (width === this.available) return;
        this.available = width;
        this.layoutDirty = true;
      }).observe(root);
    }
  }

  /** New match: Construir is the open group again and nothing is remembered. */
  reset(): void {
    this.open = 'build';
    this.view = null;
    this.layoutDirty = true;
    this.builtBar = false;
    this.builtMode = null;
    this.builtCount = -1;
    this.hint.hide();
  }

  render(view: Readonly<HudView>): void {
    this.view = view;
    const { mode } = view;
    if (mode.kind !== 'none') {
      if (this.builtMode !== mode) this.buildMode(mode);
      return;
    }
    if (this.builtMode !== null) {
      this.builtMode = null;
      this.builtBar = false;
      this.layoutDirty = true;
    }
    if (this.builtCount !== view.actions.length) this.layoutDirty = true;
    if (this.layoutDirty) this.evaluateLayout(view);
    if (!this.builtBar) this.buildBar(view);
    this.updateTiles(view);
    this.updateChips();
  }

  /** Handles a tap on any `data-hud-*` control; returns whether the tap was for the bar. */
  handleClick(button: HTMLButtonElement, actions: GameActions): boolean {
    const key = button.dataset.hudAction;
    if (key !== undefined) {
      this.pressAction(button, key, actions);
      return true;
    }
    const group = button.dataset.hudGroup;
    if (group !== undefined) {
      if (isGroup(group)) this.openGroup(group);
      return true;
    }
    if (button.dataset.hudSell !== undefined) {
      actions.toggleSellMode();
      return true;
    }
    const mode = button.dataset.hudMode;
    if (mode === 'cancel') {
      actions.cancelMode();
      return true;
    }
    if (mode === 'confirm-sale') {
      actions.confirmSale();
      return true;
    }
    return false;
  }

  private pressAction(button: HTMLButtonElement, key: string, actions: GameActions): void {
    const action = this.view?.actions.find((entry) => entry.key === key);
    if (!action) return;
    const reason = actionHint(action);
    if (reason !== null) {
      this.hint.show(button, reason);
      return;
    }
    this.openGroup(action.presentation.group);
    if (action.presentation.kind === 'structure') actions.selectBuilding(action.presentation.id);
    else actions.trainUnit(action.presentation.id);
  }

  private openGroup(group: ActionGroup): void {
    if (this.open === group) return;
    this.open = group;
    this.layoutDirty = true;
  }

  private evaluateLayout(view: Readonly<HudView>): void {
    this.layoutDirty = false;
    for (const group of ACTION_GROUP_ORDER) this.counts[group] = 0;
    for (const action of view.actions) this.counts[action.presentation.group]++;
    let present = 0;
    for (const group of ACTION_GROUP_ORDER) if (this.counts[group] > 0) present++;
    const next = layoutActionBar(this.available, this.counts, fixedBarWidth(present), this.open);
    const unchanged = this.builtBar
      && this.builtCount === view.actions.length
      && this.builtOpen === this.open
      && this.layout.scrollOpenGroup === next.scrollOpenGroup
      && sameGroups(this.layout.expanded, next.expanded);
    this.layout = next;
    if (!unchanged) this.builtBar = false;
  }

  private buildBar(view: Readonly<HudView>): void {
    this.builtBar = true;
    this.builtOpen = this.open;
    this.builtCount = view.actions.length;
    this.tiles.clear();
    this.chips.length = 0;
    this.scrollRow = null;
    this.moreCue = null;

    const children: HTMLElement[] = [];
    const present = ACTION_GROUP_ORDER.filter((group) => this.counts[group] > 0);
    // With every group open there is nothing to fold, so no category icon at all and a rule between groups.
    const everythingOpen = present.every((group) => this.layout.expanded.includes(group));
    for (const group of present) {
      const expanded = this.layout.expanded.includes(group);
      const scrolls = expanded && this.layout.scrollOpenGroup;
      const divided = everythingOpen && group !== present[0];
      const groupElement = element(
        'div',
        `hud-group hud-group-${group}${expanded ? ' is-expanded' : ''}${scrolls ? ' is-scroll' : ''}${divided ? ' has-divider' : ''}`
      );
      groupElement.setAttribute('role', 'group');
      groupElement.setAttribute('aria-label', ACTION_GROUP_LABEL[group]);
      // A category icon only for a group that is not open: inside the open one you are already there.
      if (!expanded) {
        const category = labelledButton('hud-cat', ACTION_GROUP_LABEL[group]);
        category.dataset.hudGroup = group;
        category.setAttribute('aria-expanded', 'false');
        category.append(createUiIcon(ACTION_GROUP_ICON[group]));
        groupElement.append(category);
      }

      if (expanded) {
        const row = element('div', 'hud-tiles');
        for (const action of view.actions) {
          if (action.presentation.group === group) row.append(this.createTile(action));
        }
        groupElement.append(row);
        if (scrolls) {
          const cue = element('span', 'hud-more');
          cue.setAttribute('aria-hidden', 'true');
          groupElement.append(cue);
          this.scrollRow = row;
          this.moreCue = cue;
          row.addEventListener('scroll', () => this.updateScrollCue(), { passive: true });
        }
        if (group === 'army') this.appendChips(groupElement, view.producers);
      }
      children.push(groupElement);
    }

    const sell = labelledButton('hud-tile hud-sell', 'Vender estructura');
    sell.dataset.hudSell = '';
    const sellName = element('span', 'hud-tile-name');
    sellName.textContent = 'VENDER';
    sell.append(createUiIcon('sell'), sellName);

    children.push(element('span', 'hud-spacer'), sell);
    this.root.classList.remove('is-mode');
    const before = this.captureRects();
    this.root.replaceChildren(...children);
    this.animateFrom(before);
    if (this.scrollRow) requestAnimationFrame(() => this.updateScrollCue());
  }

  /** Positions of the bar's controls before a rebuild, so they can glide to their new place. */
  private captureRects(): Map<string, DOMRect> {
    const rects = new Map<string, DOMRect>();
    if (typeof this.root.animate !== 'function') return rects;
    for (const control of this.root.querySelectorAll<HTMLElement>('[data-hud-action],[data-hud-group],[data-hud-sell]')) {
      const key = controlKey(control);
      if (key === null) continue;
      const rect = control.getBoundingClientRect();
      if (rect.width > 0) rects.set(key, rect);
    }
    return rects;
  }

  /**
   * FLIP: every control that already existed slides from where it was to where it is now; new ones
   * rise and fade in. Runs only when the bar is rebuilt (mode, group or layout change), never per frame.
   */
  private animateFrom(before: ReadonlyMap<string, DOMRect>): void {
    if (typeof this.root.animate !== 'function') return;
    if (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    for (const control of this.root.querySelectorAll<HTMLElement>('[data-hud-action],[data-hud-group],[data-hud-sell]')) {
      const key = controlKey(control);
      if (key === null) continue;
      const old = before.get(key);
      if (old) {
        const now = control.getBoundingClientRect();
        const dx = old.left - now.left;
        const dy = old.top - now.top;
        if (Math.abs(dx) < 1 && Math.abs(dy) < 1) continue;
        control.animate(
          [{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'translate(0, 0)' }],
          { duration: BAR_MOTION_MS, easing: BAR_MOTION_EASING }
        );
      } else {
        control.animate(
          [{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'translateY(0)' }],
          { duration: BAR_MOTION_MS, easing: BAR_MOTION_EASING }
        );
      }
    }
  }

  private appendChips(groupElement: HTMLElement, producers: readonly ProducerView[]): void {
    const holder = element('span', 'hud-chips');
    for (const producer of producers) {
      const chip = element('span', 'hud-chip');
      chip.textContent = producerChip(producer);
      holder.append(chip);
      this.chips.push({ element: chip, producer, total: producer.total, free: producer.free });
    }
    groupElement.append(holder);
  }

  private createTile(action: Readonly<ActionView>): HTMLButtonElement {
    const { presentation } = action;
    const button = labelledButton('hud-tile', presentation.fullName);
    button.dataset.hudAction = action.key;

    const top = element('span', 'hud-tile-top');
    top.append(createUiIcon(presentation.icon));
    if (action.productionSeconds !== null) {
      const time = element('span', 'hud-tile-time');
      time.textContent = formatSeconds(action.productionSeconds);
      top.append(time);
    }
    const name = element('span', 'hud-tile-name');
    name.textContent = presentation.shortName;
    const cost = element('span', 'hud-tile-cost');
    const lock = createUiIcon('lock');
    lock.classList.add('hud-lock');
    const costText = element('span', 'hud-cost-text');
    cost.append(lock, costText);
    button.append(top, name, cost);

    let fill: HTMLElement | null = null;
    let badge: HTMLElement | null = null;
    if (presentation.kind === 'unit') {
      const progress = element('span', 'hud-progress');
      fill = element('span', 'hud-progress-fill');
      progress.append(fill);
      badge = element('span', 'hud-badge');
      badge.hidden = true;
      button.append(progress, badge);
    }
    this.tiles.set(action.key, { button, costText, fill, badge, state: null, cost: -1, progress: -1, orders: -1 });
    return button;
  }

  private updateTiles(view: Readonly<HudView>): void {
    for (const action of view.actions) {
      const tile = this.tiles.get(action.key);
      if (!tile) continue;
      if (tile.state !== action.state || tile.cost !== action.cost) {
        this.writeState(tile, action);
      }
      if (tile.fill && tile.progress !== action.progressPercent) {
        tile.progress = action.progressPercent;
        tile.fill.style.width = `${action.progressPercent}%`;
      }
      if (tile.badge && tile.orders !== action.orders) {
        tile.orders = action.orders;
        tile.badge.hidden = action.orders === 0;
        tile.badge.textContent = String(action.orders);
        tile.button.classList.toggle('has-orders', action.orders > 0);
      }
    }
  }

  private writeState(tile: TileRefs, action: Readonly<ActionView>): void {
    tile.state = action.state;
    tile.cost = action.cost;
    const { button } = tile;
    for (const [state, className] of STATE_CLASSES) button.classList.toggle(className, action.state === state);
    const blocked = action.state === 'unaffordable' || action.state === 'requirement' || action.state === 'busy';
    button.setAttribute('aria-disabled', String(blocked));
    if (action.presentation.kind === 'structure') button.setAttribute('aria-pressed', String(action.state === 'selected'));
    tile.costText.textContent = action.state === 'requirement' && action.requirement
      ? action.requirement.shortName
      : String(action.cost);
    const { fullName } = action.presentation;
    switch (action.state) {
      case 'unaffordable':
        button.setAttribute('aria-label', `${fullName}, ${action.cost} de oro, sin oro suficiente`);
        break;
      case 'requirement':
        button.setAttribute('aria-label', `${fullName}, requiere ${action.requirement?.fullName ?? 'un edificio'}`);
        break;
      case 'busy':
        button.setAttribute('aria-label', `${fullName}, ${action.requirement?.pluralName ?? 'edificios'} ocupadas`);
        break;
      default:
        button.setAttribute('aria-label', `${fullName}, ${action.cost} de oro`);
    }
  }

  private updateChips(): void {
    for (const chip of this.chips) {
      if (chip.total === chip.producer.total && chip.free === chip.producer.free) continue;
      chip.total = chip.producer.total;
      chip.free = chip.producer.free;
      chip.element.textContent = producerChip(chip.producer);
    }
  }

  /** Shows how many tiles of the scrolling group are hidden beyond its right edge. */
  private updateScrollCue(): void {
    const row = this.scrollRow;
    const cue = this.moreCue;
    if (!row || !cue) return;
    const visibleEnd = row.getBoundingClientRect().right + 1;
    let hidden = 0;
    for (const child of row.children) {
      if (child.getBoundingClientRect().right > visibleEnd) hidden++;
    }
    cue.hidden = hidden === 0;
    cue.textContent = `+${hidden}`;
  }

  private buildMode(mode: Exclude<ModeView, { kind: 'none' }>): void {
    this.builtMode = mode;
    this.builtBar = false;
    this.tiles.clear();
    this.chips.length = 0;
    this.scrollRow = null;
    this.moreCue = null;

    const line = element('div', 'hud-mode');
    const icon = createUiIcon(mode.kind === 'placing' ? mode.structure.icon : 'sell');
    const text = element('span', 'hud-mode-text');
    text.setAttribute('role', 'status');
    const name = mode.kind === 'selling' ? null : mode.structure.shortName;
    this.writeModeText(text, modeText(mode), name);
    // The icon and the ghost on the map say which structure; a screen reader still gets the full sentence.
    if (mode.kind === 'placing') text.setAttribute('aria-label', `Colocando ${mode.structure.shortName}. ${modeText(mode)}`);
    line.append(icon, text);

    if (mode.kind === 'confirmingSale') {
      const confirm = labelledButton('hud-confirm', `Vender ${mode.structure.shortName} por ${mode.refund} de oro`);
      confirm.dataset.hudMode = 'confirm-sale';
      confirm.textContent = 'VENDER';
      line.append(confirm);
    }
    const cancel = labelledButton('hud-cancel', 'Cancelar');
    cancel.dataset.hudMode = 'cancel';
    const cancelLabel = element('span', 'hud-cancel-label');
    cancelLabel.textContent = 'Cancelar';
    cancel.append(createUiIcon('cross'), cancelLabel);
    line.append(cancel);

    this.root.classList.add('is-mode');
    this.root.replaceChildren(line);
  }

  /** The structure name shortens before the instruction does (§5.4). */
  private writeModeText(target: HTMLElement, text: string, name: string | null): void {
    const index = name === null ? -1 : text.indexOf(name);
    if (name === null || index < 0) {
      target.textContent = text;
      return;
    }
    const before = element('span', 'hud-mode-fixed');
    before.textContent = text.slice(0, index);
    const shortened = element('span', 'hud-mode-name');
    shortened.textContent = name;
    const after = element('span', 'hud-mode-fixed');
    after.textContent = text.slice(index + name.length);
    target.replaceChildren(before, shortened, after);
  }
}
