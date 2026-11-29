// The frame of a run (T-012): the elements that a run works on carry a
// frame on the page while it works and after it, as long as one of its
// takes is open. While the run works, the frame's border moves and a tag
// names the current step. After the run, one bar on the main element
// switches between Original and the run's takes, keeps or skips the shown
// take, and hides the frame. This file holds the model and the views; the
// page layer (layer.ts) finds the elements and draws the frames.

import type { AltMarks, Marks, RunId, StepView, TakeId, TakeView, ThreadState } from "@onsite/core";
import type { Box, Viewport } from "./dock.ts";
import { h, svg } from "./dom.ts";
import { ICONS, mark } from "./icons.ts";
import { baseName, coverNote, fileNames, queuedTag, STALE_TIP, takeLabel, takeName, takesName } from "./words.ts";

/** One run that shows a frame. */
export interface FrameRun {
  run: RunId;
  /** The run works now. */
  running: boolean;
  /** The ask waits in the queue: its place from 1, or 0 when it does not wait (T-016). */
  queued: number;
  /** The run's open takes, by number. */
  takes: TakeView[];
  /** The stamps of the elements that the person selected for the ask. */
  selected: string[];
  /** The tag's text while the run works, such as "Editing ProjectCard.tsx". */
  step: string;
}

/**
 * The runs that show a frame, oldest first: a run that works, an ask that
 * waits in the queue, or a run that has an open take, and that the person
 * did not hide.
 */
export function frameRuns(t: ThreadState, hidden: ReadonlySet<RunId>): FrameRun[] {
  const out: FrameRun[] = [];
  for (const e of t.entries) {
    if (e.who !== "person" || hidden.has(e.id)) continue;
    const running = t.running === e.id;
    const queued = (t.queue?.indexOf(e.id) ?? -1) + 1;
    const takes = t.takes.filter((x) => x.of === e.id && x.state === "open").sort((a, b) => a.no - b.no);
    if (!running && !queued && takes.length === 0) continue;
    out.push({
      run: e.id,
      running,
      queued,
      takes,
      selected: (e.selection ?? []).map((s) => s.src).filter(Boolean),
      step: stepTag(e.steps, e.kind === "takes"),
    });
  }
  return out;
}

/** The current step of a run as a short tag: "Reading ProjectCard.tsx", "Editing styles.css · Take 2". */
export function stepTag(steps: StepView[] | undefined, manyTakes: boolean): string {
  const s = steps?.at(-1);
  if (!s) return "Working…";
  if (s.tool === "src_read") return `Reading ${baseName(s.path)}`;
  if (s.tool === "src_list") return `Looking through ${s.path || "the source folder"}`;
  const take = manyTakes && s.take ? ` · ${takeName(s.take)}` : "";
  return `Editing ${baseName(s.path)}${take}`;
}

/** True when a take belongs to a run: by the take's `of`, or by its ID, which is `${run}-${n}`. */
export function takeOf(run: RunId, takes: TakeView[], id: TakeId): boolean {
  const t = takes.find((x) => x.id === id);
  return t ? t.of === run : id.startsWith(`${run}-`);
}

/**
 * The takes that the page shows, one per run at most (T-019). A state from
 * a server before T-019 has no `showing`: its one shown take counts.
 */
export const showingOf = (t: Pick<ThreadState, "shown" | "showing">): TakeId[] =>
  t.showing ?? (t.shown ? [t.shown] : []);

/** The take that a run shows, or "" when it shows the original. */
export function shownOf(run: RunId, takes: TakeView[], showing: readonly TakeId[]): TakeId | "" {
  return showing.find((id) => takeOf(run, takes, id)) ?? "";
}

/**
 * The marks of a run, from `GET marks`: `all` is the union of what the
 * run's takes change; `strong` is what the run's shown take changes.
 */
