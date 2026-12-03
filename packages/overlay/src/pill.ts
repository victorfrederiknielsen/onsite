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
import { type Box, DOCK, dockBox, type PillBox, type PillSide, pillBox, pillSides, type Viewport } from "./dock.ts";
import { h, KEY, morphChildren, reducedMotion } from "./dom.ts";
import { EASE, MOTION } from "./styles.ts";

/** The space above and below the words when they take two lines, in pixels. */
const PAD = 8;
/** The pill's border, in pixels: the dock's own. */
const BORDER = 1;
/**
 * The narrowest words, in pixels, that end with "…" to keep the pill off
 * another part (T-045): two lines of about 30 characters. Narrower, the pill
 * shows over the part instead. The whole text stays for screen readers.
 */
const MIN_WORDS = 200;
/** The pill's width with room for words of this width: the words sit beside the dock, inside the pill's border. */
const pillWidth = (words: number) => words + DOCK + BORDER;

/** What the pill plays at its next layout: it grows out of the dock, or takes new words. */
type Play = "grow" | "words" | "";

interface Size {
  width: number;
  height: number;
  top: number;
}

/**
 * The pill's layout on one side of the dock. `rank` says how well the words
 * show there: 0 on one line, 1 on two lines, 2 cut with "…" as they would be
 * with no other part there or at MIN_WORDS or wider, 3 cut narrower.
 */
interface Fit {
  side: PillSide;
  box: PillBox;
  words: number;
  wrap: boolean;
  rank: number;
}

const frame = (s: Size): Keyframe => ({ width: `${s.width}px`, height: `${s.height}px`, top: `${s.top}px` });
const same = (a: Size, b: Size) =>
  Math.abs(a.width - b.width) < 0.5 && Math.abs(a.height - b.height) < 0.5 && Math.abs(a.top - b.top) < 0.5;
