// The frame of an ask: the elements that an ask works on carry a frame
// on the page while a run of the ask works or waits, and after it, as
// long as one of its takes is open. Each frame has one small label at its
// top-left corner with the ask's title. The take bar in the ask's chat
// (takebar.ts) holds the controls. This file holds the model of an ask's takes, versions and
// tabs, and where labels sit; the page layer (layer.ts) finds the
// elements and draws the frames.

import type {
  AltMarks,
  AskState,
  FrameLabels,
  FrameMotion,
  FrameOutline,
  LiveReply,
  Marks,
  RunId,
  StepView,
  TakeId,
  TakeView,
  ThreadState,
} from "@onsite/core";
import type { Box, Viewport } from "./dock.ts";
import { baseName, liveStepText } from "./words.ts";

/**
 * The state of a take's tab in the take bar. wait: the agent has not
 * started it. writing: the agent writes it now. ready: it can show, keep
 * or skip. gone: it was skipped, or it never got a write before the run
 * ended.
 */
export type TagState = "wait" | "writing" | "ready" | "gone";

/** One take of an ask, as a tab of its take bar: every version of the take is in it. */
export interface TakeTab {
  /** The take's number within its ask. */
  no: number;
  state: TagState;
  /**
   * The version that the tab stands for: the one the ask shows, else the
   * one the person showed last, else the newest ready one. Absent until
   * the take has a write.
   */
  take?: TakeView;
  /** The open versions of the take, oldest first. */
  versions: TakeView[];
  /** The take's concept from its "Take N: …" line, also from the reply so far. */
  label?: string;
  /** Why a gone tab is off, such as "skipped" or "stopped". */
  why?: string;
  /** The agent's step, on the tab being written. */
  step?: string;
  /** A run writes the next version of this take now: the tab stays ready, with a spinner. */
  busy?: boolean;
  /** The run that makes the take's newest version, or will make it: the chat shows its take message in that run's turn. */
  run?: RunId;
}

/** One ask that shows a frame. */
export interface FrameAsk {
  /** The ask's id: the id of its first run. */
  ask: RunId;
  /** The ask's short name. Untrusted text. */
  title: string;
  state: AskState;
  /** The ask's runs, in log order. */
  runs: RunId[];
  /** The run of the ask that works now, or "". */
  running: RunId | "";
  /** The place in the queue of the ask's run that waits, from 1, or 0 when none waits. */
  queued: number;
  /** The run that waits, or "". */
  queuedRun: RunId | "";
  /** The ask's open takes, every version, by number and version. */
  takes: TakeView[];
  /** One tab per take number, by number. */
  tabs: TakeTab[];
  /** The open take that the ask shows, or "" for the original. */
  shown: TakeId | "";
  /** The stamps of the elements that the person selected for the ask's runs. */
  selected: string[];
  /** The current step while a run works, such as "Reading ProjectCard.tsx"; "" when none works. */
  step: string;
  /** When the person asked for the run that works (ISO 8601), or "" when none works. */
  since: string;
  /** The person's message of the run that works, else of the run that waits; "" when neither. Untrusted text. */
  message: string;
  /** The seq of the ask's newest event. */
  seq: number;
}

/**
 * True when a take is ready: the person can look at it, keep it or
 * skip it. While its run works, a take is ready once the agent noted it;
 * after the run, every take is. The same rule as the core's takeReady
 * (core/src/fold.ts): the overlay gets only the core's contracts.
 */
export const isReady = (t: Pick<TakeView, "of" | "note">, running: readonly RunId[]): boolean =>
  !running.includes(t.of) || t.note !== undefined;

/** The ask of a run, by the state's asks; a run that no ask names is its own ask. */
export function askOf(t: Pick<ThreadState, "asks">, run: RunId): RunId {
  return t.asks?.find((a) => a.runs.includes(run))?.id ?? run;
}

/**
 * The asks of a state. A state from an older server has none: each
 * person's entry is its own ask then, named by its first words.
 */
