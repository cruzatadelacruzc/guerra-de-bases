/** How long a reason stays on screen. */
const HINT_VISIBLE_MS = 1900;
const HINT_GAP = 8;

/** A short reason anchored to the control that was tapped (§5.9); never at the centre of the field. */
export class ActionHint {
  private readonly root: HTMLElement;
  private timer: number | undefined;

  constructor(root: HTMLElement) {
    this.root = root;
    root.classList.add('hud-hint');
    root.setAttribute('role', 'status');
    root.setAttribute('aria-live', 'polite');
    root.hidden = true;
  }

  show(anchor: HTMLElement, message: string): void {
    if (this.timer !== undefined) window.clearTimeout(this.timer);
    const { root } = this;
    root.textContent = message;
    root.hidden = false;

    const anchorBox = anchor.getBoundingClientRect();
    const hintBox = root.getBoundingClientRect();
    const maxLeft = Math.max(HINT_GAP, window.innerWidth - hintBox.width - HINT_GAP);
    const left = Math.min(maxLeft, Math.max(HINT_GAP, anchorBox.left + anchorBox.width / 2 - hintBox.width / 2));
    const above = anchorBox.top - hintBox.height - HINT_GAP;
    const top = above >= HINT_GAP ? above : anchorBox.bottom + HINT_GAP;
    root.style.left = `${Math.round(left)}px`;
    root.style.top = `${Math.round(top)}px`;

    this.timer = window.setTimeout(() => this.hide(), HINT_VISIBLE_MS);
  }

  hide(): void {
    if (this.timer !== undefined) window.clearTimeout(this.timer);
    this.timer = undefined;
    this.root.hidden = true;
  }
}
