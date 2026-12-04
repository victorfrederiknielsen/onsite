// The page layer: everything the overlay draws over the app. It is a layer
// in the shadow root, above the page, in page space (space.ts): the window
// scroll moves it with the page. It holds the hover box, the selected
// elements, the comment pins, the flash of a write, the take switch, the
// frames of runs (frames.ts) and the hold-Alt view. It reads the app's element boxes and never sets a
// style, a class or an attribute on the app's elements. Its colours follow
// the page's scheme, not the panel's.

import type { AltMarks, CommentView, Marks, RunId, Scheme, TakeId, TakeView } from "@onsite/core";
import { COMP_ATTR, SRC_ATTR } from "@onsite/core";
import {
  CARD_W,
  type CardActions,
  type CardMemory,
  type CardRoom,
  cardKey,
  cardSpot,
  type DrawnCard,
  keptSpot,
  nextCardMemory,
  renderTakeCard,
} from "./card.ts";
import type { Box } from "./dock.ts";
import { h, patch, place, reducedMotion } from "./dom.ts";
import {
  actTake,
  addMarks,
  anyReady,
  BAR_EXPAND_W,
  type BarSide,
  cardTake,
  chosenTake,
  clearOf,
  type FrameActions,
  type FrameRun,
  type LabelAsk,
  labelSpots,
  placeBar,
  readyTakes,
  renderFoldTag,
  renderFrameBar,
  renderQueueTag,
  renderWorkTag,
  runMarks,
} from "./frames.ts";
import type { QuickRoom } from "./quick.ts";
import {
  fit,
  fitLane,
  held,
  inUse,
  type Lane,
  lower,
  makeLane,
  makeSpace,
  pageFrame,
  pageRead,
  type Seat,
  type Space,
  seat,
  shrink,
  within,
} from "./space.ts";
import { MOTION } from "./styles.ts";
import { baseName, fileOf, stampChip, stampWhere, takeName, takeRef } from "./words.ts";

/**
 * The most elements one stamp or selector marks. A frame on a list stamp
 * outlines every item of a list up to this long (T-046, ADR 0015): each
 * placement reads each outlined element's box, about 2 ms for 200.
 */
export const MAX_PER_MARK = 200;

/** The page's elements of a mark, without the overlay's host, `html` and `body`. */
export function findMarked(marks: Partial<Marks>, host: Element | null, max = MAX_PER_MARK): Element[] {
  const out = new Set<Element>();
  const add = (list: Iterable<Element>) => {
    let n = 0;
    for (const el of list) {
      if (n >= max) return;
      if (el === document.documentElement || el === document.body || el === host || host?.contains(el)) continue;
      out.add(el);
      n++;
    }
  };
  for (const st of marks.stamps ?? []) add(document.querySelectorAll(`[${SRC_ATTR}="${CSS.escape(st)}"]`));
  for (const sel of marks.selectors ?? []) {
    try {
      add(document.querySelectorAll(sel));
    } catch {
      // A selector this browser does not take: it marks nothing.
    }
  }
  return [...out];
}

/** The nearest stamped element at or above a node. */
export function stamped(node: EventTarget | null): Element | null {
  return node instanceof Element ? node.closest(`[${SRC_ATTR}]`) : null;
}

/** The least space between a box's label and the viewport's edge. */
export const TAG_EDGE = 4;

/**
 * Where a label sits for an outlined element, so it stays inside the
 * viewport: above the outline when there is room, else below it, else just
 * inside its top edge. Its left edge lines up with the outline's, and moves
 * in from the viewport's left or right edge. `box` is the outline in
 * viewport pixels; the answer is relative to the outline's top-left corner.
 */
export function tagSpot(
  box: { left: number; top: number; width: number; height: number },
  tag: { w: number; h: number },
  v: { w: number; h: number },
  gap: number,
): { left: number; top: number } {
  const e = TAG_EDGE;
  const left = Math.max(e, Math.min(box.left, v.w - tag.w - e));
  const above = box.top - gap - tag.h;
  const below = box.top + box.height + gap;
  const top =
    above >= e ? above : below + tag.h <= v.h - e ? below : Math.max(e, Math.min(box.top + gap, v.h - tag.h - e));
  return { left: left - box.left, top: top - box.top };
}

/**
 * Moves the label of a hover or flash box (.tag, .updated) by tagSpot, after
 * the box was placed. A label that the viewport's edge holds, as inside the
 * top of an element taller than the viewport, is fixed at its viewport
 * pixels (T-040). `scrolls` is false when the box itself stays put.
 */
function fitTag(d: { box: HTMLElement }, r: DOMRect, pad: number, scrolls: boolean) {
  const tag = d.box.querySelector<HTMLElement>(":scope > .tag, :scope > .updated");
  if (!tag) return;
  const gap = tag.classList.contains("updated") ? 4 : 6;
  const box = { left: r.left - pad, top: r.top - pad, width: r.width + pad * 2, height: r.height + pad * 2 };
  const size = { w: tag.offsetWidth, h: tag.offsetHeight };
  const v = { w: innerWidth, h: innerHeight };
  const at = tagSpot(box, size, v, gap);
  const fixed = scrolls && held(box.top + at.top, (dy) => box.top + dy + tagSpot(lower(box, dy), size, v, gap).top);
  tag.style.position = fixed ? "fixed" : "";
  tag.style.left = `${fixed ? box.left + at.left : at.left}px`;
  tag.style.top = `${fixed ? box.top + at.top : at.top}px`;
  tag.style.bottom = "auto";
}

/** The nearest stamped element above an element. At the top of a shadow root, it goes on from the root's host. */
export function stampedAbove(el: Element): Element | null {
  const root = el.getRootNode();
  return stamped(el.parentElement ?? (root instanceof ShadowRoot ? root.host : null));
}

/** The first stamped element inside an element, in page order. */
export function stampedBelow(el: Element): Element | null {
  return el.querySelector(`[${SRC_ATTR}]`);
}

const shows = (r: DOMRect) =>
  r.width > 0 && r.height > 0 && r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth;

/** True when an element has a box: the page lays it out, on screen or off it. */
const hasBox = (r: DOMRect) => r.width > 0 || r.height > 0;

/**
 * True when at least half of a box is inside the viewport (T-033). A bar
 * or a card whose element went off screen stays while this holds, so it
 * scrolls away with the page in place of vanishing at once.
 */
export function mostlyOnScreen(b: Box, v: { w: number; h: number }): boolean {
  if (b.width <= 0 || b.height <= 0) return false;
  const w = Math.max(0, Math.min(b.left + b.width, v.w) - Math.max(b.left, 0));
  const h = Math.max(0, Math.min(b.top + b.height, v.h) - Math.max(b.top, 0));
  return w * h >= (b.width * b.height) / 2;
}

/**
 * Where a selected element sits in its list: the page's elements with its
 * stamp, in page order (T-041). The words of the items around it tell the
 * same list from another list with the same stamp, such as after a filter.
 */
export interface ListSpot {
  stamp: string;
  /** Its place among the elements with its stamp: 0 for the first. */
  place: number;
  /** How many elements have the stamp. */
  count: number;
  /** The words of the item before it, of its own item and of the item after it: "" past an end of the list. A list of one keeps its own words too (T-046). */
  words: [string, string, string];
  /** How many parents up from the element its item's box is (T-046). A list of one has no neighbours to tell: it uses the depth of a longer list. */
  depth: number;
}

/** The most characters of an item's words that a selection keeps. */
const WORDS_MAX = 120;

/** The page's elements with a stamp, in page order, without the overlay's own. No cap: a selection can sit far down a long list. */
function stampList(stamp: string, host: Element | null): Element[] {
  return sameStamp(stamp).filter(
    (el) => el !== document.documentElement && el !== document.body && el !== host && !host?.contains(el),
  );
}

/**
 * The words of the item at `i` in a list: the text of the largest box
 * around the element that holds no other element of the list, such as its
 * table row. So a badge's item names the row's customer, not only "Paid".
 * A box that holds another element of the list holds a neighbour too: the
 * list is in page order. An element with no neighbour, in a list of one,
 * would climb to the whole page: its box is `depth` parents up (T-046).
 */
function itemBox(list: Element[], i: number, depth = 0): { words: string; depth: number } {
  const el = list[i];
  if (!el) return { words: "", depth: 0 };
  const others = [list[i - 1], list[i + 1]].filter((x): x is Element => x !== undefined);
  let box: Element = el;
  let up = 0;
  for (let p = el.parentElement; p && p !== document.body && p !== document.documentElement; p = p.parentElement) {
    const around = p;
    if (others.length === 0 ? up >= depth : others.some((o) => around.contains(o))) break;
    box = around;
    up++;
  }
  const words = (box.textContent ?? "")
    .slice(0, WORDS_MAX * 4)
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, WORDS_MAX);
  return { words, depth: up };
}

/** The words of the item at `i` in a list (itemBox). */
const itemWords = (list: Element[], i: number, depth = 0) => itemBox(list, i, depth).words;

/**
 * Where an element sits in its list now (T-041). Null for an element with
 * no stamp or off the page. In a list of one, its item's box is `depth`
 * parents up: the depth that a longer list showed (T-046).
 */
export function listSpot(el: Element, host: Element | null, depth = 0): ListSpot | null {
  const stamp = el.getAttribute(SRC_ATTR);
  if (!stamp || !el.isConnected) return null;
  const list = stampList(stamp, host);
  const place = list.indexOf(el);
  if (place < 0) return null;
  // A list of one keeps its own words too: a list that a filter made that short is found again only by them (T-046).
  const own = itemBox(list, place, depth);
  const words: ListSpot["words"] = [itemWords(list, place - 1), own.words, itemWords(list, place + 1)];
  return { stamp, place, count: list.length, words, depth: own.depth };
}

/** The most spots that a selection keeps: one for each length of its list (T-046). */
export const SPOTS_MAX = 8;

/**
 * A selection's spots with the spot that its element has now (T-046). A
 * selection keeps one spot for each length of its list, newest first: the
 * spot for this length takes the place of the older one, and the spots for
 * other lengths stay. So a filter that narrows the list keeps the spot in
 * the full list, and the selection is found there when the filter clears.
 * A new stamp starts over: the source line moved.
 */
export function keepSpot(spots: readonly ListSpot[], now: ListSpot): ListSpot[] {
  const same = spots.filter((s) => s.stamp === now.stamp && s.count !== now.count);
  return [now, ...same].slice(0, SPOTS_MAX);
}