export function asksOf(t: ThreadState): ThreadState["asks"] {
  if (t.asks?.length) return t.asks;
  return t.entries
    .filter((e) => e.who === "person")
    .map((e) => ({
      id: e.id,
      title: e.selection?.[0]?.comp ?? (e.text.split(/\s+/).slice(0, 3).join(" ") || "Ask"),
      runs: [e.id],
      shown: showingOf(t).find((id) => takeOf(e.id, t.takes, id)) ?? "",
      state: t.running.includes(e.id) ? ("working" as const) : ("ready" as const),
      seq: t.seq,
    }));
}

/**
 * The asks that show a frame, oldest first: an ask with a run that works
 * or waits in the queue, or with an open take. `held` gives the step words
 * of a working run that the overlay holds steady (steady.ts): the label and
 * the tab read them in place of the run's step now.
 */
export function frameAsks(
  t: ThreadState,
  picks: ReadonlyMap<TakeId, TakeId> = new Map(),
  now = Date.now(),
  held: ReadonlyMap<RunId, string> = new Map(),
): FrameAsk[] {
  const out: FrameAsk[] = [];
  for (const a of asksOf(t)) {
    const running = a.runs.find((r) => t.running.includes(r)) ?? "";
    const queuedRun = a.runs.find((r) => t.queue?.includes(r)) ?? "";
    const queued = queuedRun ? (t.queue?.indexOf(queuedRun) ?? -1) + 1 : 0;
    const takes = t.takes
      .filter((x) => a.runs.includes(x.of) && x.state === "open")
      .sort((x, y) => x.no - y.no || x.version - y.version);
    if (!running && !queued && takes.length === 0) continue;
    const persons = a.runs.flatMap((r) => t.entries.filter((e) => e.id === r && e.who === "person"));
    const selected = [...new Set(persons.flatMap((e) => (e.selection ?? []).map((s) => s.src).filter(Boolean)))];
    const tabs = askTabs(a, t, picks, now, held);
    const runEntry = persons.find((e) => e.id === running);
    const queuedEntry = persons.find((e) => e.id === queuedRun);
    const live = t.live?.find((l) => l.run === running);
    out.push({
      ask: a.id,
      title: a.title,
      state: a.state,
      runs: a.runs,
      running,
      queued,
      queuedRun,
      takes,
      tabs,
      shown: a.shown && takes.some((x) => x.id === a.shown) ? a.shown : "",
      selected,
      step: running ? (held.get(running) ?? stepTag(runEntry?.steps, tabs.length > 1, live, now)) : "",
      since: running ? (runEntry?.at ?? "") : "",
      message: (runEntry ?? queuedEntry)?.text ?? "",
      seq: a.seq,
    });
  }
  return out;
}

/**
 * The take numbers that a run makes. A run with takes makes theirs. A
 * run with no take yet refines the take that its ask shows when it is
 * not the ask's first run and asked for one take (the core's rule: a
 * message in an ask that shows a take refines it); else it makes
 * `count` new takes, numbered after the ask's last take.
 */
function runNumbers(run: RunId, index: number, a: { shown: TakeId | "" }, t: ThreadState, count: number): number[] {
  const own = t.takes.filter((x) => x.of === run);
  const asked = t.takes.filter((x) => x.of !== run);
  if (own.length) {
    if (own.some((x) => x.version > 1)) return [...new Set(own.map((x) => x.no))];
    const first = Math.min(...own.map((x) => x.no));
    return Array.from({ length: Math.max(count, Math.max(...own.map((x) => x.no)) - first + 1) }, (_, i) => first + i);
  }
  const shown = t.takes.find((x) => x.id === a.shown);
  if (index > 0 && count === 1 && shown) return [shown.no];
  const off = Math.max(0, ...asked.map((x) => x.no));
  return Array.from({ length: count }, (_, i) => off + i + 1);
}

/**
 * The tabs of an ask's takes: one per take number. The numbers come from
 * the takes and from what each run asked for (runNumbers), so a tab shows
 * before the agent writes its take. While a run works, the tab of the
 * take it writes now is "writing"; a run that writes the next version of
 * a ready take leaves that tab ready and marks it busy.
 */