export function runMarks(
  run: RunId,
  takes: TakeView[],
  marks: AltMarks | null,
  showing: readonly TakeId[],
): { all: Marks; strong: Marks } {
  const all: Marks = { stamps: [], selectors: [] };
  const strong: Marks = { stamps: [], selectors: [] };
  const shown = shownOf(run, takes, showing);
  for (const g of marks?.groups ?? []) {
    const mine = g.takes.filter((id) => takeOf(run, takes, id));
    if (mine.length === 0) continue;
    addMarks(all, g);
    if (shown && mine.includes(shown)) addMarks(strong, g);
  }
  return { all, strong };
}

/** Adds the stamps and selectors of `from` to `into`, once each. */
export function addMarks(into: Marks, from: Partial<Marks>) {
  for (const s of from.stamps ?? []) if (!into.stamps.includes(s)) into.stamps.push(s);
  for (const s of from.selectors ?? []) if (!into.selectors.includes(s)) into.selectors.push(s);
}

/**
 * The run whose bar is open: the run the person opened, else the newest
 * run when its work is done. `chosen` is "" when the person closed every
 * bar, and undefined when they chose nothing since the last ask.
 */
export function barRun(frames: FrameRun[], chosen: RunId | "" | undefined): RunId | "" {
  if (chosen === "") return "";
  // Only a finished run has a bar: a run that works or waits shows a tag.
  const done = frames.filter((f) => !f.running && !f.queued);
  if (chosen && done.some((f) => f.run === chosen)) return chosen;
  // The newest run works: it shows its tag, and older bars stay closed.
  if (frames.findLast((f) => !f.queued)?.running) return "";
  return done.at(-1)?.run ?? "";
}

/** The space between the element and the bar or the tag, and between them and the viewport's edge, in pixels. */
export const BAR_GAP = 8;

/**
 * Where the bar or the tag sits for an element's box, so it never covers
 * the element's content: above it when there is room, else below it, else
 * outside its left or right side, lined up with its top. Only when none
 * fits does it go inside, at the bottom edge: the top of a drawer or card
 * holds its title and close button. It stays inside the viewport.
 */
export function barSpot(
  el: Box,
  size: { w: number; h: number },
  v: Viewport,
): { left: number; top: number; side: "above" | "below" | "left" | "right" | "inside" } {
  const g = BAR_GAP;
  const left = Math.max(g, Math.min(el.left, v.w - size.w - g));
  const above = el.top - g - size.h;
  if (above >= g) return { left, top: above, side: "above" };
  const below = el.top + el.height + g;
  if (below + size.h <= v.h - g) return { left, top: below, side: "below" };
  const top = Math.max(g, Math.min(el.top + g, v.h - size.h - g));
  const outLeft = el.left - g - size.w;
  if (outLeft >= g) return { left: outLeft, top, side: "left" };
  const outRight = el.left + el.width + g;
  if (outRight + size.w <= v.w - g) return { left: outRight, top, side: "right" };
  const inside = Math.max(g, Math.min(el.top + el.height - g - size.h, v.h - size.h - g));
  return { left, top: inside, side: "inside" };
}

/**
 * Moves a bar or tag off the ones already placed: to the right of the one
 * it overlaps, else onto the next row. It stays inside the viewport.
 */
export function clearOf(b: Box, placed: Box[], v: Viewport): Box {
  const g = BAR_GAP;
  const at = { ...b };
  const hits = (p: Box) =>
    at.left < p.left + p.width &&
    at.left + at.width > p.left &&
    at.top < p.top + p.height &&
    at.top + at.height > p.top;
  for (let k = 0; k < 12; k++) {
    const p = placed.find(hits);
    if (!p) break;
    at.left = p.left + p.width + g / 2;
    if (at.left + at.width > v.w - g) {
      at.left = b.left;
      at.top = Math.min(p.top + p.height + g / 2, v.h - at.height - g);
    }
  }
  return at;
}

/** One hold-Alt label to place (T-010). The boxes are the outlines, not the bare elements. */
export interface LabelAsk {
  /** The outline of the group's first element on screen: the label sits beside it. */
  anchor: Box;
  /** The outline of every element of the group on screen: the label never covers them when it can. */
  own: Box[];
  size: { w: number; h: number };
}

/** The space between a label and an outline, between two labels, and between a label and the viewport's edge. */
export const LABEL_GAP = 4;