/** Words with each run of digits as one sign, so a clock or a price that ticks keeps its item (T-046). */
const bare = (words: string) => words.replace(/\d+/g, "0");

/**
 * True when a selected element that stayed on the page shows another item
 * now (T-046): its own words and the words of the items on both sides all
 * changed since `was`, its spot at the last placement, and it is at the
 * same place. React does that to a list keyed by index after a page change
 * or a sort: it keeps each element at its place and changes its words. An
 * element that moved to another place was moved by a list keyed by its
 * item: it is the same item. A side with no item at `was`, an end of the
 * list, tells nothing and counts as changed. Digits do not count. Words of
 * item boxes at other depths tell nothing either. Only an element of a
 * list can become another item: call it only for one.
 */
export function otherItem(was: ListSpot, now: ListSpot): boolean {
  const changed = (a: string, b: string) => a === "" || bare(a) !== bare(b);
  return (
    was.place === now.place &&
    was.depth === now.depth &&
    bare(was.words[1]) !== bare(now.words[1]) &&
    changed(was.words[0], now.words[0]) &&
    changed(was.words[2], now.words[2])
  );
}

/**
 * The element in the place of a selected one that left the page (T-033,
 * T-041, T-046). React puts such an element in place of the old one after
 * a write, a route change or a filter. It is the element at the same place
 * among the elements with the stamp, and only in the same list: the spot
 * for the list's length now, and the same words in its own item, or in the
 * items on both sides of it (a write may change its own words). A list of
 * one has no items beside it: only its own words count there. The one
 * element of a stamp that never had more is found on its own, whatever its
 * words (D7). Null when the list is another one, or when `taken` holds
 * that element: another selection has it already.
 */
export function foundAgain(
  spots: ListSpot | readonly ListSpot[],
  host: Element | null,
  taken: ReadonlySet<Element> = new Set(),
): Element | null {
  const all: readonly ListSpot[] = Array.isArray(spots) ? spots : [spots as ListSpot];
  if (all.length === 0) return null;
  const list = stampList(all[0]!.stamp, host);
  const spot = all.find((s) => s.count === list.length);
  if (!spot) return null;
  const el = list[spot.place];
  if (!el || taken.has(el)) return null;
  if (list.length === 1 && all.every((s) => s.count === 1)) return el;
  const [before, own, after] = spot.words;
  if (itemWords(list, spot.place, spot.depth) === own) return el;
  if (before === "" && after === "") return null;
  return itemWords(list, spot.place - 1) === before && itemWords(list, spot.place + 1) === after ? el : null;
}

/**
 * In the viewport or less than one viewport away from it. A box there is
 * placed: the window scroll can bring it in before the layer places it again.
 */
const near = (r: DOMRect) =>
  r.width > 0 &&
  r.height > 0 &&
  r.bottom > -innerHeight &&
  r.right > -innerWidth &&
  r.top < 2 * innerHeight &&
  r.left < 2 * innerWidth;

/** How long after the last scroll event the page counts as at rest, in ms. */
const SCROLL_REST = 150;

/** What the layer draws, read from the overlay each time it draws. */
export interface LayerState {
  pageScheme: Scheme;
  hover: Element | null;
  /** The selected elements, each with the number of its selection: the key of its outline (T-041). */
  pins: ReadonlyArray<{ el: Element; id: number }>;
  comments: CommentView[];
  /** The comments chosen for the next ask. */
  chosen: string[];
  /** The comment whose card is open, or "". */
  openComment: string;
  takes: TakeView[];
  shown: TakeId | "";
  /** The takes that the page shows, one per run at most (T-019). */
  showing: TakeId[];
  /** The hold-Alt view: on, and why. */
  alt: "off" | "held" | "pinned";
  altMarks: AltMarks | null;
  /** The group of takes whose version menu is open: its takes joined with spaces, or "". */
  altMenu: string;
  /** The panel's box at the place where it ends up, which cards keep clear of, or null when it is closed. */
  avoid: Box | null;
  /** The dock's box at the place where it ends up, which the card of a take's note keeps clear of (T-044). */
  dock?: Box | null;
  /** The runs that show a frame, oldest first. */
  frames: FrameRun[];
  /** The run whose bar is open, or "". */
  barRun: RunId | "";
  /** What the open takes change, for the frames: `GET marks`. */
  frameMarks: AltMarks | null;
  /** What the writes of each run flashed, as they landed. */
  liveMarks: ReadonlyMap<RunId, Marks>;
  /** The overlay waits for the server: the bar's controls do nothing. */
  busy: boolean;
  /** The take of each run that the person showed last (frames.ts, chosenTake). */
  picked: ReadonlyMap<RunId, TakeId>;
  /** The runs in thread order, to name a take with its ask when a list holds more than one ask. */
  asks: RunId[];
  /** The person has not closed the cards of the takes' notes (T-030). */
  cardOpen: boolean;
}

/** What the layer asks the overlay to do. */
export interface LayerActions extends FrameActions, CardActions {
  /** Shows the original for every ask that shows one of these takes. */
  hideTakes(takes: TakeId[]): void;
  toggleAltMenu(key: string): void;
  openComment(id: string): void;
  resolve(id: string): void;
  chooseComment(id: string): void;
  altKeyName(): string;
  /** The frames now outline other elements, or their bar opened or closed. */
  framesChanged(): void;
  /** The layer moved its drawings onto their elements: on a draw, a scroll or a change of the page. */
  positioned?(): void;
}

/** The kinds of a frame's control, in the order they are placed: the open bar first (T-032). */
const CTL_KINDS = ["framebar", "frametag", "framefold", "framequeue"];

/** A run's frame as drawn: its elements, the main element, and its tag or bar. */
interface DrawnFrame {
  run: RunId;
  els: Element[];
  /** The element that carries the bar; null while the frame's elements are gone (T-033). */
  main: Element | null;
  ctl: HTMLElement;
  /** The run's bar is the open one. */
  open: boolean;
  /** What finds the frame's elements while none is on the page: the layer draws again when one is back (T-033). */
  again: Partial<Marks> | null;
  /** The stamps of the ask's selected elements, and how many elements had them at the draw (T-041). */
  selected: string[];
  count: number;
}

interface Drawn {
  el: Element;
  box: HTMLElement;
  pad: number;
  /** Placement relative to the element's box, for pins and labels. */
  at?: (r: DOMRect, box: HTMLElement) => { left: number; top: number } | null;
  /** What the drawing shows, such as "pin:3" or "frame:r1:0": the next draw keeps the drawing with the same key (T-031). */
  key?: string;
}

export class PageLayer {
  /** The layer's origin box: the drawings go in it, in viewport pixels (space.ts). */
  readonly root: HTMLElement;
  /** The clip box of the layer's page space: the overlay puts it in the shadow root. */
  readonly area: HTMLElement;
  /** The page spaces that each placement fits to the page: the layer's, and the quick chat's (overlay.ts). */
  private readonly spaces: Space[] = [];
  private scrollTimer = 0;
  private drawn: Drawn[] = [];
  private temp: Drawn[] = [];
  /**
   * The hover box lasts across draws, so it can glide from one element to
   * the next. It glides only while the hovered element changes, not when
   * the page scrolls.
   */
  private hoverBox: HTMLElement | null = null;
  private hoverEl: Element | null = null;
  private glideTimer = 0;
  private frameId = 0;
  private altGroups: Array<{ key: string; takes: TakeId[]; els: Element[]; label: HTMLElement }> = [];
  private menu: HTMLElement | null = null;
  private card: { el: Element; box: HTMLElement } | null = null;
  private frames: DrawnFrame[] = [];
  /**
   * The tag or bar of each run's frame. It stays on the page across draws,
   * and a draw swaps only its contents, so its fade-in plays once and a
   * state update never makes it flicker. It goes when its frame goes.
   */
  private readonly ctls = new Map<RunId, HTMLElement>();
  /** What the frames outlined at the last draw, to tell the overlay when that changes. */
  private framesKey = "";
  /** The ready takes of each run at its last draw, and when each newly ready take became ready (T-028). */
  private readonly ready = new Map<RunId, Set<TakeId>>();
  private readonly readyAt = new Map<TakeId, number>();
  /**
   * The side, above or below, that each run's bar or tag opened on, with its
   * kind. It keeps that side while it fits, so a scroll or the status line
   * does not move it to the other side for good (T-028, T-032).
   */
  private readonly sides = new Map<RunId, { kind: string; side: BarSide }>();
  /**
   * The spot that the card of a take's note keeps: that spot, else that
   * side, while it has room (T-032). It changes sides only after its side
   * has had no room for a moment, and then keeps the new side (T-042).
   */
  private cardAt: CardMemory | null = null;
  /** Places the card again when a hold ends (T-042). */
  private cardHoldTimer = 0;
  /** Where the frame of the card's run was from its bar, at the last placement with its elements on screen (T-042). */
  private cardGone: ({ run: RunId } & Box) | null = null;
  /** Each bar and tag that shows, as placed last, and whether it stays put while the window scrolls (T-044). */
  private barsPlaced: Array<{ box: Box; still: boolean }> = [];
  /** The elements each run's frame has outlined, so only new ones fade in. */
  private readonly seen = new Map<RunId, WeakSet<Element>>();
  /** A draw runs because the frames no longer matched the page (T-033): its own placing does not check again. */
  private redrawing = false;
  /**
   * Where each run's bar or tag showed last, and the address of the page
   * that its element belongs to (T-033). The open bar of a frame whose
   * elements are gone stays there while the page has that address.
   */
  private readonly lastAt = new Map<RunId, { left: number; top: number; url: string }>();
  /** The stamp of the part of the page around each run's main element when its bar showed last (T-041, setGround). */
  private readonly ground = new Map<RunId, string>();
  /**
   * The page's address when the layer first saw each element that carries
   * a bar (T-033). A route change sets the new address before the app
   * takes the old page away: an element keeps the address it came with.
   */
  private readonly born = new WeakMap<Element, string>();
  /**
   * The card's place beside its frame when the frame was last on screen,
   * and the card's size then (T-033). Off screen, the card keeps that place,
   * so it scrolls away with the page.
   */
  private cardOff: { run: RunId; dx: number; dy: number; w: number; h: number; narrow: boolean } | null = null;
  /** A press in the card of a take's note holds the card in place until the pointer lets go (T-033). */
  private cardHeld = false;
  /** Places the drawings again when an element they outline, or the card, changes size (T-033). */
  private readonly sizes: ResizeObserver | null =
    typeof ResizeObserver === "function" ? new ResizeObserver(() => this.schedule()) : null;
  private readonly sized = new Set<Element>();
  /**
   * Places the drawings again, in the same frame, when the page's root or
   * body changes size, such as a collapse by a CSS transition (T-040). So a
   * page space never holds the document at its old size while something
   * shows. With nothing shown, the spaces take no size and this does nothing.
   */
  private readonly pageSize: ResizeObserver | null =
    typeof ResizeObserver === "function"
      ? new ResizeObserver(() => {
          if (this.spaces.some(inUse)) this.position();
        })
      : null;
  private readonly pageSized = new WeakSet<Element>();
  /** The lane of each sticky container that holds a drawn element (space.ts, T-040). */
  private readonly lanes = new Map<Element, Lane>();
  /** Until when the layer places its drawings on every frame, while a CSS transition of the app runs (T-033). */
  private followUntil = 0;
  private followId = 0;
  /**
   * The card of the open bar's take (T-030). It lasts across draws while
   * its take and its content stay, so a slider that the person drags and
   * the words in the refine line survive a state update.
   */
  private takeCard: DrawnCard | null = null;
  /**
   * The drawings of the last draw, by key, while a draw runs. The draw
   * takes again each one that it still needs and removes the rest, so a
   * drawing's entrance plays only when it is new (T-031).
   */
  private pool = new Map<string, Drawn>();
  /**
   * The outlines of frames whose elements are gone for a moment, as when
   * React puts a new element in place of the frame's one. They stay on the
   * page, hidden, and the next draw takes them again, so they do not fade in.
   */
  private held = new Map<string, Drawn>();

