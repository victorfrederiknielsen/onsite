// The card of a take's note (T-030): outside the frame, next to the bar.
// It shows the agent's note card (a title, a muted why line and a few
// points), the take's options, and a line to refine the take. A moved
// option asks Onsite to rewrite that value in the take's file; the page
// updates by HMR. The card sets nothing on the app's elements. Every text
// of the agent goes in as text, never as HTML.

import type { OptionValue, OptionView, RunId, TakeId, TakeView } from "@onsite/core";
import type { Box, Viewport } from "./dock.ts";
import { h, svg } from "./dom.ts";
import { ICONS } from "./icons.ts";
import { takeName } from "./words.ts";

/** The card's width, in pixels. */
export const CARD_W = 320;
/** The space between the frame or the bar and the card, in pixels. */
export const CARD_GAP = 12;
/** The least space between the card and the viewport's edge, in pixels. */
export const CARD_EDGE = 8;
/** The narrowest card, in pixels: in a strip beside the frame, such as over a sidebar, the card narrows to this. */
export const CARD_MIN_W = 160;

/** What the card asks the overlay to do. */
export interface CardActions {
  /** Closes the card: the choice holds for every bar until the person opens a card again. */
  closeCard(): void;
  /** Moves an option of a take. Resolves false when Onsite refused the move. */
  setOption(take: TakeView, option: string, value: OptionValue): Promise<boolean>;
  /** Sends an ask that refines the take. Resolves false when Onsite refused it. */
  refine(take: TakeView, message: string): Promise<boolean>;
}

/** A value as the card shows it: a choice's label, or a range's number with its unit, such as "320 ms". */
export function optionText(o: OptionView, v: OptionValue): string {
  if (o.kind === "choice") return o.values.find((x) => x.value === v)?.label ?? String(v);
  if (o.unit === "") return String(v);
  return o.unit === "%" ? `${v}%` : `${v} ${o.unit}`;
}

/**
 * The ask of a refine from the card: "Refine take 2.", then each moved
 * option with its value, then the person's words. Empty when there is
 * neither a moved option nor a word: the card then sends nothing.
 */
export function refineText(
  no: number,
  moved: Array<{ option: OptionView; value: OptionValue }>,
  words: string,
): string {
  const said = words.trim();
  if (moved.length === 0 && said === "") return "";
  const chips = moved.map((m) => `${m.option.label}: ${optionText(m.option, m.value)}`).join(", ");
  return [`Refine take ${no}.`, chips ? `${chips}.` : "", said].filter(Boolean).join(" ");
}

/** A point of the note: `**bold**` spans as strong elements, the rest as text. Never HTML. */
export function boldText(s: string): Array<Node | string> {
  const out: Array<Node | string> = [];
  let at = 0;
  for (const m of s.matchAll(/\*\*(.+?)\*\*/g)) {
    if (m.index > at) out.push(s.slice(at, m.index));
    out.push(h("strong", null, m[1]!));
    at = m.index + m[0].length;
  }
  if (at < s.length) out.push(s.slice(at));
  return out;
}

/** True when a take has a note to show: a card, or a plain note from a log before T-030. */
export const hasNote = (t: TakeView | undefined): t is TakeView => Boolean(t && (t.card || t.note));

/**
 * What decides the card's content, apart from the options' values: the
 * card is built again only when this changes. So a slider that the person
 * drags, and the words in the refine line, survive a state update.
 */
export function cardKey(t: TakeView): string {
  const opts = (t.options ?? []).map(({ value: _v, ...o }) => o);
  return JSON.stringify([t.id, t.card ?? null, t.card ? "" : (t.note ?? ""), t.card ? "" : (t.label ?? ""), opts]);
}

/** A card on the page: its element, and how to give it a newer state of its take. */
export interface DrawnCard {
  run: RunId;
  take: TakeId;
  key: string;
  el: HTMLElement;
  /** Shows the take's option values now, and turns the options off while the page shows the original. */
  sync(take: TakeView, off: boolean): void;
}

/**
 * The card of a take's note. The title, the why line in muted text, the
 * points with orange markers, then "Options": a choice as small buttons,
 * a range as a slider with its value. A moved option shows its value in
 * orange. At the bottom, chips for the moved options and a line to refine
 * the take. With `off`, the page shows the original: the options are off.
 */