const overlaps = (a: Box, b: Box) =>
  a.left < b.left + b.width && a.left + a.width > b.left && a.top < b.top + b.height && a.top + a.height > b.top;

const holds = (a: Box, b: Box) =>
  a.left <= b.left && a.top <= b.top && a.left + a.width >= b.left + b.width && a.top + a.height >= b.top + b.height;

/** The distance between two boxes along x plus the distance along y; 0 when they touch or overlap. */
const apart = (a: Box, b: Box) =>
  Math.max(0, b.left - (a.left + a.width), a.left - (b.left + b.width)) +
  Math.max(0, b.top - (a.top + a.height), a.top - (b.top + b.height));

/**
 * Where each hold-Alt label sits, in the order given. Two labels never
 * overlap. A label sits outside its outline: above it, lined up with its
 * right edge, when there is room. A label that would hit a label already
 * placed slides along the outline's edge, then goes below the outline,
 * then to its side, then a row further out. It goes inside the outline,
 * at the bottom edge, only when nothing else fits. A label keeps off the
 * elements of the other groups when a spot near its own outline is free.
 * An element that holds its outline counts less: a card that holds the
 * element covers most spots near it, so the label leaves the card only
 * when a spot outside is about as near. Every label stays inside the viewport.
 */
export function labelSpots(asks: LabelAsk[], v: Viewport): Box[] {
  const g = LABEL_GAP;
  const placed: Box[] = [];
  return asks.map((a, i) => {
    const { anchor: b, size: s } = a;
    const others = asks.flatMap((o, j) => (j === i ? [] : o.own));
    const around = others.filter((o) => holds(o, b));
    const near = others.filter((o) => !holds(o, b));
    const box = (left: number, top: number): Box => ({
      left: Math.max(g, Math.min(left, v.w - s.w - g)),
      top: Math.max(g, Math.min(top, v.h - s.h - g)),
      width: s.w,
      height: s.h,
    });
    // The spots in the order of preference.
    const spots: Box[] = [];
    const row = (top: number) => {
      spots.push(box(b.left + b.width - s.w, top), box(b.left, top));
      for (const p of placed) spots.push(box(p.left - g - s.w, top), box(p.left + p.width + g, top));
    };
    const side = (left: number) => {
      spots.push(box(left, b.top));
      for (const p of placed) spots.push(box(left, p.top + p.height + g));
    };
    for (let k = 0; k < 3; k++) {
      row(b.top - g - s.h - k * (s.h + g));
      row(b.top + b.height + g + k * (s.h + g));
      if (k === 0) {
        side(b.left - g - s.w);
        side(b.left + b.width + g);
      }
    }
    spots.push(box(b.left + b.width - g - s.w, b.top + b.height - g - s.h));
    let best: Box | null = null;
    let bestCost = Number.POSITIVE_INFINITY;
    for (const [n, at] of spots.entries()) {
      if (placed.some((p) => overlaps(at, p))) continue;
      const cost =
        (a.own.some((o) => overlaps(at, o)) ? 1000 : 0) +
        100 * near.filter((o) => overlaps(at, o)).length +
        20 * around.filter((o) => overlaps(at, o)).length +
        apart(at, b) +
        n / 1000;
      if (cost < bestCost) {
        best = at;
        bestCost = cost;
      }
    }
    const at = best ?? clearOf(spots[0]!, placed, v);
    placed.push(at);
    return at;
  });
}

/** What the bar asks the overlay to do. */
export interface FrameActions {
  /** Shows a take for its run, or the original: for `run` when it is set, else for every run. */
  show(take: TakeId | "", run?: RunId): void;
  /** Shows the original for the run, or back to the run's chosen take when the run shows the original. */
  toggleOriginal(run: RunId): void;
  keep(take: TakeView): void;
  skip(take: TakeView): void;
  hideFrame(run: RunId): void;
  /** Opens the bar of a run; "" closes every bar. */
  openFrame(run: RunId | ""): void;
  /** Cancels an ask that waits in the queue. */
  cancel(run: RunId): void;
  /** Asks again, on the code on disk, for a stale take (T-014). */
  again(take: TakeView): void;
}