  constructor(
    private readonly host: Element,
    private readonly read: () => LayerState,
    private readonly act: LayerActions,
  ) {
    this.root = h("div", { class: "page", "data-layer": "page", "aria-live": "off" });
    // A slider that the person drags in the card stays under the pointer: the card
    // keeps its place while the pointer is down in it, even when it grows (T-033).
    this.root.addEventListener("pointerdown", (e) => {
      if (!this.takeCard?.el.contains(e.target as Node)) return;
      this.cardHeld = true;
      const free = () => {
        this.cardHeld = false;
        removeEventListener("pointerup", free, true);
        removeEventListener("pointercancel", free, true);
        this.schedule();
      };
      addEventListener("pointerup", free, true);
      addEventListener("pointercancel", free, true);
    });
    this.area = this.space(this.root);
  }

  /**
   * Puts one of the overlay's boxes in page space (space.ts) and returns the
   * clip box to put in the shadow root. What goes in the box keeps viewport
   * pixels. With an anchor, the whole box is fixed while the anchor's
   * element stays put as the window scrolls.
   */
  space(origin: HTMLElement, anchor?: () => Element | undefined): HTMLElement {
    const s = makeSpace(origin, anchor);
    this.spaces.push(s);
    return s.clip;
  }

  /**
   * Draws every lasting drawing from the overlay's state. A drawing that
   * the last draw made and this one needs again stays on the page and only
   * changes where it differs (dom.ts, morph), so it does not blink and its
   * entrance does not play again (T-031).
   */
  draw() {
    const s = this.read();
    this.root.dataset.scheme = s.pageScheme;
    // A control of a frame's bar may have the focus: give it back after the draw.
    const active = this.root.isConnected ? (this.root.getRootNode() as ShadowRoot | Document).activeElement : null;
    const focusKey = active && this.root.contains(active) ? active.getAttribute("data-fkey") : null;
    this.pool = new Map(this.held);
    this.held = new Map();
    for (const d of this.drawn) {
      if (d.box === this.hoverBox || !d.key) continue;
      // Two drawings with one key: the older one goes, so no outline stays behind (T-041).
      const twin = this.pool.get(d.key);
      if (twin && twin.box !== d.box) twin.box.remove();
      this.pool.set(d.key, d);
    }
    const labels = new Map(this.altGroups.map((g) => [g.key, g.label]));
    const menu = this.menu;
    const card = this.card?.box ?? null;
    this.drawn = [];
    this.altGroups = [];
    this.frames = [];
    this.menu = null;
    this.card = null;

    // The Alt view shows what every take changed: it takes the place of the frames.
    if (s.alt === "off") this.drawFrames(s);
    else {
      // The bars, the tags and the card stay, hidden, so they come back after the Alt view without their entrance.
      for (const el of this.ctls.values()) el.hidden = true;
      if (this.takeCard) this.takeCard.el.hidden = true;
      if (s.altMarks) this.drawAlt(s, labels, menu);
    }

    s.pins.forEach((p, i) => {
      const box = h("div", { class: "box pinned" }, h("span", { class: "pinno" }, String(i + 1)));
      // By selection, not by element: two selections never share one outline, and none is left behind (T-041).
      this.keep(`pin:${p.id}`, { el: p.el, box, pad: 4 });
    });
    if (s.hover && !s.pins.some((p) => p.el === s.hover)) {
      const src = s.hover.getAttribute(SRC_ATTR) ?? "";
      const comp = s.hover.getAttribute(COMP_ATTR);
      // The keys that move the hover: ↑ when a stamped element is around it, ↓ when one is inside it.
      const walk = [stampedAbove(s.hover) && "↑", stampedBelow(s.hover) && "↓"].filter((k): k is string => !!k);
      const tag = h(
        "span",
        { class: "tag" },
        `${comp ? `${comp} · ` : ""}${stampChip(src)}`,
        ...(walk.length
          ? [
              h(
                "span",
                { class: "walk", "data-walk": walk.join(""), "aria-hidden": "true" },
                ...walk.map((k) => h("kbd", null, k)),
              ),
            ]
          : []),
      );
      // The same box moves to the next element: it glides there and resizes, with its label.
      const moved = this.hoverBox !== null && this.hoverEl !== s.hover;
      const box = this.hoverBox ?? h("div", { class: "box hover" });
      box.replaceChildren(tag);
      // A box that is in the layer already stays where it is in it: moving it would drop the glide.
      if (!this.root.contains(box)) this.root.append(box);
      this.drawn.push({ el: s.hover, box, pad: 4 });
      if (moved && !reducedMotion()) {
        box.classList.add("glide");
        clearTimeout(this.glideTimer);
        this.glideTimer = window.setTimeout(() => box.classList.remove("glide"), MOTION.hover);
      }
      this.hoverBox = box;
      this.hoverEl = s.hover;
    } else {
      this.hoverBox?.remove();
      this.hoverBox = null;
      this.hoverEl = null;
    }
    this.drawCommentPins(s, card);
    // What the last draw drew and this one did not: it goes. (The draw methods set this.menu and this.card again.)
    for (const d of this.pool.values()) d.box.remove();
    this.pool.clear();
    for (const label of labels.values()) if (!this.altGroups.some((g) => g.label === label)) label.remove();
    const now = { menu: this.menu as HTMLElement | null, card: this.card as { box: HTMLElement } | null };
    if (menu && menu !== now.menu) menu.remove();
    if (card && card !== now.card?.box) card.remove();
    this.position();
    if (focusKey) {
      const el = [...this.root.querySelectorAll<HTMLElement>("[data-fkey]")].find(
        (x) => x.getAttribute("data-fkey") === focusKey,
      );
      el?.focus({ preventScroll: true });
    }
    const key = this.frames.map((f) => `${f.run}:${f.els.length}:${f.ctl.className}`).join(" ");
    if (key !== this.framesKey) {
      this.framesKey = key;
      this.act.framesChanged();
    }
  }

  /**
   * Draws the frame of each run: only the elements the person selected, so
   * the change inside them shows clean. The elements a take changed inside
   * are not outlined; the hold-Alt view does that. An ask with no selection
   * frames one element, the first one its takes change, to carry the bar.
   * While the run works, the border moves. The main element carries the
   * run's bar from the ask on (T-028); a run whose bar is closed shows its
   * step while it works, and a small tag after it. The open bar's take
   * shows the card of its note outside the frame, unless the person closed
   * the cards (T-030).
   */
  private drawFrames(s: LayerState) {
    let card: { run: RunId; take: TakeView; off: boolean } | undefined;
    // One clock for every moving border, so a new draw does not restart it.
    const delay = `-${Math.round(performance.now() % MOTION.ants)}ms`;
    for (const f of s.frames) {
      const selected = findMarked({ stamps: f.selected }, this.host);
      let els = selected;
      let again: Partial<Marks> | null = null;
      if (els.length === 0) {
        const m = runMarks(f.run, f.takes, s.frameMarks, s.showing);
        const live = s.liveMarks.get(f.run);
        if (live) addMarks(m.all, live);
        els = findMarked(m.all, this.host).slice(0, 1);
        // No element is on the page now: the layer looks for one on each place, and draws again when one is back (T-033).
        if (els.length === 0) again = { stamps: [...f.selected, ...m.all.stamps], selectors: m.all.selectors };
      }
      const main = els[0] ?? null;
      if (main && !this.born.has(main)) this.born.set(main, location.href);
      if (!main) {
        // React may be putting a new element in place of the frame's one: the outlines stay, hidden, until it is back.
        // The bar or tag stays too; positionFrames says where it shows (T-033).
        for (const [key, d] of this.pool) {
          if (!key.startsWith(`frame:${f.run}:`)) continue;
          this.pool.delete(key);
          d.box.hidden = true;
          this.held.set(key, d);
        }
      }
      let seen = this.seen.get(f.run);
      if (!seen) {
        seen = new WeakSet();
        this.seen.set(f.run, seen);
      }
      const kind = f.running ? "working" : f.queued ? "queued" : "done";
      els.forEach((el, i) => {
        // By place in the frame, not by element: an element that React puts in place of another keeps its outline.
        const key = `frame:${f.run}:${i}`;
        const old = this.pool.get(key);
        this.pool.delete(key);
        let box: HTMLElement;
        if (old) {
          box = old.box;
          // A new state drops the fade-in, so a frame that stops working does not fade in again.
          if (!box.classList.contains(kind)) box.className = `box frame ${kind}`;
        } else {
          box = h("div", { class: `box frame ${kind}${seen.has(el) ? "" : " fresh"}`, "data-frame": f.run });
          this.root.append(box);
        }
        if (f.running && !box.style.animationDelay) box.style.animationDelay = delay;
        seen.add(el);
        this.drawn.push({ key, el, box, pad: 4 });
      });
      const pulses = this.pulses(f);
      // A run has its bar from the ask on (T-028). A run whose bar is closed
      // shows its step while it works, and a small tag after it.
      const ctl = this.keepCtl(
        f.run,
        f.queued
          ? renderQueueTag(f, this.act)
          : f.run === s.barRun
            ? renderFrameBar(
                f,
                {
                  showing: s.showing,
                  picked: s.picked,
                  all: s.takes,
                  asks: s.asks,
                  chatOpen: s.avoid !== null,
                  cardOpen: s.cardOpen,
                },
                s.busy,
                this.act,
                pulses,
              )
            : f.running
              ? renderWorkTag(f)
              : renderFoldTag(f, this.act),
      );
      this.frames.push({
        run: f.run,
        els,
        main,
        ctl,
        open: f.run === s.barRun,
        again,
        selected: f.selected,
        count: selected.length,
      });
      if (f.run === s.barRun && s.cardOpen) {
        const c = cardTake(f, s.showing, s.picked);
        if (c) card = { run: f.run, ...c };
      }
    }
    this.dropCtls(new Set(s.frames.map((f) => f.run)));
    this.drawTakeCard(card);
  }

