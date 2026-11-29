// The question card (T-023): a small yes-or-no card in the overlay's own
// style, in place of the browser's confirm dialog. It asks before the
// overlay shows a stale take. It sits next to the control that asked, or in
// the middle of the panel when that control is in the panel. The focus
// moves into the card, and back to the control after the answer.
//
// Keys: Escape cancels. Enter answers with the focused button only: on the
// yes button it confirms, on Cancel it cancels. Tab moves between the two
// buttons. A press outside the card cancels.

import type { Box, Viewport } from "./dock.ts";
import { h } from "./dom.ts";
import { BAR_GAP } from "./frames.ts";
import { quickSpot } from "./quick.ts";

/** The card's width, in pixels, when the viewport has room. */
export const QUESTION_W = 300;

/** The attributes that name a control again after a render puts a new element in its place. */
const KEYS = ["data-fkey", "data-mkey"] as const;

/**
 * Where the card sits: in the middle of the panel when the control is in
 * the panel; else next to the control, as the quick chat sits next to its
 * element; else in the middle of the viewport. It stays inside the viewport.
 */
export function questionSpot(
  control: Box | null,
  panel: Box | null,
  size: { w: number; h: number },
  v: Viewport,
): { left: number; top: number; side: "below" | "above" | "right" | "left" | "inside" | "center" } {
  const g = BAR_GAP;
  const clampX = (x: number) => Math.max(g, Math.min(x, v.w - size.w - g));
  const clampY = (y: number) => Math.max(g, Math.min(y, v.h - size.h - g));
  if (panel) {
    return {
      left: clampX(panel.left + (panel.width - size.w) / 2),
      top: clampY(panel.top + (panel.height - size.h) / 2),
      side: "center",
    };
  }
  if (control) return quickSpot(control, size, v);
  return { left: clampX((v.w - size.w) / 2), top: clampY((v.h - size.h) / 2), side: "center" };
}

/** One question: a short name for screen readers, its text, and the label of the yes button. */
export interface Ask {
  label: string;
  text: string;
  yes: string;
}

export class Question {
  /** Holds the card while a question is open; empty otherwise. It lives across the overlay's renders. */
  readonly el: HTMLElement;
  /** The control that the person pressed or typed in last, inside the overlay. */
  private last: Element | null = null;
  private open: {
    card: HTMLElement;
    yes: HTMLButtonElement;
    no: HTMLButtonElement;
    answer: (yes: boolean) => void;
    /** The control that asked, and the key that finds it again after a render. */
    from: Element | null;
    key: { attr: string; value: string } | null;
    /** The boxes of the control and of the panel when the card last found them. */
    at: { control: Box | null; panel: Box | null };
  } | null = null;
  /** The control to focus after the answer, kept for a late refocus. */
  private back: { from: Element | null; key: { attr: string; value: string } | null } | null = null;

  constructor(
    private readonly shadow: ShadowRoot,
    private readonly viewport: () => Viewport,
  ) {
    this.el = h("div", { "data-questionbox": "" });
    // Remember the control that the person used last: it is the one that asks.
    const note = (e: Event) => {
      const t = e.composedPath()[0];
      if (t instanceof Element && !this.el.contains(t)) this.last = t.closest("button, [tabindex], a, input") ?? t;
    };
    shadow.addEventListener("pointerdown", note, true);
    shadow.addEventListener("keydown", note, true);
  }

  /** True while a question waits for an answer. */
  get asking(): boolean {
    return this.open !== null;
  }

  /**
   * Asks the person a yes-or-no question in a card. Resolves true for the
   * yes button, false for Cancel, Escape or a press outside the card. A
   * new question cancels the one before it.
   */
  ask(q: Ask): Promise<boolean> {
    this.close(false);
    const from = this.control();
    const key = keyOf(from);
    return new Promise<boolean>((resolve) => {
      const id = "os-question-text";
      const no = h(
        "button",
        { class: "btn ghost", type: "button", "data-question-no": "", on: { click: () => this.close(false) } },
        "Cancel",
      );
      const yes = h(
        "button",
        { class: "btn primary", type: "button", "data-question-yes": "", on: { click: () => this.close(true) } },
        q.yes,
      );
      const card = h(
        "div",
        {
          class: "question",
          role: "alertdialog",
          "aria-modal": "false",
          "aria-label": q.label,
          "aria-describedby": id,
          "data-question": "",
        },
        h("p", { class: "text", id }, q.text),
        h("div", { class: "buttons" }, h("span", { class: "grow" }), no, yes),
      );
      this.open = { card, yes, no, answer: resolve, from, key, at: { control: null, panel: null } };
      this.el.replaceChildren(card);
      this.place();
      addEventListener("pointerdown", this.onOutside, true);
      yes.focus({ preventScroll: true });
    });
  }