/**
 * The run's chosen take: the take that the run shows, else the take of the
 * run that the person showed last, else the first. The bar keeps it chosen
 * while the run shows the original, so Original toggles back to it, and
 * Keep and Skip act on it.
 */
export function chosenTake(
  run: RunId,
  takes: TakeView[],
  showing: readonly TakeId[],
  picked: ReadonlyMap<RunId, TakeId>,
): TakeView | undefined {
  return takes.find((t) => showing.includes(t.id)) ?? takes.find((t) => t.id === picked.get(run)) ?? takes[0];
}

/** True when the run shows the original: the page shows none of its takes. Other runs may show theirs (T-019). */
export const showsOriginal = (takes: TakeView[], showing: readonly TakeId[]) =>
  !takes.some((t) => showing.includes(t.id));

/** What a take switch reads besides the run's own takes. */
export interface SwitchView {
  /** The takes that the page shows (ThreadState.showing). */
  showing: readonly TakeId[];
  /** The take of each run that the person showed last. */
  picked: ReadonlyMap<RunId, TakeId>;
  /** Every take, to name the take that covers a file. */
  all: readonly TakeView[];
  /** The runs in thread order, to name an ask by its number. */
  asks: readonly RunId[];
}

/** The tag on the main element while the run works. */
export function renderWorkTag(f: FrameRun): HTMLElement {
  return h(
    "div",
    { class: "frametag", "data-frametag": f.run, role: "status" },
    h("span", { class: "spin", "aria-hidden": "true" }),
    h("span", null, f.step),
  );
}

/** The tag of an ask that waits in the queue: its place, and × to cancel it. */
export function renderQueueTag(f: FrameRun, act: FrameActions): HTMLElement {
  return h(
    "div",
    { class: "framequeue", "data-framequeue": f.run },
    h("span", null, queuedTag(f.queued - 1)),
    h(
      "button",
      {
        type: "button",
        "aria-label": "Cancel this ask. It has not started.",
        title: "Cancel this ask. It has not started.",
        "data-fkey": `cancel:${f.run}`,
        "data-frame-cancel": "",
        on: {
          click: (e) => {
            e.stopPropagation();
            act.cancel(f.run);
          },
        },
      },
      "×",
    ),
  );
}

/** The small tag of a run whose bar is closed. It opens the bar. */
export function renderFoldTag(f: FrameRun, act: FrameActions): HTMLElement {
  const name = takesName(f.takes.map((t) => t.no));
  return h(
    "button",
    {
      class: "framefold",
      type: "button",
      "aria-label": `Open the bar of ${name}`,
      title: `${name}: switch, keep or skip`,
      "data-framefold": f.run,
      "data-fkey": `fold:${f.run}`,
      on: {
        click: (e) => {
          e.stopPropagation();
          act.openFrame(f.run);
        },
      },
    },
    name,
    svg(ICONS.more),
  );
}

/**
 * The bar of a finished run: an Original toggle, the run's takes as 1, 2,
 * 3, Keep and Skip for the chosen take, and × to hide the frame. Original
 * is apart from the takes: it shows the code on disk, and a second press
 * goes back to the chosen take, so the person can compare any take with
 * the original. While the overlay waits for the server, the bar is
 * aria-busy and its controls do nothing (the overlay's actions check
 * that). Nothing fades, so a switch does not flicker, and the focus stays
 * on the control.
 */
export function renderFrameBar(f: FrameRun, view: SwitchView, busy: boolean, act: FrameActions): HTMLElement {
  return h(
    "div",
    {
      class: "framebar",
      role: "toolbar",
      tabindex: 0,
      "aria-label": `${f.takes.length > 1 ? "Takes" : "Take"} of this change. Left and Right switch takes, O shows the original, Enter keeps, Escape closes.`,
      "data-framebar": f.run,
      "aria-busy": busy ? "true" : null,
      "data-fkey": `bar:${f.run}`,
    },
    h("span", { class: "framemark", "aria-hidden": "true" }, svg(mark(14, 3.2))),
    renderTakeSwitch(f.run, f.takes, view, act, `f:${f.run}`),
    h(
      "button",
      {
        class: "btn ghost icon",
        type: "button",
        "aria-label": "Hide this frame. The takes stay open.",
        title: "Hide this frame. The takes stay open.",
        "data-fkey": `hide:${f.run}`,
        "data-frame-hide": "",
        on: { click: () => act.hideFrame(f.run) },
      },
      "×",
    ),
  );
}