  /**
   * Puts the card of a take's note on the page, or takes it away (T-030).
   * The card that shows stays when its take and its content stay; it only
   * gets the take's newer values.
   */
  private drawTakeCard(c: { run: RunId; take: TakeView; off: boolean } | undefined) {
    if (!c) return this.dropCard();
    const kept = this.takeCard;
    if (kept && kept.run === c.run && kept.take === c.take.id && kept.key === cardKey(c.take)) {
      kept.sync(c.take, c.off);
      if (!kept.el.isConnected) this.root.append(kept.el);
      return;
    }
    // A new card takes the old one's place; the focus in it goes with it.
    kept?.el.remove();
    this.takeCard = renderTakeCard(c.run, c.take, c.off, this.act);
    this.root.append(this.takeCard.el);
  }

  private dropCard() {
    this.takeCard?.el.remove();
    this.takeCard = null;
    this.cardAt = null;
    clearTimeout(this.cardHoldTimer);
  }

  /**
   * The takes of a run that became ready a moment ago, with the time since
   * then (T-028): their tags pulse once. A take that was ready at the
   * run's first draw, such as after a reload, does not pulse. Nothing
   * pulses with reduced motion.
   */
  private pulses(f: FrameRun): Map<TakeId, number> {
    const now = performance.now();
    const ready = readyTakes(f).map((t) => t.id);
    const before = this.ready.get(f.run);
    if (before) for (const id of ready) if (!before.has(id)) this.readyAt.set(id, now);
    this.ready.set(f.run, new Set(ready));
    const out = new Map<TakeId, number>();
    if (reducedMotion()) return out;
    for (const id of ready) {
      const at = this.readyAt.get(id);
      if (at === undefined) continue;
      if (now - at < MOTION.ready) out.set(id, now - at);
      else this.readyAt.delete(id);
    }
    return out;
  }

  /**
   * Puts a run's new tag or bar on the page. When the run's kept control is
   * of the same kind (tag, queue tag, bar or fold), that element stays and
   * takes the new one's attributes and children, with their listeners; so
   * nothing fades in again. A spinner keeps one clock, so it never jumps.
   */
  private keepCtl(run: RunId, next: HTMLElement): HTMLElement {
    const period = reducedMotion() ? 2000 : 700;
    for (const spin of next.querySelectorAll<HTMLElement>(".spin")) {
      spin.style.animationDelay = `-${Math.round(performance.now() % period)}ms`;
    }
    const kept = this.ctls.get(run);
    if (!kept || kept.tagName !== next.tagName || kept.className !== next.className) {
      kept?.remove();
      this.root.append(next);
      this.ctls.set(run, next);
      return next;
    }
    for (const a of [...kept.attributes]) if (!next.hasAttribute(a.name)) kept.removeAttribute(a.name);
    for (const a of [...next.attributes]) if (kept.getAttribute(a.name) !== a.value) kept.setAttribute(a.name, a.value);
    kept.replaceChildren(...next.childNodes);
    kept.hidden = false;
    if (!kept.isConnected) this.root.append(kept);
    return kept;
  }

  /** Removes the kept tags and bars of the runs that no longer show a frame. */
  private dropCtls(live: ReadonlySet<RunId>) {
    for (const [run, el] of this.ctls) {
      if (live.has(run)) continue;
      el.remove();
      this.ctls.delete(run);
      this.sides.delete(run);
      this.lastAt.delete(run);
      this.ground.delete(run);
    }
  }

  /**
   * The frame of the open bar, or of the run that works, for the panel's
   * target check: its main element and its bar or tag. Not every element
   * it outlines: one stamp can mark an element in each card of a list, and
   * the panel must keep off the place where the person acts.
   */
  frameTargets(): Element[] {
    const s = this.read();
    const f =
      this.frames.find((x) => x.run === s.barRun) ??
      this.frames.find((x) => s.frames.some((r) => r.run === x.run && r.running));
    return f ? [f.main, f.ctl].filter((x): x is Element => x !== null) : [];
  }