  /** Ends the open question with an answer, and puts the focus back on the control that asked. */
  close(yes: boolean) {
    const q = this.open;
    if (!q) return;
    this.open = null;
    removeEventListener("pointerdown", this.onOutside, true);
    this.el.replaceChildren();
    this.back = { from: q.from, key: q.key };
    this.refocus();
    q.answer(yes);
  }

  /**
   * Puts the focus back on the control that asked the last question. A
   * render may have put a new element in its place: the control's key
   * finds that one. Does nothing when the control is gone.
   */
  refocus() {
    const b = this.back;
    if (!b) return;
    let el: Element | null = b.from?.isConnected ? b.from : null;
    if (!el && b.key) {
      el =
        [...this.shadow.querySelectorAll(`[${b.key.attr}]`)].find(
          (x) => x.getAttribute(b.key!.attr) === b.key!.value,
        ) ?? null;
    }
    if (el instanceof HTMLElement) el.focus({ preventScroll: true });
  }

  /**
   * A key press while a question is open. Returns true when the card used
   * the key: the overlay then stops it.
   */
  key(e: KeyboardEvent): boolean {
    const q = this.open;
    if (!q) return false;
    const target = e.composedPath()[0];
    if (e.key === "Escape") {
      this.close(false);
      return true;
    }
    if (e.key === "Enter") {
      // A held Enter that pressed the control which asked does not answer.
      if (e.repeat) return true;
      if (target === q.yes) this.close(true);
      else if (target === q.no) this.close(false);
      return true;
    }
    if (e.key === "Tab") {
      // The focus stays in the card while it asks.
      (target === q.yes ? q.no : q.yes).focus({ preventScroll: true });
      return true;
    }
    return false;
  }

  /**
   * Puts the card next to the control that asked, or in the middle of the
   * panel. When a render has put a new element in the control's place, the
   * card stays where it was.
   */
  place() {
    const q = this.open;
    if (!q) return;
    const v = this.viewport();
    const w = Math.max(200, Math.min(QUESTION_W, v.w - BAR_GAP * 2));
    q.card.style.width = `${w}px`;
    if (q.from?.isConnected) {
      const panelEl = q.from.closest(".panel");
      const r = q.from.getBoundingClientRect();
      q.at = {
        control: r.width > 0 || r.height > 0 ? box(r, 4) : null,
        panel: panelEl ? box(panelEl.getBoundingClientRect()) : null,
      };
    }
    const spot = questionSpot(q.at.control, q.at.panel, { w, h: q.card.offsetHeight || 110 }, v);
    q.card.style.left = `${spot.left}px`;
    q.card.style.top = `${spot.top}px`;
    q.card.dataset.side = spot.side;
  }

  /**
   * The control that asks: the one the person pressed or typed in last.
   * A press on a button does not focus it in every browser, so the focus
   * is only the fallback.
   */
  private control(): Element | null {
    return this.last?.isConnected ? this.last : this.shadow.activeElement;
  }

  private readonly onOutside = (e: Event) => {
    if (this.open && !e.composedPath().includes(this.open.card)) this.close(false);
  };
}

/** The attribute that finds a control again after a render, or null. */
function keyOf(el: Element | null): { attr: string; value: string } | null {
  for (const attr of KEYS) {
    const value = el?.getAttribute(attr);
    if (value) return { attr, value };
  }
  return null;
}

const box = (r: DOMRect, pad = 0): Box => ({
  left: r.left - pad,
  top: r.top - pad,
  width: r.width + pad * 2,
  height: r.height + pad * 2,
});