export function askTabs(
  a: Pick<FrameAsk, "runs"> & { shown: TakeId | "" },
  t: ThreadState,
  picks: ReadonlyMap<TakeId, TakeId> = new Map(),
  now = Date.now(),
  held: ReadonlyMap<RunId, string> = new Map(),
): TakeTab[] {
  const all = t.takes.filter((x) => a.runs.includes(x.of));
  const mine = (x: TakeView) => all.includes(x);
  const others = { ...t, takes: t.takes.filter((x) => mine(x)) };
  /** The run that expects each number: the newest one. */
  const expect = new Map<number, RunId>();
  for (const [i, run] of a.runs.entries()) {
    const e = t.entries.find((x) => x.id === run && x.who === "person");
    if (!e) continue;
    for (const no of runNumbers(run, i, a, others, e.count ?? 1)) expect.set(no, run);
  }
  for (const x of all) if (!expect.has(x.no)) expect.set(x.no, x.of);
  const running = a.runs.find((r) => t.running.includes(r)) ?? "";
  const tabs: TakeTab[] = [];
  for (const no of [...expect.keys()].sort((x, y) => x - y)) {
    const run = expect.get(no)!;
    const vers = all.filter((x) => x.no === no).sort((x, y) => x.version - y.version);
    const open = vers.filter((x) => x.state === "open");
    const ready = open.filter((x) => isReady(x, t.running));
    const take = vers.find((x) => x.of === run);
    const live = t.live?.find((l) => l.run === run)?.labels ?? [];
    const off = Math.min(...[...expect].filter(([, r]) => r === run).map(([n]) => n)) - 1;
    const label = (take ?? vers.at(-1))?.label || (run === running ? live[no - off - 1] : undefined) || undefined;
    const tab: TakeTab = { no, state: "wait", versions: open, run, ...(label ? { label } : {}) };
    if (ready.length) {
      tab.state = "ready";
      const shown = ready.find((x) => x.id === a.shown);
      const picked = ready.find((x) => x.id === picks.get(x.line));
      tab.take = shown ?? picked ?? ready.at(-1);
      if (run === running && !(take && isReady(take, t.running))) tab.busy = true;
    } else if (open.length) {
      tab.state = "writing";
      tab.take = open.at(-1);
    } else if (vers.length) {
      tab.state = "gone";
      const last = vers.at(-1)!;
      tab.why = last.state === "aside" ? "set aside" : last.state;
    } else if (run !== running && !t.queue?.includes(run)) {
      tab.state = "gone";
      const reply = t.entries.find((x) => x.id === run && x.who === "agent");
      tab.why = reply?.stopped ? "stopped" : "not made";
    }
    tabs.push(tab);
  }
  if (running) {
    const e = t.entries.find((x) => x.id === running && x.who === "person");
    const live = t.live?.find((l) => l.run === running);
    // A write that streams now names the take it goes into, before it lands.
    const streams = live?.step?.type === "writing" ? live.step.take : undefined;
    const mineNow = tabs.filter((x) => expect.get(x.no) === running);
    const last = streams ?? e?.steps?.findLast((s) => s.take !== undefined)?.take;
    const writes = (x: TakeTab | undefined) =>
      x !== undefined && (x.state === "wait" || x.state === "writing" || x.busy === true);
    const lastTab = mineNow.find((x) => x.no === last);
    const at = writes(lastTab) ? lastTab : mineNow.find((x) => x.state === "wait" || x.busy);
    if (at) {
      if (at.state === "wait") at.state = "writing";
      // A write into another take, such as the last write of the take just noted, is not this tab's step.
      const into = streams ?? e?.steps?.at(-1)?.take;
      if (into === undefined || into === at.no)
        at.step = held.get(running) ?? stepTag(e?.steps, tabs.length > 1, live, now);
    }
  }
  return tabs;
}

/**
 * The tab that the take bar stands for: the tab of the take that the ask
 * shows, else of the take of the ask that the person showed last, else
 * the first ready tab, else the first tab.
 */
