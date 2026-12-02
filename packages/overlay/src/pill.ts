// The toast as a pill that grows out of the dock (T-037; the mock "Morph"
// in design/mocks/toast-from-logo.html). The round dock stretches into a
// pill with the logo at its end, and the words fade in once the pill has
// room. When the toast goes, the words fade out and the pill folds back
// into the dock.
//
// The pill lies under the dock and starts as the dock's own circle. So the
// logo, its pulse, the badge and the dock's place never move: while the
// pill shows, the dock only drops its circle (styles.ts, `.mover[data-pill]`),
// and a click on the logo is a click on the dock.

import type { DockAnchor } from "@onsite/core";
import { type Box, DOCK, dockBox, pillBox, pillSide, type Viewport } from "./dock.ts";
import { h, KEY, morphChildren, reducedMotion } from "./dom.ts";
import { EASE, MOTION } from "./styles.ts";

/** The space above and below the words when they take two lines, in pixels. */
const PAD = 8;
/** The pill's border, in pixels: the dock's own. */
const BORDER = 1;
/** The pill's width with room for words of this width: the words sit beside the dock, inside the pill's border. */
const pillWidth = (words: number) => words + DOCK + BORDER;

/** What the pill plays at its next layout: it grows out of the dock, or takes new words. */
type Play = "grow" | "words" | "";

interface Size {
  width: number;
  height: number;
  top: number;
}

const frame = (s: Size): Keyframe => ({ width: `${s.width}px`, height: `${s.height}px`, top: `${s.top}px` });

export interface PillHooks {
  /**
   * The pointer or the focus came onto the pill, or left it. The toast
   * stays while either is on it. The pill tells the focus; the overlay
   * watches the pointer on the pill and the dock as one shape.
   */
  hold(kind: "pointer" | "focus", on: boolean): void;
  /** The pill goes with the focus in it: the focus goes to the dock. */
  refocus(): void;
}

export class DockPill {
  /** The pill while it grows, shows or folds; null while the dock is round. */
  el: HTMLElement | null = null;
  /** The key of the words in the pill: each toast has its own. */
  private key: string | null = null;
  private play: Play = "";
  /** The pill folds back into the dock: its toast went. */
  private folding = false;
  /** The layout that the pill has now. It lays out again when the anchor, the viewport, the panel or the words change. */
  private laid = "";
  /** The dock's top edge at the last layout: the pill folds back to it. */
  private dockTop = 0;
  private timer = 0;
  private anims: Animation[] = [];

  constructor(
    private readonly mover: HTMLElement,
    private readonly hooks: PillHooks,
  ) {}

  /** True while the pill grows, shows or folds. */
  get shows(): boolean {
    return this.el !== null;
  }

  /**
   * Takes the toast's words that show now (views.ts, renderToast), or null
   * when no toast shows. Returns the pill to draw under the dock, or null.
   * A toast grows a new pill, or gives its words to the pill that shows: the
   * pill then grows or shrinks to them, and does not fold. With no toast,
   * the pill folds. The layout and the motion follow in place().
   */
  sync(words: HTMLElement | null): HTMLElement | null {
    if (!words) {
      if (this.el && !this.folding) this.fold();
      return this.el;
    }
    const key = words.getAttribute(KEY);
    if (!this.el) {
      // One element from the growth to the end of the fold. Its key keeps it apart from every other child of the mover.
      this.el = h("div", {
        class: "dockpill",
        "data-key": "dockpill",
        "data-dockpill": "",
        on: {
          focusin: () => this.hooks.hold("focus", true),
          focusout: () => this.hooks.hold("focus", false),
        },
      });
      this.play = "grow";
    } else if (key !== this.key || this.folding) {
      if (this.play !== "grow") this.play = "words";
    }
    this.folding = false;
    // The words of one toast never change, so they stay as they are. Code sets their width and their wrap.
    if (key !== this.key || !this.el.firstChild) morphChildren(this.el, [words]);
    this.key = key;
    return this.el;
  }

  /**
   * Lays the pill out at the dock, and plays what waits: the growth out of
   * the dock, or the change to new words. It measures the words on one line
   * first. Words too long for the room wrap to two lines at the widest pill,
   * and the pill grows taller. A folding pill stays as it is.
   */
  place(a: DockAnchor, v: Viewport, panel: Box | null) {
    const el = this.el;
    const words = el?.firstElementChild;
    if (!el || !(words instanceof HTMLElement) || this.folding) return;
    const at = `${a} ${v.w}x${v.h} ${panel ? `${panel.left},${panel.top},${panel.width},${panel.height}` : "-"} ${this.key}`;
    if (at === this.laid && !this.play) return;
    this.laid = at;
    const dock = dockBox(a, v);
    // Where the pill is now, also in the middle of a motion: a change of words starts there.
    const now = this.size();
    this.stop();
    // The side first: the words' padding depends on it, and the measure needs it.
    el.dataset.side = pillSide(a);
    words.removeAttribute("data-wrap");
    words.style.width = "max-content";
    const one = Math.ceil(words.getBoundingClientRect().width);
    let box = pillBox(a, v, pillWidth(one), DOCK, panel);
    let inner = one;
    if (box.width < pillWidth(one)) {
      // Too long for one line: the words wrap at the pill's width, to two lines at most, and then end with "…".
      inner = box.width - DOCK - BORDER;
      words.setAttribute("data-wrap", "");
      words.style.width = `${inner}px`;
      const tall = Math.max(...[...words.children].map((c) => c.getBoundingClientRect().height), 0);
      box = pillBox(a, v, pillWidth(one), Math.ceil(tall) + 2 * (PAD + BORDER), panel);
    }
    words.style.width = `${inner}px`;
    // The pill keeps the dock's end. Set from that end, a change of width moves only the far end.
    el.style.left = box.side === "right" ? `${box.left}px` : "";
    el.style.right = box.side === "left" ? `${v.w - box.left - box.width}px` : "";
    const to = { width: box.width, height: box.height, top: box.top };
    this.set(el, to);
    el.style.opacity = "";
    words.style.opacity = "";
    this.dockTop = dock.top;
    const play = this.play;
    this.play = "";
    if (play === "grow") this.grow({ width: DOCK, height: DOCK, top: dock.top }, to);
    else if (play === "words") this.change(now ?? to, to);
  }