export function renderTakeCard(run: RunId, take: TakeView, off: boolean, act: CardActions): DrawnCard {
  let current = take;
  let isOff = off;
  /** The values that the person set here and Onsite has not answered yet. */
  const pending = new Map<string, OptionValue>();
  /** The value of each option as the card shows it. */
  const shown = new Map<string, OptionValue>();
  /** The range that the person drags now: a state update does not move it. */
  let dragging = "";
  const name = takeName(take.no);
  const options = take.options ?? [];
  const title = take.card?.title ?? (take.label || name);

  const chips = h("div", { class: "tchips", "data-card-chips": "" });
  const input = h("input", {
    type: "text",
    placeholder: `Refine ${name.toLowerCase()}`,
    "aria-label": `Refine ${name.toLowerCase()}`,
    autocomplete: "off",
    "data-card-refine": "",
  });
  const moved = () =>
    options.flatMap((o) => {
      const v = shown.get(o.id) ?? o.value;
      return v === o.default ? [] : [{ option: o, value: v }];
    });
  const drawChips = () => {
    chips.replaceChildren(
      ...moved().map((m) => h("span", { class: "tchip" }, `${m.option.label}: ${optionText(m.option, m.value)}`)),
    );
    chips.hidden = chips.childElementCount === 0;
  };

  /** Each option's row, with the function that shows a value in it. */
  const rows = options.map((o) => {
    const id = `os-opt-${o.id}`;
    if (o.kind === "range") {
      const range = h("input", {
        type: "range",
        id,
        min: o.min,
        max: o.max,
        step: o.step,
        value: String(o.value),
        "data-option": o.id,
      });
      const out = h("output", { for: id }, optionText(o, o.value));
      const show = (v: OptionValue) => {
        if (dragging !== o.id) range.value = String(v);
        out.textContent = optionText(o, v);
        out.classList.toggle("moved", v !== o.default);
      };
      range.addEventListener("pointerdown", () => {
        dragging = o.id;
      });
      range.addEventListener("input", () => {
        const v = Number(range.value);
        shown.set(o.id, v);
        out.textContent = optionText(o, v);
        out.classList.toggle("moved", v !== o.default);
        drawChips();
      });
      // The value goes to Onsite when the person lets go, or on each key press.
      range.addEventListener("change", () => {
        dragging = "";
        void move(o, Number(range.value));
      });
      const row = h("div", { class: "op", "data-op": o.id }, h("label", { for: id }, o.label), range, out);
      return { o, row, show, inputs: [range] as HTMLElement[] };
    }
    const buttons = o.values.map((v) =>
      h(
        "button",
        {
          type: "button",
          "aria-pressed": String(v.value === o.value),
          "data-option": o.id,
          "data-value": v.value,
          on: {
            click: () => {
              if (isOff) return;
              void move(o, v.value);
            },
          },
        },
        v.label,
      ),
    );
    const show = (val: OptionValue) => {
      for (const [i, b] of buttons.entries()) {
        const on = o.values[i]!.value === val;
        b.setAttribute("aria-pressed", String(on));
        b.classList.toggle("moved", on && val !== o.default);
      }
    };
    const row = h(
      "div",
      { class: "op", "data-op": o.id },
      h("span", { class: "oplabel", id }, o.label),
      h("div", { class: "choices", role: "group", "aria-labelledby": id }, buttons),
    );
    return { o, row, show, inputs: buttons as HTMLElement[] };
  });

  /** Shows a value at once, and asks Onsite to write it. */
  async function move(o: OptionView, v: OptionValue) {
    if (isOff) return;
    shown.set(o.id, v);
    rows.find((r) => r.o.id === o.id)?.show(v);
    drawChips();
    if (v === current.options?.find((x) => x.id === o.id)?.value) return;
    pending.set(o.id, v);
    const ok = await act.setOption(current, o.id, v);
    if (pending.get(o.id) === v) pending.delete(o.id);
    // A refused move shows the take's value again.
    if (!ok) sync(current, isOff);
  }

  function sync(t: TakeView, offNow: boolean) {
    current = t;
    isOff = offNow;
    for (const r of rows) {
      const now = t.options?.find((x) => x.id === r.o.id)?.value ?? r.o.value;
      const want = pending.get(r.o.id);
      if (want !== undefined && want === now) pending.delete(r.o.id);
      const v = pending.get(r.o.id) ?? now;
      shown.set(r.o.id, v);
      r.show(v);
      for (const el of r.inputs) {
        if (offNow) el.setAttribute("disabled", "");
        else el.removeAttribute("disabled");
      }
    }
    el.classList.toggle("off", offNow);
    drawChips();
  }

  const form = h(
    "form",
    {
      class: "tin",
      on: {
        submit: (e) => {
          e.preventDefault();
          const text = refineText(current.no, moved(), input.value);
          if (!text) {
            input.focus();
            return;
          }
          void act.refine(current, text).then((ok) => {
            if (ok) input.value = "";
          });
        },
      },
    },
    input,
    h(
      "button",
      { class: "fib send", type: "submit", "aria-label": "Send", title: "Send", "data-card-send": "" },
      svg(ICONS.send),
    ),
  );

  const body = take.card
    ? [
        h("p", { class: "why" }, take.card.why),
        h(
          "ul",
          null,
          take.card.points.map((p) => h("li", null, boldText(p))),
        ),
      ]
    : // A note from a log before T-030: one paragraph, with the take's label as the title.
      [h("p", { class: "text" }, take.note ?? "")];

  const el = h(
    "div",
    {
      class: "tcard",
      role: "dialog",
      "aria-label": `Note on ${name.toLowerCase()}`,
      "data-tcard": run,
      "data-take": take.id,
    },
    h(
      "div",
      { class: "tch" },
      h("h3", null, title),
      h(
        "button",
        {
          class: "fib tclose",
          type: "button",
          "aria-label": "Close the note",
          title: "Close the note",
          "data-card-close": "",
          on: { click: () => act.closeCard() },
        },
        svg(ICONS.skip),
      ),
    ),
    h(
      "div",
      { class: "tcb" },
      body,
      rows.length > 0
        ? h(
            "div",
            { class: "opts" },
            h("h4", null, "Options"),
            rows.map((r) => r.row),
          )
        : null,
    ),
    h("div", { class: "tcf" }, chips, form),
  );
  sync(take, off);
  return { run, take: take.id, key: cardKey(take), el, sync };
}

