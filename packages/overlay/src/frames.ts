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
import { baseName, takeLabel, takeName, takesName } from "./words.ts";

/** One run that shows a frame. */
export interface FrameRun {
  run: RunId;
  /** The run works now. */
  running: boolean;
  /** The run's open takes, by number. */
  takes: TakeView[];
  /** The stamps of the elements that the person selected for the ask. */
  selected: string[];
  /** The tag's text while the run works, such as "Editing ProjectCard.tsx". */
  step: string;
}

/** The runs that show a frame, oldest first: a run that works, or that has an open take, and that the person did not hide. */
export function frameRuns(t: ThreadState, hidden: ReadonlySet<RunId>): FrameRun[] {
  const out: FrameRun[] = [];
  for (const e of t.entries) {
    if (e.who !== "person" || hidden.has(e.id)) continue;
    const running = t.running === e.id;
    const takes = t.takes.filter((x) => x.of === e.id && x.state === "open").sort((a, b) => a.no - b.no);
    if (!running && takes.length === 0) continue;
    out.push({
      run: e.id,
      running,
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
 * The marks of a run, from `GET marks`: `all` is the union of what the
 * run's takes change; `strong` is what the shown take changes, when the
 * shown take is one of the run's.
 */
export function runMarks(
  run: RunId,
  takes: TakeView[],
  marks: AltMarks | null,
  shown: TakeId | "",
): { all: Marks; strong: Marks } {
  const all: Marks = { stamps: [], selectors: [] };
  const strong: Marks = { stamps: [], selectors: [] };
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
  if (chosen && frames.some((f) => f.run === chosen && !f.running)) return chosen;
  const newest = frames.at(-1);
  return newest && !newest.running ? newest.run : "";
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

/** What the bar asks the overlay to do. */
export interface FrameActions {
  show(take: TakeId | ""): void;
  keep(take: TakeView): void;
  skip(take: TakeView): void;
  hideFrame(run: RunId): void;
  /** Opens the bar of a run; "" closes every bar. */
  openFrame(run: RunId | ""): void;
}

/** The versions the bar switches between, in order: "" (Original), then the run's takes. */
export const barOrder = (f: FrameRun): Array<TakeId | ""> => ["", ...f.takes.map((t) => t.id)];

/** The tag on the main element while the run works. */
export function renderWorkTag(f: FrameRun): HTMLElement {
  return h(
    "div",
    { class: "frametag", "data-frametag": f.run, role: "status" },
    h("span", { class: "spin", "aria-hidden": "true" }),
    h("span", null, f.step),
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
 * The bar of a finished run: Original and the run's takes, Keep and Skip
 * for the shown take, and × to hide the frame. While the overlay waits for
 * the server, the bar is aria-busy and its controls do nothing (the
 * overlay's actions check that). Nothing fades, so a switch does not
 * flicker, and the focus stays on the control.
 */
export function renderFrameBar(f: FrameRun, shown: TakeId | "", busy: boolean, act: FrameActions): HTMLElement {
  const take = f.takes.find((t) => t.id === shown);
  const many = f.takes.length > 1;
  const seg = (id: TakeId | "", label: string, title: string) =>
    h(
      "button",
      {
        type: "button",
        "aria-pressed": String(shown === id),
        title,
        "data-fkey": `seg:${f.run}:${id}`,
        "data-take": id,
        on: { click: () => act.show(id) },
      },
      label,
    );
  const noTake = "Show one of these takes to keep or skip it";
  return h(
    "div",
    {
      class: "framebar",
      role: "toolbar",
      tabindex: 0,
      "aria-label": `${many ? "Takes" : "Take"} of this change. Left and Right switch, Enter keeps, Escape closes.`,
      "data-framebar": f.run,
      "aria-busy": busy ? "true" : null,
      "data-fkey": `bar:${f.run}`,
    },
    h("span", { class: "framemark", "aria-hidden": "true" }, svg(mark(14, 3.2))),
    h(
      "div",
      { class: "seg", role: "group", "aria-label": "Shown version" },
      seg("", "Original", "Your code as it is on disk"),
      f.takes.map((t) =>
        seg(t.id, takeName(t.no), [takeLabel(t, true), t.stopped ? "stopped" : ""].filter(Boolean).join(" · ")),
      ),
    ),
    h(
      "button",
      {
        class: "btn ghost",
        type: "button",
        "aria-disabled": take ? null : "true",
        title: take ? `Drop ${takeName(take.no)}. No file changes.` : noTake,
        "data-fkey": `skip:${f.run}`,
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
        title: take ? `Write ${takeName(take.no)} to your files` : noTake,
        "data-fkey": `keep:${f.run}`,
        "data-frame-keep": "",
        on: { click: () => take && act.keep(take) },
      },
      "Keep",
    ),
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
