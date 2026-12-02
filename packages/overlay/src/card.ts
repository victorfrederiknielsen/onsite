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

/** Where the card sits, and on which side of the frame. */
export type CardSide = "right" | "left" | "below" | "above" | "bar";

/**
 * Where the card sits for a frame: right of the frame, else left of it,
 * else below it, else above it. A side has room when the whole card fits
 * there inside the viewport and clear of the boxes to avoid: the bars and
 * the panel. Right and left line the card up with the bar's top, else with
 * the frame's top. Then, when the strip right or left of the frame is
 * narrower than the card but at least CARD_MIN_W, such as a sidebar beside
 * a frame on the whole page, the card narrows into it: `width` says how
 * wide. Only when no side has room does it go beside the bar. The card is
 * at most as tall as the viewport allows; it scrolls inside.
 */
export function cardSpot(
  frame: Box,
  bar: Box | null,
  size: { w: number; h: number },
  v: Viewport,
  avoid: Box[],
): { left: number; top: number; side: CardSide; width?: number } {
  const g = CARD_GAP;
  const m = CARD_EDGE;
  const w = Math.min(size.w, v.w - m * 2);
  const ht = Math.min(size.h, v.h - m * 2);
  const clampX = (x: number) => Math.max(m, Math.min(x, v.w - w - m));
  const clampY = (y: number) => Math.max(m, Math.min(y, v.h - ht - m));
  const fits = (left: number, top: number) => {
    const b = { left, top, width: w, height: ht };
    return left >= m && top >= m && left + w <= v.w - m && top + ht <= v.h - m && !avoid.some((a) => overlaps(b, a));
  };
  const ys = [...new Set([clampY(bar?.top ?? frame.top), clampY(frame.top)])];
  const tries: Array<[number, number, CardSide]> = [
    ...ys.map((y): [number, number, CardSide] => [frame.left + frame.width + g, y, "right"]),
    ...ys.map((y): [number, number, CardSide] => [frame.left - g - w, y, "left"]),
    [clampX(frame.left), frame.top + frame.height + g, "below"],
    [clampX(frame.left), frame.top - g - ht, "above"],
  ];
  for (const [left, top, side] of tries) if (fits(left, top)) return { left, top, side };
  // A narrow strip beside the frame: the card narrows to fit it, and grows taller as its text wraps.
  for (const side of ["right", "left"] as const) {
    const room = side === "right" ? v.w - m - (frame.left + frame.width + g) : frame.left - g - m;
    if (room < CARD_MIN_W || room >= w) continue;
    const nw = Math.floor(room);
    const nh = Math.min(Math.ceil((size.h * w) / nw), v.h - m * 2);
    const x = side === "right" ? frame.left + frame.width + g : frame.left - g - nw;
    const clampNY = (y: number) => Math.max(m, Math.min(y, v.h - nh - m));
    for (const y of new Set([clampNY(bar?.top ?? frame.top), clampNY(frame.top)])) {
      const b = { left: x, top: y, width: nw, height: nh };
      if (x >= m && x + nw <= v.w - m && !avoid.some((a) => overlaps(b, a)))
        return { left: x, top: y, side, width: nw };
    }
  }
  // Beside the bar: right of it, else left of it, below it or above it. A spot that hits a box to
  // avoid, such as the panel, moves left off it when there is room.
  const b = bar ?? frame;
  const near: Array<[number, number]> = [
    [b.left + b.width + g, clampY(b.top)],
    [b.left - g - w, clampY(b.top)],
    [clampX(b.left), b.top + b.height + g],
    [clampX(b.left), b.top - g - ht],
  ];
  const shift = (left: number, top: number): number | null => {
    let x = left;
    for (let k = 0; k < 4; k++) {
      const hit = avoid.find((a) => overlaps({ left: x, top, width: w, height: ht }, a));
      if (!hit) return x;
      x = hit.left - g - w;
    }
    return null;
  };
  for (const [left, top] of near) if (fits(left, top)) return { left, top, side: "bar" };
  for (const [left, top] of near) {
    const x = shift(clampX(left), clampY(top));
    if (x !== null && fits(x, clampY(top))) return { left: x, top: clampY(top), side: "bar" };
  }
  const [left, top] = near[0]!;
  return { left: clampX(left), top, side: "bar" };
}