/**
 * The switch of a run's takes, in the frame's bar and in the panel: the
 * Original toggle, the takes as 1, 2, 3, then Skip and Keep for the chosen
 * take. While the run shows the original, the chosen take stays marked, so
 * the person sees what Original toggles back to and what Keep writes. Each
 * run has its own Original (T-019). When a newer ask's shown take holds a
 * file of the chosen take, a note names that ask.
 */
export function renderTakeSwitch(
  run: RunId,
  takes: TakeView[],
  view: SwitchView,
  act: FrameActions,
  key: string,
): DocumentFragment {
  const take = chosenTake(run, takes, view.showing, view.picked);
  const original = showsOriginal(takes, view.showing);
  const cover = !original && take ? coverNote(take, view.all, view.asks) : null;
  const out = document.createDocumentFragment();
  out.append(
    h(
      "button",
      {
        class: "btn origin",
        type: "button",
        "aria-pressed": String(original),
        title: original
          ? `Showing your code as it is on disk. Press to show ${take ? takeName(take.no) : "the take"} again.`
          : "Show your code as it is on disk",
        "data-fkey": `orig:${key}`,
        "data-original": "",
        on: { click: () => act.toggleOriginal(run) },
      },
      "Original",
    ),
    h(
      "div",
      { class: `seg${original ? " dim" : ""}`, role: "group", "aria-label": "Takes" },
      takes.map((t) =>
        h(
          "button",
          {
            type: "button",
            // A stale take is muted: its files changed on disk after it was made.
            ...(t.stale?.length ? { class: "stale" } : {}),
            "aria-pressed": String(t.id === take?.id),
            "aria-label": t.stale?.length ? `${takeName(t.no)}, ${STALE_TIP.toLowerCase()}` : takeName(t.no),
            // The take's note, when it has one, goes on its own line (T-024).
            title: [
              [takeLabel(t, true), t.stopped ? "stopped" : "", t.stale?.length ? STALE_TIP : ""]
                .filter(Boolean)
                .join(" · "),
              t.note ?? "",
            ]
              .filter(Boolean)
              .join("\n"),
            "data-fkey": `seg:${key}:${t.id}`,
            "data-take": t.id,
            on: { click: () => act.show(t.id) },
          },
          String(t.no),
        ),
      ),
    ),
    // A newer ask's take holds a file of this take: its version shows.
    ...(cover
      ? [h("span", { class: "covered", title: cover.title, "data-covered": "" }, svg(ICONS.layers), cover.text)]
      : []),
    // A stale take cannot be kept: offer its asks again, on the new code.
    ...(take?.stale?.length
      ? [
          h(
            "button",
            {
              class: "btn ghost",
              type: "button",
              title: `Ask again on the new code. ${takeName(take.no)} was made on an older version of ${fileNames(take.stale)}.`,
              "data-fkey": `again:${key}`,
              "data-frame-again": "",
              on: { click: () => act.again(take) },
            },
            "Ask again",
          ),
        ]
      : []),
    h(
      "button",
      {
        class: "btn ghost",
        type: "button",
        "aria-disabled": take ? null : "true",
        title: take ? `Drop ${takeName(take.no)}. No file changes.` : "No take to skip",
        "data-fkey": `skip:${key}`,
        "data-frame-skip": "",
        on: { click: () => take && act.skip(take) },
      },
      "Skip",
    ),
    h(
      "button",
      {
        class: "btn primary",
        type: "button",
        "aria-disabled": take ? null : "true",
        title: take ? `Write ${takeName(take.no)} to your files` : "No take to keep",
        "data-fkey": `keep:${key}`,
        "data-frame-keep": "",
        on: { click: () => take && act.keep(take) },
      },
      take && takes.length > 1 ? `Keep ${take.no}` : "Keep",
    ),
  );
  return out;
}