  /** Grows the pill out of the dock: its width, then its words fade in. Under reduced motion it fades in at its width. */
  private grow(from: Size, to: Size) {
    const el = this.el!;
    if (reducedMotion()) {
      // The dock keeps its circle until the pill covers it.
      this.run(el, [{ opacity: 0 }, { opacity: 1 }], MOTION.pillFadeIn);
      this.timer = window.setTimeout(() => this.circle(false), MOTION.pillFadeIn);
      return;
    }
    this.circle(false);
    this.run(el, [frame(from), frame(to)], MOTION.pillGrow);
    const words = el.firstElementChild as HTMLElement;
    this.run(words, [{ opacity: 0 }, { opacity: 1 }], MOTION.pillWords, MOTION.pillWordsAfter);
  }

  /** New words in the pill that shows: it grows or shrinks to them from where it is, and the words fade in. */
  private change(from: Size, to: Size) {
    const el = this.el!;
    this.circle(false);
    if (!reducedMotion()) this.run(el, [frame(from), frame(to)], MOTION.pillGrow);
    this.run(el.firstElementChild as HTMLElement, [{ opacity: 0 }, { opacity: 1 }], MOTION.pillWords);
  }

  /**
   * Folds the pill back into the dock: the words fade out, then the width
   * goes back to the dock's. Under reduced motion the pill fades out at its
   * width. Then the pill goes, and the dock is round again.
   */
  fold() {
    const el = this.el;
    if (!el || this.folding) return;
    const words = el.firstElementChild instanceof HTMLElement ? el.firstElementChild : null;
    const from = this.size();
    const shown = words ? Number(getComputedStyle(words).opacity || 1) : 1;
    this.stop();
    this.folding = true;
    this.laid = "";
    this.play = "";
    if (this.hasFocus()) this.hooks.refocus();
    if (reducedMotion()) {
      this.circle(true);
      el.style.opacity = "0";
      this.run(el, [{ opacity: 1 }, { opacity: 0 }], MOTION.pillFadeOut);
      this.timer = window.setTimeout(() => this.drop(), MOTION.pillFadeOut);
      return;
    }
    const to = { width: DOCK, height: DOCK, top: this.dockTop };
    this.set(el, to);
    if (words) {
      words.style.opacity = "0";
      this.run(words, [{ opacity: Number.isNaN(shown) ? 1 : shown }, { opacity: 0 }], MOTION.pillWordsOut);
    }
    if (from) this.run(el, [frame(from), frame(to)], MOTION.pillFold, MOTION.pillWordsOut);
    // A little after the fold's last frame: the pill is the dock's circle by then.
    this.timer = window.setTimeout(() => this.drop(), MOTION.pillWordsOut + MOTION.pillFold + 40);
  }

  /** Takes the pill away at once, with no motion: the dock is round again. A drag of the dock does this. */
  drop() {
    this.stop();
    const el = this.el;
    if (el && this.hasFocus()) this.hooks.refocus();
    el?.remove();
    this.el = null;
    this.key = null;
    this.play = "";
    this.folding = false;
    this.laid = "";
    this.circle(true);
    // The pointer and the focus cannot leave a pill that is gone.
    if (el) {
      this.hooks.hold("pointer", false);
      this.hooks.hold("focus", false);
    }
  }

  /** Shows or hides the dock's own circle. The dock drops it while the pill covers the dock, and gets it back when the pill goes. */
  private circle(on: boolean) {
    if (this.mover.hasAttribute("data-pill") !== on) return;
    // The circle comes back at once, with no fade: until now the pill's end was the circle.
    const dock = on ? this.mover.querySelector<HTMLElement>(".dock") : null;
    if (dock) dock.style.transition = "none";
    this.mover.toggleAttribute("data-pill", !on);
    if (dock) {
      void dock.offsetWidth;
      dock.style.transition = "";
    }
  }

  /** The pill's box as it shows now, also in the middle of a motion; null before it has a layout. */
  private size(): Size | null {
    const el = this.el;
    if (!el?.style.width) return null;
    const r = el.getBoundingClientRect();
    return r.width > 0 ? { width: r.width, height: r.height, top: r.top } : null;
  }

  private set(el: HTMLElement, s: Size) {
    el.style.width = `${s.width}px`;
    el.style.height = `${s.height}px`;
    el.style.top = `${s.top}px`;
  }

  private hasFocus(): boolean {
    const root = this.el?.getRootNode() as Document | ShadowRoot | undefined;
    const active = root?.activeElement ?? null;
    return Boolean(active && this.el?.contains(active));
  }

  /**
   * Plays a motion. The element's own style holds the end, so the motion
   * goes from `frames[0]` to it; before a delay the first frame holds.
   */
  private run(el: HTMLElement, frames: Keyframe[], duration: number, delay = 0) {
    if (typeof el.animate !== "function") return;
    const a = el.animate(frames, { duration, delay, easing: EASE, fill: "backwards" });
    // A cancel rejects the motion's promise. Nothing waits on it.
    a.finished?.catch(() => undefined);
    this.anims.push(a);
  }

  private stop() {
    clearTimeout(this.timer);
    this.timer = 0;
    for (const a of this.anims) a.cancel();
    this.anims = [];
  }
}