  /**
   * A key press in a frame's bar: Left and Right switch between the ready
   * takes, O shows the original or goes back, Enter keeps the shown take
   * once it is ready, Escape closes the bar. Returns true when it used the
   * key. ⌥O works outside the bar too (overlay.ts).
   */
  frameKey(e: KeyboardEvent): boolean {
    // Escape in the card of a take's note closes it, as its ✕ does (T-030).
    if (e.key === "Escape" && this.takeCard && e.composedPath().includes(this.takeCard.el)) {
      this.act.closeCard();
      return true;
    }
    const bar = e
      .composedPath()
      .find((n): n is HTMLElement => n instanceof HTMLElement && n.hasAttribute("data-framebar"));
    if (!bar) return false;
    const s = this.read();
    const f = s.frames.find((x) => x.run === bar.getAttribute("data-framebar"));
    if (!f) return false;
    const take = chosenTake(f.run, f.takes, s.showing, s.picked);
    if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
      // Only the ready takes: a take that is not ready is passed over (T-028).
      const at = take?.no ?? 0;
      const ready = readyTakes(f);
      const next = e.key === "ArrowLeft" ? ready.findLast((t) => t.no < at) : ready.find((t) => t.no > at);
      if (next && !s.showing.includes(next.id) && !s.busy) this.act.show(next.id);
      return true;
    }
    if (e.key === "o" || e.key === "O") {
      if (!s.busy && anyReady(f)) this.act.toggleOriginal(f.run);
      return true;
    }
    if (e.key === "Enter") {
      // Enter on a button of the bar other than Keep does what that button does.
      const target = e.composedPath()[0];
      if (target instanceof HTMLElement && target.matches("button:not([data-frame-keep])")) return false;
      // Enter keeps the shown take once it is ready, as ✓ does.
      const shown = actTake(f, s.showing);
      if (shown && !s.busy) this.act.keep(shown);
      return true;
    }
    if (e.key === "Escape") {
      this.act.openFrame("");
      return true;
    }
    return false;
  }

  /**
   * Puts a lasting drawing on the page. When the last draw drew one with
   * the same key, that one stays and takes the new one's content (dom.ts,
   * patch). Returns the drawing on the page.
   */
  private keep(key: string, d: Drawn): HTMLElement {
    const old = this.pool.get(key);
    this.pool.delete(key);
    const box = patch(old?.box ?? null, d.box);
    if (!box.isConnected) this.root.append(box);
    this.drawn.push({ ...d, key, box });
    return box;
  }

  private drawCommentPins(s: LayerState, lastCard: HTMLElement | null) {
    const perEl = new Map<Element, number>();
    s.comments.forEach((c, i) => {
      if (c.resolved) return;
      const el = findMarked({ stamps: [c.stamp.src] }, this.host, 1)[0];
      if (!el) return;
      const stack = perEl.get(el) ?? 0;
      perEl.set(el, stack + 1);
      const no = i + 1;
      const pin = h(
        "button",
        {
          class: `cpin${s.chosen.includes(c.id) || s.openComment === c.id ? " on" : ""}`,
          type: "button",
          "aria-label": `Comment ${no}: ${c.text}`,
          title: c.text,
          on: {
            click: (e) => {
              e.stopPropagation();
              this.act.openComment(s.openComment === c.id ? "" : c.id);
            },
          },
        },
        String(no),
      );
      this.keep(`cpin:${c.id}`, {
        el,
        box: pin,
        pad: 0,
        at: (r) => ({ left: r.right - 36 - stack * 30, top: r.top - 12 }),
      });
      if (s.openComment === c.id) this.drawCard(el, c, no, s, lastCard);
    });
  }

  private drawCard(el: Element, c: CommentView, no: number, s: LayerState, last: HTMLElement | null) {
    const chosen = s.chosen.includes(c.id);
    // Each ask numbers its takes from 1: the card names the ask when more than one ask has takes (T-020).
    const take = s.takes.find((t) => t.id === c.take);
    const listed = s.takes.filter((t) => t.state === "open" || t.state === "kept");
    const on = !c.take ? "on the original" : `on ${take ? takeRef(take, listed, s.asks) : takeName(c.takeNo ?? 0)}`;
    const box = h(
      "div",
      { class: "popover", role: "dialog", "aria-label": `Comment ${no}` },
      h("div", { class: "text" }, c.text),
      h("div", { class: "where" }, `${stampWhere(c.stamp)} · ${on}`),
      h(
        "div",
        { class: "actions" },
        h(
          "button",
          { class: "btn", type: "button", on: { click: () => this.act.chooseComment(c.id) } },
          chosen ? "Leave out of the ask" : "Add to the ask",
        ),
        h("button", { class: "btn ghost", type: "button", on: { click: () => this.act.resolve(c.id) } }, "Resolve"),
      ),
    );
    // The card of the last draw stays when it shows the same comment.
    const kept = last?.getAttribute("aria-label") === box.getAttribute("aria-label") ? patch(last, box) : box;
    if (!kept.isConnected) this.root.append(kept);
    this.card = { el, box: kept };
  }

  private drawAlt(s: LayerState, labels: ReadonlyMap<string, HTMLElement>, lastMenu: HTMLElement | null) {
    const marks = s.altMarks!;
    // One group for each set of asks: the takes of one ask share one label and one versions menu,
    // even when they changed different elements.
    const runOf = (id: TakeId) => s.takes.find((t) => t.id === id)?.of ?? id;
    const merged = new Map<string, Marks & { takes: TakeId[] }>();
    for (const g of marks.groups) {
      const key = [...new Set(g.takes.map(runOf))].sort().join(" ");
      const m = merged.get(key) ?? { takes: [], stamps: [], selectors: [] };
      for (const t of g.takes) if (!m.takes.includes(t)) m.takes.push(t);
      m.stamps.push(...g.stamps);
      m.selectors.push(...g.selectors);
      merged.set(key, m);
    }
    const outlined = new Set<Element>();
    for (const g of merged.values()) {
      const found = findMarked(g, this.host);
      // Only the outermost changed elements: a change inside a marked element shows on that element.
      const els = found.filter((el) => !found.some((o) => o !== el && o.contains(el)));
      if (!els.length) continue;
      const key = [...g.takes].sort().join(" ");
      els.forEach((el, i) => {
        if (outlined.has(el)) return;
        outlined.add(el);
        // By place in the group, not by element: an element that React puts in place of another keeps its outline.
        this.keep(`alt:${key}:${i}`, { el, box: h("div", { class: "box alt" }), pad: 4 });
      });
      const stamp = g.stamps[0];
      const what = stamp ? baseName(fileOf(stamp)) : (g.selectors[0] ?? "Styles");
      const label = h(
        "button",
        {
          class: "altlabel",
          type: "button",
          "aria-haspopup": "menu",
          "aria-expanded": String(s.altMenu === key),
          "aria-label": `Versions of ${what}`,
          on: {
            click: (e) => {
              e.stopPropagation();
              this.act.toggleAltMenu(key);
            },
          },
        },
        `${what} · ${g.takes.length + 1} versions ▾`,
      );
      // The group's label of the last draw stays, with the new content.
      const kept = patch(labels.get(key) ?? null, label);
      if (!kept.isConnected) this.root.append(kept);
      this.altGroups.push({ key, takes: g.takes, els, label: kept });
    }
    const open = this.altGroups.find((g) => g.key === s.altMenu);
    if (open) {
      const menu = patch(lastMenu, this.versionMenu(open.takes, s));
      if (!menu.isConnected) this.root.append(menu);
      this.menu = menu;
    }
  }

  /**
   * The versions of what a group of takes changed: Original and each take.
   * The page shows the newest run's shown take of the group, so that one
   * is checked. Original hides every shown take of the group in one press
   * (T-023): each ask with a take in the group shows the original.
   */
  private versionMenu(takes: TakeId[], s: LayerState): HTMLElement {
    const views = takes
      .map((id) => s.takes.find((t) => t.id === id))
      .filter((t): t is TakeView => Boolean(t))
      .sort((a, b) => a.no - b.no);
    const current = s.showing.findLast((id) => takes.includes(id)) ?? "";
    const item = (id: TakeId | "", label: string) =>
      h(
        "button",
        {
          type: "button",
          role: "menuitemradio",
          "aria-checked": String(id === current),
          // By take, and Original by its group: the menu of another group never keeps this item (T-038).
          "data-key": id ? `v-${id}` : `v-orig-${takes.join(",")}`,
          on: {
            click: (e) => {
              e.stopPropagation();
              if (id !== "") this.act.show(id);
              else if (current) this.act.hideTakes(takes);
            },
          },
        },
        h("span", null, label),
        h("span", { class: "on" }, id === current ? "Shown" : ""),
      );
    return h(
      "div",
      { class: "menu", role: "menu", "aria-label": "Versions" },
      item("", "Original"),
      views.map((t) => item(t.id, [takeRef(t, views, s.asks), t.label].filter(Boolean).join(" · "))),
      s.alt === "held" ? h("div", { class: "hint" }, `Release ${this.act.altKeyName()} to close`) : null,
    );
  }

  /**
   * Moves every drawing onto its element. The drawings are in page space
   * (space.ts), in viewport pixels, so the window scroll moves them with the
   * page before this runs again. An element's box is the part of it that its
   * scroll areas show (B6). A drawing of an element that stays put while the
   * window scrolls is fixed, and so is a part that the viewport's edge holds
   * (T-040). A page space where nothing shows takes no size.
   */
  position() {
    // An element that a frame outlines left the page, or a gone one is back: draw again now, in this frame (T-033).
    if (!this.redrawing && this.framesStale()) {
      this.redrawing = true;
      try {
        this.draw();
      } finally {
        this.redrawing = false;
      }
      return;
    }
    this.watchSizes();
    // The page spaces must not hold the document's size: read it without them.
    shrink(this.spaces);
    const frame = pageFrame(this.host);
    const read = pageRead();
    const seats = new Map<Element, Seat>();
    const seatOf = (el: Element): Seat => {
      let s = seats.get(el);
      if (!s) {
        s = el.isConnected ? seat(el, read) : { clip: null, fixed: false };
        seats.set(el, s);
      }
      return s;
    };
    const rects = new Map<Element, DOMRect>();
    // The part of the element that its scroll areas show. Hidden by them, it has no size.
    const rect = (el: Element) => {
      let r = rects.get(el);
      if (!r) {
        r = el.isConnected ? el.getBoundingClientRect() : new DOMRect();
        const clip = seatOf(el).clip;
        if (clip) {
          const v = within(r, clip);
          r = v ? new DOMRect(v.left, v.top, v.width, v.height) : new DOMRect(r.left, r.top, 0, 0);
        }
        rects.set(el, r);
      }
      return r;
    };
    /**
     * True when an element stays put while the window scrolls and its drawings are fixed. An element
     * in a sticky container is not: its drawings go in the container's lane, which sticks with it (T-040).
     */
    const stays = (el: Element) => {
      const s = seatOf(el);
      return s.fixed && !s.sticky;
    };
    /** An element's box if the page were `dy` pixels lower. An element that stays put does not move. */
    const rectAt = (el: Element, dy: number) => {
      const r = rect(el);
      return dy === 0 || stays(el) ? r : new DOMRect(r.left, r.top + dy, r.width, r.height);
    };
    /** The parts that the viewport's edge holds: they are fixed while it does (T-040). */
    const hold = new Set<HTMLElement>();
    // Every box is read before the first write: a read after a write would lay the page out again, once per outline (T-046).
    for (const d of [...this.drawn, ...this.temp]) rect(d.el);
    for (const d of [...this.drawn, ...this.temp]) {
      const r = rect(d.el);
      const visible = d.el.isConnected && (near(r) || (d.at !== undefined && r.width + r.height > 0));
      d.box.hidden = !visible;
      if (!visible) continue;
      if (d.at) {
        const p = d.at(r, d.box);
        if (!p) {
          d.box.hidden = true;
          continue;
        }
        d.box.style.left = `${Math.max(2, Math.min(p.left, innerWidth - 28))}px`;
        d.box.style.top = `${Math.max(2, p.top)}px`;
        // A comment pin held at the top edge.
        if (p.top <= 2) hold.add(d.box);
      } else {
        // The outline around the element, cut where its scroll areas end.
        const clip = seatOf(d.el).clip;
        const out = {
          left: r.left - d.pad,
          top: r.top - d.pad,
          width: r.width + d.pad * 2,
          height: r.height + d.pad * 2,
        };
        const b = (clip && within(out, clip)) || out;
        const box = new DOMRect(b.left, b.top, b.width, b.height);
        place(d.box, box);
        fitTag(d, box, 0, !stays(d.el));
      }
    }
    this.positionAlt(rect, rectAt, hold);
    this.positionFrames(rect, rectAt, hold);
    if (this.card) {
      const r = rect(this.card.el);
      let left = Math.max(8, Math.min(r.right - 260, innerWidth - 268));
      // Keep the card clear of the panel, which is drawn above the page layer.
      const panel = this.read().avoid;
      if (panel && left + 260 > panel.left) left = Math.max(8, panel.left - 268);
      const below = r.top + 18;
      const h0 = this.card.box.offsetHeight || 120;
      const top = (dy: number) => Math.max(8, Math.min(below + dy, innerHeight - h0 - 8));
      this.card.box.style.left = `${left}px`;
      this.card.box.style.top = `${top(0)}px`;
      if (held(top(0), top)) hold.add(this.card.box);
    }
    this.stayPut(
      (el) => (el ? stays(el) : false),
      hold,
      (el) => (el?.isConnected ? seatOf(el).sticky : undefined),
    );
    // The quick chat places itself here: each space then knows whether anything in it shows. It comes after the
    // bars and the card, and keeps off their boxes from this pass (quickRoom, T-044).
    this.act.positioned?.();
    for (const s of this.spaces) {
      const el = s.anchor?.();
      fit(s, frame, el ? seatOf(el).fixed : false);
    }
    // The lanes take viewport pixels in the layer's origin box, which is on the viewport now.
    for (const [el, lane] of this.lanes) fitLane(lane, el);
  }

  /**
   * Fixes each drawing of an element that stays put while the window
   * scrolls, as in a fixed container (space.ts), and each part in `hold`,
   * which the viewport's edge holds (T-040). The drawings of an element in
   * a sticky container go in that container's lane (T-040). The other
   * drawings scroll with the page. All keep the same viewport pixels, so a
   * switch between them does not move a drawing.
   */
  private stayPut(
    fixedAt: (el: Element | undefined) => boolean,
    hold: ReadonlySet<HTMLElement>,
    stickyOf: (el: Element | undefined) => Element | undefined,
  ) {
    const used = new Set<Element>();
    const active = this.root.isConnected ? (this.root.getRootNode() as ShadowRoot | Document).activeElement : null;
    const stay = (node: HTMLElement, el: Element | undefined) => {
      node.style.position = fixedAt(el) || hold.has(node) ? "fixed" : "";
      const sticky = stickyOf(el);
      let into = this.root;
      if (sticky) {
        used.add(sticky);
        let lane = this.lanes.get(sticky);
        if (!lane) {
          lane = makeLane();
          this.lanes.set(sticky, lane);
          this.root.append(lane.box);
        }
        into = lane.origin;
      }
      if (node.parentNode === into || !node.isConnected) return;
      // A move drops the focus: it goes back to the control that had it.
      const focused = active instanceof HTMLElement && node.contains(active) ? active : null;
      into.append(node);
      focused?.focus({ preventScroll: true });
    };
    for (const d of [...this.drawn, ...this.temp]) stay(d.box, d.el);
    for (const f of this.frames) stay(f.ctl, f.main ?? undefined);
    const c = this.takeCard;
    if (c) stay(c.el, this.frames.find((f) => f.run === c.run)?.main ?? undefined);
    for (const g of this.altGroups) stay(g.label, g.els[0]);
    if (this.menu) stay(this.menu, this.menuTargets()[0]);
    if (this.card) stay(this.card.box, this.card.el);
    for (const [sticky, lane] of this.lanes) {
      if (used.has(sticky)) continue;
      // A lane with no element of its container drawn goes; anything still in it goes back to the layer.
      this.root.append(...lane.origin.children);
      lane.box.remove();
      this.lanes.delete(sticky);
    }
  }

  /**
   * Puts each group's label beside the group's first element on screen
   * (frames.ts, labelSpots): outside the outline, and never on another
   * label. The version menu opens under its label.
   */
  private positionAlt(
    rect: (el: Element) => DOMRect,
    rectAt: (el: Element, dy: number) => DOMRect,
    hold: Set<HTMLElement>,
  ) {
    let menuAt: { left: number; top: number; held: boolean } | null = null;
    const open = this.read().altMenu;
    const pad = 4;
    const outline = (r: DOMRect): Box => ({
      left: r.left - pad,
      top: r.top - pad,
      width: r.width + pad * 2,
      height: r.height + pad * 2,
    });
    /** Each shown group's first element on screen, its elements on screen, and its label's size. */
    const groups: Array<{ first: Element; els: Element[]; size: { w: number; h: number } }> = [];
    const shown: typeof this.altGroups = [];
    for (const g of this.altGroups) {
      // The group's first element on screen: top first, then left.
      let first: { el: Element; r: DOMRect } | null = null;
      const els: Element[] = [];
      for (const el of g.els) {
        const r = rect(el);
        if (!shows(r)) continue;
        els.push(el);
        if (!first || r.top < first.r.top - 1 || (Math.abs(r.top - first.r.top) <= 1 && r.left < first.r.left))
          first = { el, r };
      }
      g.label.hidden = !first;
      if (!first) continue;
      groups.push({ first: first.el, els, size: { w: g.label.offsetWidth || 160, h: g.label.offsetHeight || 24 } });
      shown.push(g);
    }
    const v = {
      w: document.documentElement.clientWidth || innerWidth,
      h: document.documentElement.clientHeight || innerHeight,
    };
    /** The labels' spots if the page were `dy` pixels lower. */
    const spotsAt = (dy: number) =>
      labelSpots(
        groups.map(
          (g): LabelAsk => ({
            anchor: outline(rectAt(g.first, dy)),
            own: g.els.map((el) => outline(rectAt(el, dy))),
            size: g.size,
          }),
        ),
        v,
      );
    const spots = spotsAt(0);
    const moved = new Map<number, Box[]>();
    const at = (dy: number) => {
      let s = moved.get(dy);
      if (!s) {
        s = spotsAt(dy);
        moved.set(dy, s);
      }
      return s;
    };
    for (const [i, g] of shown.entries()) {
      const spot = spots[i]!;
      g.label.style.left = `${spot.left}px`;
      g.label.style.top = `${spot.top}px`;
      const still = held(spot.top, (dy) => at(dy)[i]!.top);
      if (still) hold.add(g.label);
      if (g.key === open) menuAt = { left: spot.left + spot.width - 220, top: spot.top + spot.height + 4, held: still };
    }
    if (this.menu) {
      this.menu.hidden = !menuAt;
      if (menuAt) {
        const h0 = this.menu.offsetHeight || 140;
        const base = menuAt;
        const top = (dy: number) => Math.max(2, Math.min(base.top + dy, innerHeight - h0 - 4));
        this.menu.style.left = `${Math.max(2, Math.min(menuAt.left, innerWidth - 224))}px`;
        this.menu.style.top = `${top(0)}px`;
        // The menu opens under its label: it is held with its label, or at an edge of its own.
        if (menuAt.held || held(top(0), top)) hold.add(this.menu);
      }
    }
  }

  /**
   * Puts each frame's bar or tag beside its main element (frames.ts,
   * placeBar), or beside the first element that shows when the main one
   * does not. The open bar goes first, then the tags of runs that work,
   * the folded bars and the queued asks; the newest first in each. So a
   * tag that appears never moves an open bar (T-032). Each one keeps off
   * the elements of the other asks and the ones placed before it when it
   * has room, and keeps the side it opened on, above or below, while that
   * side fits. When React has put new elements in place of a frame's
   * elements, position() finds them again by stamp first, in the same
   * frame (T-033). A frame whose elements are gone keeps its open bar at
   * its last place (placeGone). A bar that the viewport's edge holds goes
   * in `hold` (T-040).
   */
  private positionFrames(
    rect: (el: Element) => DOMRect,
    rectAt: (el: Element, dy: number) => DOMRect,
    hold: Set<HTMLElement>,
  ) {
    const v = {
      w: document.documentElement.clientWidth || innerWidth,
      h: document.documentElement.clientHeight || innerHeight,
    };
    const placed: Box[] = [];
    /** The placed bars that stay put while the window scrolls. */
    const still = new Set<Box>();
    /** The placed bars if the page were `dy` pixels lower. */
    const placedAt = (dy: number) => placed.map((b) => (still.has(b) ? b : lower(b, dy)));
    /** The bar or tag of each run, as placed. */
    const bars = new Map<RunId, Box>();
    const pad = 4;
    const outline = (r: DOMRect): Box => ({
      left: r.left - pad,
      top: r.top - pad,
      width: r.width + pad * 2,
      height: r.height + pad * 2,
    });
    /** The elements of each run on screen. */
    const onScreen = new Map<RunId, Element[]>(
      this.frames.map((f) => [f.run, f.els.filter((x) => x.isConnected && shows(rect(x)))]),
    );
    /** The outlines of the elements of the other runs, if the page were `dy` pixels lower. */
    const othersAt = (run: RunId, dy: number) =>
      [...onScreen].flatMap(([r, els]) => (r === run ? [] : els.map((x) => outline(rectAt(x, dy)))));
    const rank = (f: DrawnFrame) => {
      const k = CTL_KINDS.findIndex((c) => f.ctl.classList.contains(c));
      return k < 0 ? CTL_KINDS.length : k;
    };
    // Array sort is stable: within a kind, the newest run stays first.
    for (const f of [...this.frames].reverse().sort((a, b) => rank(a) - rank(b))) {
      if (!f.main) {
        this.placeGone(f, placed, bars);
        // It keeps its place in the viewport: the scroll must not move it (T-040).
        if (!f.ctl.hidden) {
          hold.add(f.ctl);
          const at = bars.get(f.run);
          if (at) still.add(at);
        }
        continue;
      }
      // Off screen, the bar stays beside the main element while most of it is on screen (T-033).
      const on = [f.main, ...f.els].find((x) => x.isConnected && shows(rect(x)));
      const el = on ?? (f.main.isConnected && hasBox(rect(f.main)) ? f.main : undefined);
      f.ctl.hidden = !el;
      if (!el) continue;
      // Measure the status line as shown: a draw may have hidden it.
      const stat = f.ctl.querySelector<HTMLElement>(":scope > .fstat");
      if (stat) stat.hidden = false;
      const bar = f.ctl.classList.contains("framebar");
      const kind = CTL_KINDS[rank(f)] ?? "";
      const kept = this.sides.get(f.run);
      const prefer = kept?.kind === kind ? kept.side : undefined;
      const size = {
        w: f.ctl.offsetWidth || 120,
        h: f.ctl.offsetHeight || 32,
        stat: stat?.offsetHeight ?? 0,
        // Expand shows only while the chat is closed: its slot counts always, so the tags stay put.
        slot: bar && !f.ctl.querySelector("[data-frame-expand]") ? BAR_EXPAND_W : 0,
      };
      /** The bar's spot if the page were `dy` pixels lower. */
      const spot = (dy: number) => {
        const near = placedAt(dy);
        const a = placeBar({ el: outline(rectAt(el, dy)), ...size }, v, prefer, [...othersAt(f.run, dy), ...near]);
        return { at: a, box: clearOf(a.box, near, v) };
      };
      const { at, box } = spot(0);
      if (stat) stat.hidden = !at.stat;
      // Before the bar is in `placed`: it must not keep off itself.
      const fixed = held(box.top, (dy) => spot(dy).box.top);
      placed.push(box);
      bars.set(f.run, box);
      if (fixed) {
        hold.add(f.ctl);
        still.add(box);
      }
      // The bar's status line sits on the side away from the element (styles.ts), so the row of tags stays put.
      f.ctl.dataset.side = at.side;
      // The side it opened on, above or below, stays while it fits (T-032).
      if (kept?.kind !== kind) {
        if (at.side === "above" || at.side === "below") this.sides.set(f.run, { kind, side: at.side });
        else this.sides.delete(f.run);
      }
      f.ctl.style.left = `${box.left}px`;
      f.ctl.style.top = `${box.top}px`;
      // The card may keep a bar that is mostly off screen (positionCard).
      if (!on) f.ctl.hidden = !mostlyOnScreen(box, v);
      const url = this.born.get(f.main) ?? location.href;
      if (!f.ctl.hidden) {
        this.lastAt.set(f.run, { left: box.left, top: box.top, url });
        this.setGround(f.run, f.main);
      }
    }
    // The quick chat keeps off the bars that show (T-044).
    const shown = new Set(this.frames.flatMap((f) => (f.ctl.hidden ? [] : [bars.get(f.run)])));
    this.barsPlaced = placed.filter((b) => shown.has(b)).map((box) => ({ box, still: still.has(box) }));
    this.positionCard(rect, bars, v, { rect: rectAt, placed: placedAt, others: othersAt, still, hold });
  }

  /**
   * The stamp of the nearest stamped element around a bar's main element
   * (T-041): the part of the page that the bar belongs to, such as a modal's
   * header or the page's head. None: the bar's element has none around it.
   */
  private setGround(run: RunId, main: Element) {
    const ground = stampedAbove(main)?.getAttribute(SRC_ATTR);
    if (ground) this.ground.set(run, ground);
    else this.ground.delete(run);
  }

  /**
   * True while the part of the page around a gone frame's main element is
   * still on the page, found by its stamp (T-041). A take that removes the
   * element leaves it; a modal that closes or a new page takes it away.
   */
  private grounded(run: RunId): boolean {
    const ground = this.ground.get(run);
    return ground === undefined || findMarked({ stamps: [ground] }, this.host, 1).length > 0;
  }

  /**
   * The bar of a frame whose elements are gone (T-033). The open bar stays
   * at its last place while the page has the same address and the part of
   * the page around its element is still there (T-041), so Keep, Skip and
   * [O] stay in reach, such as when the shown take removed the element.
   * On another page, after a modal closes, and for a tag, it hides until an
   * element is back.
   */
  private placeGone(f: DrawnFrame, placed: Box[], bars: Map<RunId, Box>) {
    const last = this.lastAt.get(f.run);
    const stay = f.open && last !== undefined && last.url === location.href && this.grounded(f.run);
    f.ctl.hidden = !stay;
    if (!last || !stay) return;
    const at = { left: last.left, top: last.top, width: f.ctl.offsetWidth || 120, height: f.ctl.offsetHeight || 32 };
    placed.push(at);
    bars.set(f.run, at);
    f.ctl.style.left = `${at.left}px`;
    f.ctl.style.top = `${at.top}px`;
  }

  /**
   * True when the frames no longer match the page (T-033): an element that
   * a frame outlines left it, or an element of a frame whose elements were
   * all gone is back. Also when the number of elements with the selected
   * stamps changed (T-041): a list that a filter made shorter grows again,
   * with new elements and the old ones in place. A draw then finds the
   * elements again by stamp.
   */
  private framesStale(): boolean {
    return this.frames.some(
      (f) =>
        f.els.some((el) => !el.isConnected) ||
        (f.again !== null && findMarked(f.again, this.host, 1).length > 0) ||
        (f.selected.length > 0 && findMarked({ stamps: f.selected }, this.host).length !== f.count),
    );
  }

  /** Watches the size of each element that the layer outlines, and of the card (T-033), and of the page (T-040). */
  private watchSizes() {
    for (const el of [document.documentElement, document.body]) {
      if (!el || !this.pageSize || this.pageSized.has(el)) continue;
      this.pageSize.observe(el);
      this.pageSized.add(el);
    }
    if (!this.sizes) return;
    const want = new Set<Element>();
    for (const d of this.drawn) want.add(d.el);
    for (const f of this.frames) for (const el of f.els) want.add(el);
    if (this.takeCard) want.add(this.takeCard.el);
    for (const el of this.sized) {
      if (want.has(el)) continue;
      this.sizes.unobserve(el);
      this.sized.delete(el);
    }
    for (const el of want) {
      if (this.sized.has(el)) continue;
      this.sizes.observe(el);
      this.sized.add(el);
    }
  }

  /**
   * Puts the card of a take's note outside its frame (card.ts, cardSpot):
   * right of the frame and its bar, else left, below or above them, else
   * where it covers the least. It keeps clear of every bar and tag in
   * `placed`, of the frames of the other asks, of the panel and of the
   * dock, and keeps the side it opened on while that side has room
   * (T-032). While the page scrolls, it keeps the side where it is, and
   * holds its place for a moment when that side has no room (T-042). The
   * frame is the selected elements' box, 4 px around them, as drawn. When
   * the shown take removed them, it is their last place beside the bar.
   * A card that the viewport's edge holds goes in `near.hold` (T-040).
   */
  private positionCard(
    rect: (el: Element) => DOMRect,
    bars: ReadonlyMap<RunId, Box>,
    v: { w: number; h: number },
    near: {
      /** An element's box if the page were `dy` pixels lower. */
      rect: (el: Element, dy: number) => DOMRect;
      /** Every bar and tag as placed, if the page were `dy` pixels lower. */
      placed: (dy: number) => Box[];
      /** The outlines of the other runs' elements, if the page were `dy` pixels lower. */
      others: (run: RunId, dy: number) => Box[];
      /** The bars that stay put while the window scrolls. */
      still: ReadonlySet<Box>;
      hold: Set<HTMLElement>;
    },
  ) {
    const c = this.takeCard;
    if (!c) return;
    if (this.cardHeld) {
      // The pointer holds the card where it is: it stays fixed when it was.
      if (c.el.style.position === "fixed") near.hold.add(c.el);
      return;
    }
    const f = this.frames.find((x) => x.run === c.run);
    const shown = f && !f.ctl.hidden ? f.els.filter((x) => x.isConnected && shows(rect(x))) : [];
    const bar = bars.get(c.run) ?? null;
    const pad = 4;
    /** The frame if the page were `dy` pixels lower (T-040). */
    let frameAt: ((dy: number) => Box) | null = null;
    if (shown.length > 0) {
      frameAt = (dy) => {
        const rs = shown.map((x) => near.rect(x, dy));
        const left = Math.min(...rs.map((r) => r.left)) - pad;
        const top = Math.min(...rs.map((r) => r.top)) - pad;
        return {
          left,
          top,
          width: Math.max(...rs.map((r) => r.right)) + pad - left,
          height: Math.max(...rs.map((r) => r.bottom)) + pad - top,
        };
      };
      const fb = frameAt(0);
      // Where the frame is from its bar: the card of a take that removes the element goes there (A2-8).
      if (bar) this.cardGone = { run: c.run, ...fb, left: fb.left - bar.left, top: fb.top - bar.top };
    } else if (f && !f.main && !f.ctl.hidden && bar) {
      // The take removed the frame's elements, and the bar stays at its last place (placeGone): the card
      // goes beside the element's last place, else beside the bar (T-042, A2-8). The bar is fixed, so is this.
      const g = this.cardGone?.run === c.run ? this.cardGone : null;
      const fb = g ? { ...g, left: bar.left + g.left, top: bar.top + g.top } : { ...bar };
      frameAt = () => fb;
    }
    if (!f || !frameAt) return this.cardOffScreen(c, f, rect, v);
    const frameBox = frameAt(0);
    c.el.hidden = false;
    const s = this.read();
    /**
     * What the card keeps clear of, if the page were `dy` pixels lower. The panel and the dock stay put. The
     * quick chat is not in it: the card goes first, and the quick chat keeps off the card (T-044).
     */
    const roomAt = (dy: number): CardRoom => ({
      bars: near.placed(dy),
      frames: near.others(c.run, dy),
      panel: s.avoid,
      dock: s.dock ?? null,
    });
    // Measure the card at its own width and layout: a card that narrowed into a strip last time is taller.
    c.el.style.width = "";
    c.el.classList.remove("narrow");
    // The chips row of a moved option has its room already, so the card does not move when it shows (A2-5).
    const chips = c.chipsRoom();
    const size = { w: c.el.offsetWidth || CARD_W, h: (c.el.offsetHeight || 240) + chips };
    // In a strip, measure the card at the strip's width, so it is placed once at its real height.
    const heights = new Map<number, number>();
    const heightAt = (width: number) => {
      let ht = heights.get(width);
      if (ht === undefined) {
        c.el.style.width = `${width}px`;
        c.el.classList.add("narrow");
        ht = (c.el.offsetHeight || size.h) + chips;
        heights.set(width, ht);
      }
      return ht;
    };
    const scrolling = this.root.classList.contains("scrolling");
    const card = { run: c.run, take: c.take, now: performance.now(), frame: frameBox, scrolling };
    const prefer = keptSpot(this.cardAt, card);
    /** The card's spot if the page were `dy` pixels lower (T-040). */
    const spot = (dy: number) => {
      const b = bar && !near.still.has(bar) ? lower(bar, dy) : bar;
      return cardSpot(frameAt!(dy), b, size, v, roomAt(dy), { ...(prefer ? { prefer } : {}), heightAt });
    };
    let at = spot(0);
    const fixed = held(at.top, (dy) => spot(dy).top);
    const next = nextCardMemory(this.cardAt, at, card);
    this.cardAt = next.mem;
    const off = this.cardOff?.run === c.run ? this.cardOff : null;
    clearTimeout(this.cardHoldTimer);
    if (next.hold && off) {
      // The page scrolls past something that takes the card's side for a moment: the card stays beside its frame (B2-2).
      const { width: _w, ...kept } = next.mem.cur;
      at = {
        ...kept,
        left: frameBox.left + off.dx,
        top: frameBox.top + off.dy,
        ...(off.narrow ? { width: off.w } : {}),
      };
      this.cardHoldTimer = window.setTimeout(() => this.schedule(), next.wait + 1);
    } else if (fixed) near.hold.add(c.el);
    c.el.style.width = at.width ? `${at.width}px` : "";
    c.el.classList.toggle("narrow", Boolean(at.width));
    c.el.style.left = `${at.left}px`;
    c.el.style.top = `${at.top}px`;
    c.el.dataset.side = at.side;
    // Off screen, the card keeps this place beside the frame (cardOffScreen, T-033).
    const w = at.width ?? Math.min(size.w, v.w);
    const h = c.el.offsetHeight || size.h;
    this.cardOff = {
      run: c.run,
      dx: at.left - frameBox.left,
      dy: at.top - frameBox.top,
      w,
      h,
      narrow: Boolean(at.width),
    };
  }

  /** True when the card of a take's note is fixed: the viewport's edge holds it, or its element stays put (T-040). */
  cardFixed(): boolean {
    return this.takeCard?.el.style.position === "fixed";
  }

  /**
   * The card of a take's note as placed last, in viewport pixels, or null
   * (T-042, T-044): the quick chat keeps off it. It comes from the card's
   * style, not its box on screen: in position(), the page spaces are fit
   * after the quick chat is placed, so the box on screen is still off by
   * the scroll since the last fit.
   */
  cardBox(): Box | null {
    const el = this.takeCard?.el;
    if (!el || el.hidden || !el.isConnected || el.offsetWidth === 0) return null;
    const left = Number.parseFloat(el.style.left);
    const top = Number.parseFloat(el.style.top);
    if (Number.isNaN(left) || Number.isNaN(top)) return null;
    return { left, top, width: el.offsetWidth, height: el.offsetHeight };
  }

  /**
   * What the quick chat keeps off, if the page were `dy` pixels lower
   * (T-044): the bars and tags that show and the card of a take's note, as
   * placed in this frame. The card and the bars are placed before the
   * quick chat (position()), so the quick chat never reads a box from an
   * earlier frame. A part that stays put while the window scrolls does not
   * move.
   */
  quickRoom(): (dy: number) => QuickRoom {
    const card = this.cardBox();
    const cardStill = this.cardFixed();
    const bars = this.barsPlaced;
    return (dy) => ({
      bars: bars.map((b) => (b.still || dy === 0 ? b.box : lower(b.box, dy))),
      card: card && !cardStill && dy !== 0 ? lower(card, dy) : card,
    });
  }

  /**
   * The card of a frame whose elements are all off screen (T-033). It keeps
   * its place beside the frame from when the frame was on screen, so it
   * scrolls away with the page, and it shows while most of it is on screen.
   * While it shows, its frame's bar shows too.
   */
  private cardOffScreen(
    c: DrawnCard,
    f: DrawnFrame | undefined,
    rect: (el: Element) => DOMRect,
    v: { w: number; h: number },
  ) {
    const at = this.cardOff;
    const els = f && at?.run === c.run ? f.els.filter((x) => x.isConnected) : [];
    const rs = els.map(rect).filter(hasBox);
    if (!f || !at || rs.length === 0) {
      c.el.hidden = true;
      return;
    }
    const pad = 4;
    const left = Math.min(...rs.map((r) => r.left)) - pad + at.dx;
    const top = Math.min(...rs.map((r) => r.top)) - pad + at.dy;
    c.el.style.left = `${left}px`;
    c.el.style.top = `${top}px`;
    c.el.hidden = !mostlyOnScreen({ left, top, width: at.w, height: at.h }, v);
    if (!c.el.hidden) f.ctl.hidden = false;
  }

  /** Moves the drawings on the next frame. Many calls in one frame move them once. */
  schedule() {
    if (this.frameId) return;
    this.frameId = requestAnimationFrame(() => {
      this.frameId = 0;
      this.position();
    });
  }

  /**
   * Follows a CSS transition or keyframe animation of the app (T-033,
   * T-041). Both move elements with no change to the DOM, such as a lift
   * on :hover or a drawer that slides in. While one runs that can move a
   * drawing (moves), the layer places its drawings on every frame until it
   * ends; when any one ends, once more. A motion that moves no drawing is
   * not followed, so a looping one elsewhere on the page costs nothing.
   */
  follow(e: TransitionEvent | AnimationEvent) {
    if (!this.busy()) return;
    if (e.type !== "transitionrun" && e.type !== "animationstart") return this.schedule();
    const el = e.target;
    if (!(el instanceof Element) || !this.moves(el, e)) return;
    this.followUntil = Math.max(this.followUntil, performance.now() + timeLeft(el, e.type === "animationstart"));
    if (this.followId) return;
    const tick = () => {
      this.followId = 0;
      this.position();
      if (performance.now() < this.followUntil) this.followId = requestAnimationFrame(tick);
    };
    this.followId = requestAnimationFrame(tick);
  }

  /**
   * True when the motion of an element can move a drawing (T-041): the
   * element is one that the layer draws on, or holds one, such as a drawer
   * that slides in. The elements that a gone frame or a gone selection
   * looks for count too: the drawer brings them back. Any other element
   * counts only when its motion changes the layout, such as a height that
   * grows above a drawing.
   */
  private moves(el: Element, e: TransitionEvent | AnimationEvent): boolean {
    const holds = (x: Element) => x === el || el.contains(x);
    const back = (gone: Element) => {
      const stamp = gone.getAttribute(SRC_ATTR);
      const sel = stamp ? `[${SRC_ATTR}="${CSS.escape(stamp)}"]` : "";
      return sel !== "" && (el.matches(sel) || el.querySelector(sel) !== null);
    };
    if ([...this.drawn, ...this.temp].some((d) => (d.el.isConnected ? holds(d.el) : back(d.el)))) return true;
    if (this.card && holds(this.card.el)) return true;
    for (const f of this.frames) {
      if (f.els.some(holds)) return true;
      if (f.again !== null && findMarked(f.again, this.host).some(holds)) return true;
    }
    return shiftsLayout(el, e);
  }

  /**
   * The page or a scroll area in it scrolled: the drawings move on the next
   * frame. Until the scroll rests, the hover box jumps to its next element
   * and does not glide (B8, styles.ts).
   */
  scrolled() {
    this.root.classList.add("scrolling");
    clearTimeout(this.scrollTimer);
    this.scrollTimer = window.setTimeout(() => {
      this.root.classList.remove("scrolling");
      // The card of a take's note may go back to the spot it opened on, once, when the scroll rests (T-042).
      if (this.cardAt && this.cardAt.cur !== this.cardAt.at) this.schedule();
    }, SCROLL_REST);
    this.schedule();
  }

  /** The elements of the group whose version menu is open, or none. */
  menuTargets(): Element[] {
    const open = this.read().altMenu;
    return open ? (this.altGroups.find((g) => g.key === open)?.els ?? []) : [];
  }

  /** True when something is drawn that must follow the page. */
  busy(): boolean {
    return this.drawn.length > 0 || this.temp.length > 0 || this.frames.length > 0;
  }

  /**
   * Flashes the elements of a write once, in the mark colour: an outline
   * and tint that fade in 720 ms, with an "updated" tag on the first. With
   * reduced motion, a still outline for 0.9 s.
   */
  flash(marks: Marks): number {
    const still = reducedMotion();
    const found = findMarked(marks, this.host).filter((el) => shows(el.getBoundingClientRect()) || !hasLayout());
    // A write inside a frame does not outline the elements it changed: the
    // frame pulses once, so the change inside it shows clean.
    const framed = this.frames.flatMap((f) => f.els);
    const pulse = new Set<Element>();
    const els = found.filter((el) => {
      const around = framed.find((fr) => fr === el || fr.contains(el) || el.contains(fr));
      if (around) pulse.add(around);
      return !around;
    });
    for (const fr of pulse) {
      this.addTemp(
        { el: fr, box: h("div", { class: "box framepulse", "data-pulse": "" }), pad: 4 },
        still ? MOTION.stillFlash : MOTION.flash,
      );
    }
    els.forEach((el, i) => {
      const box = h(
        "div",
        { class: "box flash", "data-flash": "" },
        i === 0 ? h("span", { class: "updated" }, "updated") : null,
      );
      this.addTemp({ el, box, pad: 6 }, still ? MOTION.stillFlash : MOTION.flash);
    });
    this.position();
    return els.length + pulse.size;
  }

  /** Hides the seam of a take switch: a short unblur over the switched elements. Nothing with reduced motion. */
  swap(els: Element[]) {
    if (reducedMotion()) return;
    for (const el of els.slice(0, MAX_PER_MARK)) {
      this.addTemp({ el, box: h("div", { class: "box swap" }), pad: 4 }, MOTION.swap);
    }
    this.position();
  }

  private addTemp(d: Drawn, ms: number) {
    // React may put a new element in place of this one while the flash or the unblur plays,
    // as a take switch does: the drawing goes on there, found by its stamp and place (T-031).
    const stamp = d.el.getAttribute(SRC_ATTR);
    const nth = stamp ? sameStamp(stamp).indexOf(d.el) : -1;
    let live = true;
    const follow = () => {
      if (!live || !stamp) return;
      const again = d.el.isConnected ? null : sameStamp(stamp)[nth];
      if (again) {
        d.el = again;
        this.position();
      }
      requestAnimationFrame(follow);
    };
    if (nth >= 0) requestAnimationFrame(follow);
    this.root.append(d.box);
    this.temp.push(d);
    setTimeout(() => {
      live = false;
      d.box.remove();
      this.temp = this.temp.filter((x) => x !== d);
    }, ms + 40);
  }
}

