// The composer's tooltip: one small label in the shadow root for
// the composer's icon buttons and chips. It shows the label, the shortcut
// keys and a second line with more words, from the element's data-tip,
// data-tip-keys and data-tip-more. It shows on hover after a moment, and at
// once on keyboard focus. Every button keeps its own aria-label; while the
// tooltip shows, the button's aria-describedby points at it, so a screen
// reader also hears the more words.

import { h } from "./dom.ts";

/** The tooltip's id, for aria-describedby. */
export const ICON_TIP_ID = "os-icontip";

/** How long the pointer rests on a button before the tooltip shows, in milliseconds. */
export const ICON_TIP_DELAY = 250;

/** The space between the tooltip and its button, and between it and the viewport's edge. */
const GAP = 8;

const anchorOf = (t: EventTarget | null): HTMLElement | null =>
  t instanceof Element ? t.closest<HTMLElement>("[data-tip]") : null;

export class IconTip {
  readonly el: HTMLElement;
  /** The element the tooltip shows for, or null. */
  private at: HTMLElement | null = null;
  private timer = 0;

  /** `root` holds the buttons; it gets the event listeners. */
  constructor(private readonly root: HTMLElement) {
    this.el = h("div", { class: "icontip", id: ICON_TIP_ID, role: "tooltip", hidden: true, "data-icontip": "" });
    root.addEventListener("pointerover", (e) => {
      const a = anchorOf(e.target);
      if (!a) return this.hide();
      if (a === this.at) return;
      // Moving from one button to the next while a tooltip shows: no wait.
      if (this.at) this.show(a);
      else this.soon(a);
    });
    root.addEventListener("pointerout", (e) => {
      const to = anchorOf((e as PointerEvent).relatedTarget);
      if (!to) this.hide();
    });
    root.addEventListener("focusin", (e) => {
      const a = anchorOf(e.target);
      if (a?.matches(":focus-visible")) this.show(a);
    });
    root.addEventListener("focusout", (e) => {
      if (e.target === this.at) this.hide();
    });
    root.addEventListener("pointerdown", () => this.hide());
  }

  private soon(a: HTMLElement) {
    clearTimeout(this.timer);
    this.timer = window.setTimeout(() => {
      const now = this.current(a);
      if (now) this.show(now);
    }, ICON_TIP_DELAY);
  }

  /** The element itself, or the one a render put in its place (by data-tip-key), or null. */
  private current(a: HTMLElement): HTMLElement | null {
    if (a.isConnected) return a;
    const key = a.dataset.tipKey;
    return key ? this.root.querySelector<HTMLElement>(`[data-tip-key="${key}"]`) : null;
  }

  /** Shows the tooltip for an element, above it, or below it when there is no room above. */
  show(a: HTMLElement) {
    clearTimeout(this.timer);
    if (this.at && this.at !== a) this.at.removeAttribute("aria-describedby");
    this.at = a;
    const keys = (a.dataset.tipKeys ?? "").split(" ").filter(Boolean);
    const more = a.dataset.tipMore;
    this.el.replaceChildren(h("span", { class: "tl" }, a.dataset.tip ?? ""), ...keys.map((k) => h("kbd", null, k)));
    if (more) this.el.append(h("span", { class: "tm" }, more));
    if (more) a.setAttribute("aria-describedby", ICON_TIP_ID);
    this.el.hidden = false;
    this.place();
  }

  private place() {
    const a = this.at;
    if (!a) return;
    const r = a.getBoundingClientRect();
    const w = this.el.offsetWidth;
    const hgt = this.el.offsetHeight;
    let top = r.top - GAP - hgt;
    if (top < GAP) top = r.bottom + GAP;
    // The window that shows the tooltip: in the side-by-side page, the studio's, not the app's frame.
    const vw = this.el.ownerDocument.defaultView?.innerWidth ?? innerWidth;
    const left = Math.max(GAP, Math.min(r.left + r.width / 2 - w / 2, vw - w - GAP));
    this.el.style.left = `${left}px`;
    this.el.style.top = `${top}px`;
  }

  hide() {
    clearTimeout(this.timer);
    this.at?.removeAttribute("aria-describedby");
    this.at = null;
    this.el.hidden = true;
  }

  /**
   * After a render: the button stays and its words may change, or a new
   * button takes its place. The tooltip shows the words of the button that
   * is there now (by data-tip-key), or hides when there is none.
   */
  refresh() {
    const a = this.at;
    if (!a) return;
    const next = this.current(a);
    if (next) this.show(next);
    else this.hide();
  }
}