const overlaps = (a: Box, b: Box) =>
  a.left < b.left + b.width && a.left + a.width > b.left && a.top < b.top + b.height && a.top + a.height > b.top;

/** The area that two boxes share, in square pixels. */
const shared = (a: Box, b: Box) =>
  Math.max(0, Math.min(a.left + a.width, b.left + b.width) - Math.max(a.left, b.left)) *
  Math.max(0, Math.min(a.top + a.height, b.top + b.height) - Math.max(a.top, b.top));

/** True when `a` holds all of `b`. */
const holds = (a: Box, b: Box) =>
  a.left <= b.left && a.top <= b.top && a.left + a.width >= b.left + b.width && a.top + a.height >= b.top + b.height;

/** The distance between two boxes along x plus the distance along y; 0 when they touch or overlap. */
const apart = (a: Box, b: Box) =>
  Math.max(0, b.left - (a.left + a.width), a.left - (b.left + b.width)) +
  Math.max(0, b.top - (a.top + a.height), a.top - (b.top + b.height));

/** The smallest box that holds both boxes. */
function union(a: Box, b: Box): Box {
  const left = Math.min(a.left, b.left);
  const top = Math.min(a.top, b.top);
  return {
    left,
    top,
    width: Math.max(a.left + a.width, b.left + b.width) - left,
    height: Math.max(a.top + a.height, b.top + b.height) - top,
  };
}

/**
 * Where the card sits, and on which side of the frame. "least" is the last
 * resort: no spot was free, so the card sits where it covers the least.
 */
export type CardSide = "right" | "left" | "below" | "above" | "least";

/** A place for the card. `width` is set when the card narrows into a strip. */
export interface CardSpot {
  left: number;
  top: number;
  side: CardSide;
  width?: number;
  /** Which spot on its side: the edge and the row that the card lines up with, such as "block/bar". */
  key?: string;
}

/** What the card keeps clear of, besides its own frame (T-032). */
export interface CardRoom {
  /** The bars and tags of every frame, the card's own bar too. */
  bars: Box[];
  /** The frames of the other asks. */
  frames: Box[];
  /** The panel at the place where it ends up, while it is open. */
  panel: Box | null;
}