export function chosenTab(f: Pick<FrameAsk, "tabs" | "shown" | "takes">, picked?: TakeId): TakeTab | undefined {
  const no = (id: TakeId | undefined) => f.takes.find((x) => x.id === id)?.no;
  const shown = no(f.shown || undefined);
  const last = no(picked);
  return (
    f.tabs.find((x) => x.no === shown) ??
    f.tabs.find((x) => x.no === last && x.state === "ready") ??
    f.tabs.find((x) => x.state === "ready") ??
    f.tabs[0]
  );
}

/**
 * Which take an ask shows, for its frame's label: the take's number when
 * the ask has two takes or more, and its version when the take has two
 * versions or more, such as "1 · v2", "2" or "v3". Null when the ask
 * shows the original, or when neither part says anything.
 */
export function shownTag(f: Pick<FrameAsk, "tabs" | "takes" | "shown">): { text: string; spoken: string } | null {
  const t = f.takes.find((x) => x.id === f.shown);
  if (!t) return null;
  const no = f.tabs.length > 1;
  const version = f.takes.filter((x) => x.line === t.line).length > 1;
  if (!no && !version) return null;
  return {
    text: [no ? String(t.no) : "", version ? `v${t.version}` : ""].filter(Boolean).join(" · "),
    spoken: [no ? `take ${t.no}` : "", version ? `version ${t.version}` : ""].filter(Boolean).join(", "),
  };
}

/**
 * The current step of a run as a short tag: what the run does now
 * (liveStepText), such as "Writing ActionBar.tsx · 12 kB" or "Waiting for
 * Claude · 0:45"; else its last logged step: "Reading ProjectCard.tsx",
 * "Writing take 2 · styles.css".
 */
export function stepTag(steps: StepView[] | undefined, manyTakes: boolean, live?: LiveReply, now = Date.now()): string {
  const doing = liveStepText(live, manyTakes, now);
  if (doing) return doing;
  const s = steps?.at(-1);
  if (!s) return "Working…";
  if (s.tool === "page_look") return "Looking at the page";
  if (s.tool === "src_read") return `Reading ${baseName(s.path)}`;
  if (s.tool === "src_list") return `Looking through ${s.path || "the source folder"}`;
  return manyTakes && s.take ? `Writing take ${s.take} · ${baseName(s.path)}` : `Writing ${baseName(s.path)}`;
}

/** True when a take belongs to a run: by the take's `of`, or by its ID, which is `${run}-${n}`. */
export function takeOf(run: RunId, takes: TakeView[], id: TakeId): boolean {
  const t = takes.find((x) => x.id === id);
  return t ? t.of === run : id.startsWith(`${run}-`);
}

/**
 * The takes that the page shows, one per ask at most. A state from
 * an older server has no `showing`: its one shown take counts.
 */
export const showingOf = (t: Pick<ThreadState, "shown" | "showing">): TakeId[] =>
  t.showing ?? (t.shown ? [t.shown] : []);

/**
 * The marks of an ask, from `GET marks`: `all` is the union of what the
 * ask's takes change; `strong` is what the ask's shown take changes.
 */
export function askMarks(f: Pick<FrameAsk, "takes" | "shown">, marks: AltMarks | null): { all: Marks; strong: Marks } {
  const all: Marks = { stamps: [], selectors: [] };
  const strong: Marks = { stamps: [], selectors: [] };
  const ids = new Set(f.takes.map((x) => x.id));
  for (const g of marks?.groups ?? []) {
    const mine = g.takes.filter((id) => ids.has(id));
    if (mine.length === 0) continue;
    addMarks(all, g);
    if (f.shown && mine.includes(f.shown)) addMarks(strong, g);
  }
  return { all, strong };
}

/** Adds the stamps and selectors of `from` to `into`, once each. */
export function addMarks(into: Marks, from: Partial<Marks>) {
  for (const s of from.stamps ?? []) if (!into.stamps.includes(s)) into.stamps.push(s);
  for (const s of from.selectors ?? []) if (!into.selectors.includes(s)) into.selectors.push(s);
}