// ─── The note of a take (T-024) ─────────────────────────────────────────

/** The size of a take's note pin, in pixels: the size of a comment pin. */
export const NOTE_PIN = 24;

/**
 * The take whose note the frame shows: the run's chosen take, when it has
 * a note. A run that waits in the queue has no take yet.
 */
export function noteTake(
  f: FrameRun,
  showing: readonly TakeId[],
  picked: ReadonlyMap<RunId, TakeId>,
): TakeView | undefined {
  if (f.queued) return undefined;
  const take = chosenTake(f.run, f.takes, showing, picked);
  return take?.note ? take : undefined;
}

/**
 * The pin of a take's note: a speech bubble in the mark colour, the shape
 * of a comment pin and with no number. A click opens or closes the card.
 */
export function renderNotePin(f: FrameRun, take: TakeView, open: boolean, toggle: () => void): HTMLElement {
  const name = takeName(take.no);
  return h(
    "button",
    {
      class: `notepin${open ? " on" : ""}`,
      type: "button",
      "aria-label": `Note on ${name}`,
      "aria-expanded": String(open),
      title: open ? `Close the note on ${name}` : `Read the idea of ${name}`,
      "data-notepin": f.run,
      "data-fkey": `note:${f.run}`,
      on: {
        click: (e) => {
          e.stopPropagation();
          toggle();
        },
      },
    },
    svg(ICONS.comment),
  );
}

/**
 * The card of a take's note: "Take 2 · <label>", then the note. The note
 * is the agent's text, so it goes in as text only.
 */
export function renderNoteCard(f: FrameRun, take: TakeView): HTMLElement {
  return h(
    "div",
    { class: "popover notecard", role: "dialog", "aria-label": `Note on ${takeName(take.no)}`, "data-notecard": f.run },
    h("div", { class: "notehead" }, takeLabel(take, true)),
    h("div", { class: "text" }, take.note ?? ""),
  );
}

/**
 * Where a note pin sits on its element's outline. It sits on a corner,
 * half outside, like a comment pin: the top left corner first, as comment
 * pins take the top right one. Then the bottom left, the bottom right and
 * the top right corners. It takes the first corner that is free of the
 * boxes to avoid (the bars, the tags and the comment pins), inside the
 * viewport. When no corner is free, it moves off the boxes from the top
 * left corner (clearOf).
 */
export function noteSpot(el: Box, avoid: Box[], v: Viewport, size = NOTE_PIN): Box {
  const half = size / 2;
  const box = (left: number, top: number): Box => ({
    left: Math.max(BAR_GAP / 2, Math.min(left, v.w - size - BAR_GAP / 2)),
    top: Math.max(BAR_GAP / 2, Math.min(top, v.h - size - BAR_GAP / 2)),
    width: size,
    height: size,
  });
  const right = el.left + el.width;
  const bottom = el.top + el.height;
  const corners = [
    box(el.left - half, el.top - half),
    box(el.left - half, bottom - half),
    box(right - half, bottom - half),
    box(right - half, el.top - half),
  ];
  const free = corners.find((c) => !avoid.some((a) => overlaps(c, a)));
  return free ?? clearOf(corners[0]!, avoid, v);
}

/**
 * Where a note's card sits for its pin: below the pin, lined up with its
 * left edge, else above it. It stays inside the viewport and keeps clear
 * of the panel when it can.
 */
export function noteCardSpot(
  pin: Box,
  size: { w: number; h: number },
  v: Viewport,
  panel: Box | null,
): { left: number; top: number } {
  const g = BAR_GAP;
  let left = Math.max(g, Math.min(pin.left, v.w - size.w - g));
  if (panel && left + size.w > panel.left && left < panel.left + panel.width) {
    left = Math.max(g, panel.left - size.w - g);
  }
  const below = pin.top + pin.height + g / 2;
  const above = pin.top - g / 2 - size.h;
  const top = below + size.h <= v.h - g || above < g ? below : above;
  return { left, top: Math.max(g, Math.min(top, v.h - size.h - g)) };
}