/** The page's elements with a stamp, in page order. */
function sameStamp(stamp: string): Element[] {
  return [...document.querySelectorAll(`[${SRC_ATTR}="${CSS.escape(stamp)}"]`)];
}

/**
 * How long the CSS transitions, or the CSS keyframe animations, of an
 * element still run, in milliseconds, with their delay (T-041). The layer
 * follows each one to its end. An endless animation counts one round: the
 * layer does not place on every frame for good.
 */
function timeLeft(el: Element, animation: boolean): number {
  if (typeof el.getAnimations !== "function") return 0;
  const kind = animation ? globalThis.CSSAnimation : globalThis.CSSTransition;
  if (typeof kind !== "function") return 0;
  let most = 0;
  for (const a of el.getAnimations()) {
    if (!(a instanceof kind)) continue;
    const t = a.effect?.getComputedTiming();
    if (!t) continue;
    const end = Number(t.endTime);
    const stop = Number.isFinite(end) ? end : Number(t.delay ?? 0) + Number(t.duration ?? 0);
    const left = stop - Number(a.currentTime ?? 0);
    if (Number.isFinite(left)) most = Math.max(most, left);
  }
  return most;
}

/**
 * CSS properties whose motion moves no other element: it changes only how
 * an element looks, not where the elements around it sit.
 */