/** The space between the viewport's edge and a label that keeps off it, and between placed boxes, in pixels. */
export const BAR_GAP = 8;

/** The space between a frame's outline and its element, in pixels: the outline is the element's box grown by it. */
export const FRAME_PAD = 4;

/** The width of a frame's line, in pixels. The line is drawn inside the outline's box. */
export const FRAME_LINE = 1.5;

/** The choices of Settings › Frame animation, in its order. Same as icon is the default. */
export const FRAME_MOTIONS: readonly FrameMotion[] = ["icon", "off"];

/** The choices of Settings › Frame outline, in its order. Corners is the default. */
export const FRAME_OUTLINES: readonly FrameOutline[] = ["corners", "line", "none"];

/** The choices of Settings › Frame labels, in its order. On hover is the default. */
export const FRAME_LABELS: readonly FrameLabels[] = ["hover", "always", "off"];

/** v when it is one of the choices, else the first choice: the default. */
const choice = <T extends string>(list: readonly T[], v: unknown): T =>
  typeof v === "string" && (list as readonly string[]).includes(v) ? (v as T) : list[0]!;

/** The Frame animation setting in v, or Same as icon for anything else. */
export const frameMotionFrom = (v: unknown): FrameMotion => choice(FRAME_MOTIONS, v);

/** The Frame outline setting in v, or Corners for anything else. */
export const frameOutlineFrom = (v: unknown): FrameOutline => choice(FRAME_OUTLINES, v);

/** The Frame labels setting in v, or On hover for anything else. */
export const frameLabelsFrom = (v: unknown): FrameLabels => choice(FRAME_LABELS, v);

/** The three frame settings, as the overlay holds them. */
export interface FramePrefs {
  motion: FrameMotion;
  outline: FrameOutline;
  labels: FrameLabels;
}

/**
 * True when a frame's label shows. With On hover, it shows while the
 * pointer is on the frame's elements, its edges or the label (`hover`), and
 * while the ask's chat is open (`chat`). The keyboard focus shows it too:
 * the CSS does that, so a Tab onto a hidden label needs no draw.
 */
export function labelShows(mode: FrameLabels, hover: boolean, chat: boolean): boolean {
  if (mode === "always") return true;
  if (mode === "off") return false;
  return hover || chat;
}

/** True when the point (x, y) is inside one of the boxes, edges included. */
export function inBoxes(boxes: readonly Box[], x: number, y: number): boolean {
  return boxes.some((b) => x >= b.left && x <= b.left + b.width && y >= b.top && y <= b.top + b.height);
}

/** Where a frame's label sits, and on which side of the outline's top edge. */
export interface LabelSpot {
  left: number;
  top: number;
  /** "above": a tab on the outline's top edge. "inside": just inside the outline's top-left corner. */
  side: "above" | "inside";
}

/**
 * Where a frame's label sits. `el` is the outline's box (the element's box
 * grown by FRAME_PAD), not the element's, so the label meets the line
 * exactly. The label is a tab on the outline: its left edge on the
 * outline's outer left edge, its bottom on the outline's top edge, with no
 * gap, so the frame and the label read as one shape.
 *
 * When there is no room above, because the outline's top is at or above
 * the window's top or the label would leave the window, it goes just
 * inside the outline's top-left corner, flush with the line's inner edges.
 * Over an element whose top scrolled away, it stops at the window's top
 * edge, as a sticky header does, and leaves with the outline's bottom
 * edge. It never leaves the window at the left or the right.
 */
export function labelSpot(el: Box, size: { w: number; h: number }, v: Viewport): LabelSpot {
  const across = (x: number) => Math.max(0, Math.min(x, v.w - size.w));
  const above = el.top - size.h;
  if (el.top > 0 && above >= 0) return { left: across(el.left), top: above, side: "above" };
  const top = Math.min(Math.max(el.top + FRAME_LINE, 0), el.top + el.height - FRAME_LINE - size.h);
  return { left: across(el.left + FRAME_LINE), top, side: "inside" };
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

/** One hold-Alt label to place. The boxes are the outlines, not the bare elements. */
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