/** What else decides the card's place (T-032). */
export interface CardSpotOptions {
  /** Where the card opened: that spot, then that side, come first while they have room, also narrowed. */
  prefer?: Pick<CardSpot, "side" | "key">;
  /** The card's height at a narrower width, as measured. Without it, an estimate from the text that wraps. */
  heightAt?: (width: number) => number;
}

/**
 * How much a covered pixel counts when no spot is free. The panel counts
 * most: it is drawn over the card, so a card under it cannot be read. A
 * covered bar loses its controls. A covered frame hides part of a change.
 */
const COVER = { panel: 8, bar: 4, own: 2, frame: 1 };

/**
 * Where the card sits for a frame (T-030, T-032). The frame and its bar
 * count as one block: the card goes right of the block, else left of it,
 * else below it, else above it. So a bar that is wider than its element
 * does not push the card to another side when the element's width changes.
 * Right and left line the card up with the block's top, else the frame's
 * top, else just under the bar; then they try the frame's own edge, next
 * to a bar that sticks out. A spot is free when the whole card fits inside
 * the viewport, off its own frame, the bars, the frames of other asks and
 * the panel. When the strip right or left is narrower than the card but at
 * least CARD_MIN_W, such as a sidebar beside a frame on the whole page, the
 * card narrows into it: `width` says how wide. The spot and the side that
 * the card opened on (`prefer`) come first, so a change on the page, such
 * as the panel that closes, does not move the card while it has room
 * there. When no spot is
 * free, the card goes where it covers the least: the panel and the bars
 * count most, and it never sits inside its own frame while another spot
 * exists. The card is at most as tall as the viewport allows; it scrolls
 * inside.
 */