const PAINT_ONLY = new Set([
  "transform",
  "translate",
  "rotate",
  "scale",
  "opacity",
  "visibility",
  "color",
  "background",
  "background-color",
  "background-position",
  "border-color",
  "outline",
  "outline-color",
  "box-shadow",
  "text-shadow",
  "filter",
  "backdrop-filter",
  "clip-path",
  "fill",
  "stroke",
]);

/** The keys of a keyframe that name no CSS property. */
const NOT_PROPS = new Set(["offset", "computedOffset", "easing", "composite"]);

/**
 * True when a CSS transition or keyframe animation can move other
 * elements (T-041): it changes a property other than the PAINT_ONLY ones,
 * such as a height or a margin.
 */
function shiftsLayout(el: Element, e: TransitionEvent | AnimationEvent): boolean {
  if ("propertyName" in e) return !PAINT_ONLY.has(e.propertyName);
  if (typeof el.getAnimations !== "function" || typeof globalThis.CSSAnimation !== "function") return false;
  for (const a of el.getAnimations()) {
    if (!(a instanceof CSSAnimation) || a.animationName !== e.animationName) continue;
    const effect = a.effect;
    if (!effect || !("getKeyframes" in effect)) continue;
    for (const frame of (effect as KeyframeEffect).getKeyframes())
      for (const key of Object.keys(frame)) {
        if (NOT_PROPS.has(key)) continue;
        if (!PAINT_ONLY.has(key.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`))) return true;
      }
  }
  return false;
}

/** False in a DOM with no layout (tests): every box is zero there. */
export function hasLayout(): boolean {
  const r = document.documentElement.getBoundingClientRect();
  return r.width > 0 || r.height > 0;
}