const boxKey = (b: Box) => `${Math.round(b.left)},${Math.round(b.top)},${Math.round(b.width)},${Math.round(b.height)}`;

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
  /** The layout that the pill has now. It lays out again when the anchor, the viewport, the panel, the other parts or the words change. */
  private laid = "";
  /** The anchor and the viewport at the last layout: a resize sets a pill at rest at its new box at once. */
  private view = "";
  /** The side that the pill grows to. It keeps it from the growth to the fold, so it never jumps across the dock. */
  private side: PillSide | null = null;
  /** The box that the pill has, or goes to, at the end of its motion. */
  private to: Size | null = null;
  /** The dock's top edge at the last layout: the pill folds back to it. */
  private dockTop = 0;
  private timer = 0;
  private anims: Animation[] = [];
  /** The motion of the pill's box, while it plays: a change of the layout aims it at the new box. */
  private boxAnim: Animation | null = null;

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
   *
   * The pill keeps off `parts` (T-045): it stops short of them, and its
   * words wrap. A dock at the centre grows to the side where the words show
   * best. Where no side keeps the words whole or at MIN_WORDS, the pill
   * takes its place as if the parts were not there, and shows over them.
   *
   * A change of the layout while the pill grows (the panel opens or closes,
   * the window resizes, a part moves) aims the box's motion at the new box,
   * from where the box is; the words go on with their fade.
   */
  place(a: DockAnchor, v: Viewport, panel: Box | null, parts: readonly Box[] = []) {
    const el = this.el;
    const words = el?.firstElementChild;
    if (!el || !(words instanceof HTMLElement) || this.folding) return;
    const view = `${a} ${v.w}x${v.h}`;
    const at = `${view} ${panel ? boxKey(panel) : "-"} ${parts.map(boxKey).join(" ")} ${this.key}`;
    if (at === this.laid && !this.play) return;
    this.laid = at;
    const resized = view !== this.view;
    this.view = view;
    const play = this.play;
    this.play = "";
    const dock = dockBox(a, v);
    // Where the pill is now, also in the middle of a motion: a change of words or of the layout starts there.
    const now = this.size();
    if (play) this.stop();
    // The side shows at the growth. After that the pill keeps it.
    const best = this.choose(a, v, panel, parts, play === "grow" || !this.side ? pillSides(a) : [this.side]);
    const box = best.box;
    this.side = best.side;
    el.dataset.side = best.side;
    words.toggleAttribute("data-wrap", best.wrap);
    words.style.width = `${best.words}px`;
    // The pill keeps the dock's end. Set from that end, a change of width moves only the far end.
    el.style.left = box.side === "right" ? `${box.left}px` : "";
    el.style.right = box.side === "left" ? `${v.w - box.left - box.width}px` : "";
    const to = { width: box.width, height: box.height, top: box.top };
    const was = this.to;
    this.to = to;
    this.set(el, to);
    el.style.opacity = "";
    words.style.opacity = "";
    this.dockTop = dock.top;
    if (play === "grow") this.grow({ width: DOCK, height: DOCK, top: dock.top }, to);
    else if (play === "words") this.change(now ?? to, to);
    else if (now && was && !same(was, to)) this.move(now, to, resized);
  }

  /**
   * The best layout of the words on the sides that the pill can take: the
   * lowest rank, then the widest pill, then the first side. Where every
   * side cuts the words narrower than MIN_WORDS, the pill lays out as if
   * the parts were not there.
   */
  private choose(a: DockAnchor, v: Viewport, panel: Box | null, parts: readonly Box[], sides: PillSide[]): Fit {
    let best: Fit | null = null;
    for (const side of sides) {
      const fit = this.fit(a, v, panel, parts, side);
      if (!best || fit.rank < best.rank || (fit.rank === best.rank && fit.box.width > best.box.width)) best = fit;
    }
    const fit = best!;
    return fit.rank === 3 && parts.length > 0 ? this.fit(a, v, panel, [], fit.side) : fit;
  }

  /** Measures the words on one side of the dock: on one line, or wrapped at the widest pill that keeps off the parts. */
  private fit(a: DockAnchor, v: Viewport, panel: Box | null, parts: readonly Box[], side: PillSide): Fit {
    const el = this.el!;
    const words = el.firstElementChild as HTMLElement;
    // The side first: the words' padding depends on it, and the measure needs it.
    el.dataset.side = side;
    words.removeAttribute("data-wrap");
    words.style.width = "max-content";
    const one = Math.ceil(words.getBoundingClientRect().width);
    const want = pillWidth(one);
    let box = pillBox(a, v, want, DOCK, panel, side, parts);
    if (box.width >= want) return { side, box, words: one, wrap: false, rank: 0 };
    // Too long for one line: the words wrap at the pill's width, to two lines at most, and then end with "…".
    words.setAttribute("data-wrap", "");
    const wrapAt = (b: PillBox) => {
      words.style.width = `${Math.max(0, b.width - DOCK - BORDER)}px`;
      const tall = Math.max(...[...words.children].map((c) => c.getBoundingClientRect().height), 0);
      return pillBox(a, v, want, Math.ceil(tall) + 2 * (PAD + BORDER), panel, side, parts);
    };
    const taller = wrapAt(box);
    // The taller pill can meet a part that the one-line pill missed: it wraps once more at its new width.
    box = taller.width < box.width ? wrapAt(taller) : taller;
    const inner = Math.max(0, box.width - DOCK - BORDER);
    words.style.width = `${inner}px`;
    const text = words.firstElementChild;
    const cut = text instanceof HTMLElement && text.scrollHeight > text.clientHeight + 1;
    // Cut words are fine where the viewport or the panel cuts them anyway, and not narrower than MIN_WORDS.
    const free = pillBox(a, v, want, box.height, panel, side).width;
    const rank = !cut ? 1 : box.width >= free || inner >= MIN_WORDS ? 2 : 3;
    return { side, box, words: inner, wrap: true, rank };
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
    this.boxAnim = this.run(el, [frame(from), frame(to)], MOTION.pillGrow);
    const words = el.firstElementChild as HTMLElement;
    this.run(words, [{ opacity: 0 }, { opacity: 1 }], MOTION.pillWords, MOTION.pillWordsAfter);
  }

  /** New words in the pill that shows: it grows or shrinks to them from where it is, and the words fade in. */
  private change(from: Size, to: Size) {
    const el = this.el!;
    this.circle(false);
    if (!reducedMotion()) this.boxAnim = this.run(el, [frame(from), frame(to)], MOTION.pillGrow);
    this.run(el.firstElementChild as HTMLElement, [{ opacity: 0 }, { opacity: 1 }], MOTION.pillWords);
  }

  /**
   * The layout changed: the box goes from where it is now to its new box.
   * A box motion that plays goes on to the new box. With no motion in play,
   * a resize sets the box at once, so the pill follows the window's edge;
   * the panel or a part moves it. Under reduced motion it never moves.
   */
  private move(from: Size, to: Size, resized: boolean) {
    const playing = this.boxAnim?.playState === "running";
    if (this.boxAnim) {
      this.boxAnim.cancel();
      this.anims = this.anims.filter((x) => x !== this.boxAnim);
      this.boxAnim = null;
    }
    if (reducedMotion() || (resized && !playing) || same(from, to)) return;
    this.boxAnim = this.run(this.el!, [frame(from), frame(to)], MOTION.pillGrow);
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
    this.view = "";
    this.side = null;
    this.to = null;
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
  private run(el: HTMLElement, frames: Keyframe[], duration: number, delay = 0): Animation | null {
    if (typeof el.animate !== "function") return null;
    const a = el.animate(frames, { duration, delay, easing: EASE, fill: "backwards" });
    // A cancel rejects the motion's promise. Nothing waits on it.
    a.finished?.catch(() => undefined);
    this.anims.push(a);
    return a;
  }

  private stop() {
    clearTimeout(this.timer);
    this.timer = 0;
    for (const a of this.anims) a.cancel();
    this.anims = [];
    this.boxAnim = null;
  }
}