export function cardSpot(
  frame: Box,
  bar: Box | null,
  size: { w: number; h: number },
  v: Viewport,
  room: CardRoom,
  opts: CardSpotOptions = {},
): CardSpot {
  type Side = Exclude<CardSide, "least">;
  const g = CARD_GAP;
  const m = CARD_EDGE;
  const w = Math.min(size.w, v.w - m * 2);
  // The frame and its bar as one block.
  const c = bar ? union(frame, bar) : frame;
  const panel = room.panel;
  const hard = [...room.bars, ...room.frames, ...(panel ? [panel] : [])];
  const heights = new Map<number, number>();
  /** The card's height at a width: its own at its own width, else measured or estimated. */
  const tall = (cw: number): number => {
    if (cw >= w) return Math.min(size.h, v.h - m * 2);
    let ht = heights.get(cw);
    if (ht === undefined) {
      ht = Math.min(opts.heightAt?.(cw) ?? Math.ceil((size.h * w) / cw), v.h - m * 2);
      heights.set(cw, ht);
    }
    return ht;
  };
  const box = (left: number, top: number, cw: number): Box => ({ left, top, width: cw, height: tall(cw) });
  const clampX = (x: number, cw: number) => Math.max(m, Math.min(x, v.w - cw - m));
  const clampY = (y: number, ht: number) => Math.max(m, Math.min(y, v.h - ht - m));
  const free = (b: Box) =>
    b.left >= m &&
    b.top >= m &&
    b.left + b.width <= v.w - m &&
    b.top + b.height <= v.h - m &&
    !overlaps(b, frame) &&
    !hard.some((a) => overlaps(b, a));
  /** A spot to try, with its key: the edge and the row that it lines up with. */
  type Try = { box: Box; key: string };
  /** The values with their names, once each: a later name with the same value goes. */
  const once = (named: Array<[string, number]>) =>
    named.filter(([, x], i) => !named.slice(0, i).some(([, y]) => y === x));
  /** The rows of a card beside the block: the block's top, the frame's top, and just under the bar. */
  const rows = (ht: number) =>
    once([
      ["block", clampY(c.top, ht)],
      ["frame", clampY(frame.top, ht)],
      ...(bar ? [["bar", clampY(bar.top + bar.height + g, ht)] as [string, number]] : []),
    ]);
  /** The right or left edge of the block, then of the frame. */
  const edges = (side: "right" | "left") =>
    once(
      side === "right"
        ? [
            ["block", c.left + c.width],
            ["frame", frame.left + frame.width],
          ]
        : [
            ["block", c.left],
            ["frame", frame.left],
          ],
    );
  /** The spots on one side for a card `cw` wide, in the order of preference. */
  const spots = (side: Side, cw: number): Try[] => {
    const ht = tall(cw);
    if (side === "below") return [{ box: box(clampX(frame.left, cw), c.top + c.height + g, cw), key: "block" }];
    if (side === "above") return [{ box: box(clampX(frame.left, cw), c.top - g - ht, cw), key: "block" }];
    return edges(side).flatMap(([e, x]) =>
      rows(ht).map(([r, y]) => ({ box: box(side === "right" ? x + g : x - g - cw, y, cw), key: `${e}/${r}` })),
    );
  };
  /** The first free spot, the one with `key` first. */
  const pick = (side: Side, list: Try[], key?: string): CardSpot | null => {
    const s = [...list.filter((t) => t.key === key), ...list.filter((t) => t.key !== key)].find((t) => free(t.box));
    return s
      ? {
          left: s.box.left,
          top: s.box.top,
          side,
          ...(s.box.width < w ? { width: s.box.width } : {}),
          key: s.key,
        }
      : null;
  };
  /** A free spot on a side, at the card's own width. */
  const whole = (side: Side, key?: string) => pick(side, spots(side, w), key);
  /** A free spot in the strip right or left of the block or the frame, when the strip is narrower than the card. */
  const strip = (side: Side, key?: string): CardSpot | null => {
    if (side !== "right" && side !== "left") return null;
    const list = edges(side).flatMap(([e, edge]): Try[] => {
      const space = Math.floor(side === "right" ? v.w - m - (edge + g) : edge - g - m);
      if (space < CARD_MIN_W || space >= w) return [];
      const x = side === "right" ? edge + g : edge - g - space;
      return rows(tall(space)).map(([r, y]) => ({ box: box(x, y, space), key: `${e}/${r}` }));
    });
    return pick(side, list, key);
  };
  const prefer = opts.prefer;
  if (prefer && prefer.side !== "least") {
    const first = whole(prefer.side, prefer.key) ?? strip(prefer.side, prefer.key);
    if (first) return first;
  }
  for (const side of ["right", "left", "below", "above"] as const) {
    const s = whole(side);
    if (s) return s;
  }
  for (const side of ["right", "left"] as const) {
    const s = strip(side);
    if (s) return s;
  }
  // No spot is free: the spot that covers the least. Beside the bar and the block, in the corners of
  // the viewport, and beside the panel, narrowed to the space there.
  const ht = tall(w);
  const near: Box[] = [];
  const add = (x: number, y: number, cw = w) => near.push(box(clampX(x, cw), clampY(y, tall(cw)), cw));
  for (const b of bar ? [bar, c] : [c]) {
    add(b.left + b.width + g, b.top);
    add(b.left - g - w, b.top);
    add(frame.left, b.top + b.height + g);
    add(frame.left, b.top - g - ht);
  }
  for (const [x, y] of [
    [m, m],
    [v.w, m],
    [m, v.h],
    [v.w, v.h],
  ] as const)
    add(x, y);
  if (panel) {
    const ys = (h: number) => [c.top, frame.top, c.top + c.height + g, c.top - g - h, m, v.h];
    const lw = Math.min(w, Math.floor(panel.left - g - m));
    const rw = Math.min(w, Math.floor(v.w - m - (panel.left + panel.width + g)));
    if (lw >= CARD_MIN_W) for (const y of ys(tall(lw))) add(panel.left - g - lw, y, lw);
    if (rw >= CARD_MIN_W) for (const y of ys(tall(rw))) add(panel.left + panel.width + g, y, rw);
  }
  const cost = (b: Box) =>
    (holds(frame, b) ? 1e12 : 0) +
    (panel ? COVER.panel * shared(b, panel) : 0) +
    COVER.bar * room.bars.reduce((n, a) => n + shared(b, a), 0) +
    COVER.frame * room.frames.reduce((n, a) => n + shared(b, a), 0) +
    COVER.own * shared(b, frame) +
    apart(b, c);
  let best = near[0]!;
  let low = cost(best);
  for (const b of near.slice(1)) {
    const k = cost(b);
    if (k < low) {
      best = b;
      low = k;
    }
  }
  return { left: best.left, top: best.top, side: "least", ...(best.width < w ? { width: best.width } : {}) };
}
