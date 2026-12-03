import type { Entry, TakeView, ThreadState } from "@onsite/core";
import { describe, expect, it } from "vitest";
import {
  CARD_GAP,
  CARD_HOLD,
  CARD_MIN_W,
  CARD_SETTLE,
  type CardNow,
  type CardRoom,
  type CardSpot,
  cardSpot,
  keptSpot,
  nextCardMemory,
} from "./card.ts";
import { dockBox } from "./dock.ts";
import {
  actTake,
  anyReady,
  BAR_EXPAND_W,
  BAR_GAP,
  barRun,
  barSpot,
  cardTake,
  chosenTake,
  clearOf,
  type FrameRun,
  frameRuns,
  LABEL_GAP,
  labelSpots,
  placeBar,
  readyTakes,
  runMarks,
  showingOf,
  showsOriginal,
  stepTag,
} from "./frames.ts";
import { coverNote, tagTip } from "./words.ts";

const at = "2026-11-28T10:00:00Z";
const ask = (id: string, src: string[] = []): Entry => ({
  id,
  at,
  who: "person",
  kind: "ask",
  text: "Change it",
  selection: src.map((s) => ({ src: s })),
  steps: [],
});
const take = (run: string, n: number, no: number, state: TakeView["state"] = "open"): TakeView => ({
  id: `${run}-${n}`,
  no,
  of: run,
  state,
  files: [],
});
const thread = (p: Partial<ThreadState>): ThreadState => ({
  entries: [],
  takes: [],
  comments: [],
  shown: "",
  showing: [],
  running: "",
  seq: 1,
  ...p,
});

describe("which runs show a frame", () => {
  it("frames a run that works, and a run with an open take, oldest first", () => {
    const t = thread({
      entries: [ask("r1", ["a.tsx:1:1"]), ask("r2"), ask("r3"), ask("r4")],
      takes: [take("r1", 1, 1), take("r2", 1, 2, "kept"), take("r3", 1, 3, "skipped"), take("r3", 2, 4, "aside")],
      running: "r4",
    });
    const f = frameRuns(t);
    expect(f.map((x) => [x.run, x.running])).toEqual([
      ["r1", false],
      ["r4", true],
    ]);
    expect(f[0]?.selected).toEqual(["a.tsx:1:1"]);
  });

  it("frames the asks that wait in the queue, with their place", () => {
    const t = thread({
      entries: [ask("r1"), ask("r2", ["b.tsx:2:1"]), ask("r3")],
      running: "r1",
      queue: ["r2", "r3"],
    });
    expect(frameRuns(t).map((x) => [x.run, x.running, x.queued])).toEqual([
      ["r1", true, 0],
      ["r2", false, 1],
      ["r3", false, 2],
    ]);
  });

  it("names the current step in the tag", () => {
    expect(stepTag([], false)).toBe("Working…");
    expect(stepTag([{ tool: "src_read", path: "src/components/ProjectCard.tsx" }], false)).toBe(
      "Reading ProjectCard.tsx",
    );
    expect(stepTag([{ tool: "src_list", path: "src" }], false)).toBe("Looking through src");
    expect(stepTag([{ tool: "src_edit", path: "src/styles.css", take: 2 }], false)).toBe("Writing styles.css");
    expect(stepTag([{ tool: "src_write", path: "src/styles.css", take: 2 }], true)).toBe("Writing take 2 · styles.css");
  });
});

describe("the tags of a run's takes (T-028)", () => {
  const takes3 = (p: Partial<Entry> = {}): Entry => ({ ...ask("r1"), kind: "takes", count: 3, ...p });
  const write = (n: number) => ({ tool: "src_write" as const, path: "src/a.tsx", take: n });
  const noted = (t: TakeView): TakeView => ({ ...t, note: "The idea of this take." });
  const states = (f: FrameRun) => f.tags.map((t) => t.state);
  const one = (p: Partial<ThreadState>) => frameRuns(thread(p))[0]!;

  it("has one tag per take that the ask asked for, before any take has a write", () => {
    const f = one({ entries: [takes3({ steps: [{ tool: "src_read", path: "src/a.tsx" }] })], running: "r1" });
    expect(f.tags.map((t) => t.no)).toEqual([1, 2, 3]);
    // The agent reads: take 1 is the one it works on next.
    expect(states(f)).toEqual(["writing", "wait", "wait"]);
    expect(anyReady(f)).toBe(false);
  });

  it("goes through the stages: writing, ready at the note, and the next take written", () => {
    const steps = [write(1)];
    let f = one({ entries: [takes3({ steps })], takes: [take("r1", 1, 1)], running: "r1" });
    expect(states(f)).toEqual(["writing", "wait", "wait"]);
    f = one({ entries: [takes3({ steps })], takes: [noted(take("r1", 1, 1))], running: "r1" });
    // Take 1 is ready: the spinner moves on to take 2 before its first write.
    expect(states(f)).toEqual(["ready", "writing", "wait"]);
    expect(readyTakes(f).map((t) => t.no)).toEqual([1]);
    f = one({
      entries: [takes3({ steps: [write(1), write(2)] })],
      takes: [noted(take("r1", 1, 1)), take("r1", 2, 2)],
      running: "r1",
    });
    expect(states(f)).toEqual(["ready", "writing", "wait"]);
  });

  it("strikes a skipped take, and keeps its place", () => {
    const f = one({
      entries: [takes3({ steps: [write(1), write(2)] })],
      takes: [noted(take("r1", 1, 1, "skipped")), take("r1", 2, 2)],
      running: "r1",
    });
    expect(states(f)).toEqual(["gone", "writing", "wait"]);
    expect(f.tags[0]?.why).toBe("skipped");
  });

  it("counts every take with a write as ready after the run, and strikes a take with no write", () => {
    const entries = [takes3({ steps: [write(1), write(2)] }), { ...ask("r1"), who: "agent" as const, stopped: true }];
    const f = one({ entries, takes: [take("r1", 1, 1), take("r1", 2, 2)] });
    expect(states(f)).toEqual(["ready", "ready", "gone"]);
    expect(f.tags[2]?.why).toBe("stopped");
    const done = one({ entries: [takes3({ steps: [write(1)] })], takes: [take("r1", 1, 1)] });
    expect(done.tags[1]?.why).toBe("not made");
  });

  it("names the tags from the reply so far, and counts the takes of a log before T-028", () => {
    const live = { run: "r1", text: "Take 1: A bar\nTake 3: A number\n", labels: ["A bar", "", "A number"] };
    const f = one({ entries: [takes3()], running: "r1", live });
    expect(f.tags.map((t) => t.label)).toEqual(["A bar", undefined, "A number"]);
    // No count on the ask: its takes give the number of tags.
    const old = one({ entries: [ask("r1")], takes: [take("r1", 1, 1), take("r1", 2, 2)] });
    expect(old.tags.map((t) => t.no)).toEqual([1, 2]);
  });

  it("names each tag in its tooltip: the take's name, the step while it is written, or why it is off", () => {
    expect(tagTip(2, "writing", { step: "Writing take 2 · Card.tsx" })).toBe("Writing take 2 · Card.tsx");
    expect(tagTip(2, "writing", { step: "Reading Card.tsx", label: "A ring" })).toBe("Take 2 · Reading Card.tsx");
    expect(tagTip(2, "writing", { label: "A ring" })).toBe("Take 2 · A ring · being written");
    expect(tagTip(3, "wait", { label: "A number" })).toBe("Take 3 · A number · waits its turn");
    expect(tagTip(1, "ready", { label: "A bar", stopped: true })).toBe("Take 1 · A bar · stopped");
    expect(tagTip(2, "gone", { why: "skipped" })).toBe("Take 2 · skipped");
    // The step of the last write names the take being written.
    const f = one({
      entries: [takes3({ steps: [write(1), write(2)] })],
      takes: [noted(take("r1", 1, 1)), take("r1", 2, 2)],
      running: "r1",
    });
    expect(f.tags[1]?.step).toBe("Writing take 2 · a.tsx");
  });

  it("acts on the shown take only once it is ready", () => {
    const writing = one({ entries: [takes3({ steps: [write(1)] })], takes: [take("r1", 1, 1)], running: "r1" });
    expect(actTake(writing, ["r1-1"])).toBeUndefined();
    const ready = one({ entries: [takes3({ steps: [write(1)] })], takes: [noted(take("r1", 1, 1))], running: "r1" });
    expect(actTake(ready, ["r1-1"])?.id).toBe("r1-1");
    expect(actTake(ready, [])).toBeUndefined();
  });
});

describe("what a frame outlines", () => {
  it("takes the union of the run's groups, and the shown take's groups as strong", () => {
    const takes = [take("r1", 1, 1), take("r1", 2, 2), take("r2", 1, 3)];
    const marks = {
      shown: "r1-2",
      groups: [
        { takes: ["r1-1", "r1-2"], stamps: ["a:1:1"], selectors: [] },
        { takes: ["r1-1"], stamps: ["b:1:1"], selectors: [".x"] },
        { takes: ["r1-2", "r2-1"], stamps: ["c:1:1"], selectors: [] },
        { takes: ["r2-1"], stamps: ["d:1:1"], selectors: [] },
      ],
    };
    const m = runMarks("r1", takes, marks, ["r1-2"]);
    expect(m.all).toEqual({ stamps: ["a:1:1", "b:1:1", "c:1:1"], selectors: [".x"] });
    expect(m.strong).toEqual({ stamps: ["a:1:1", "c:1:1"], selectors: [] });
    // Only another run's take shows: nothing of this run is strong.
    expect(runMarks("r1", takes, marks, ["r2-1"]).strong.stamps).toEqual([]);
    // Both runs show a take (T-019): each run's own shown take is strong.
    expect(runMarks("r1", takes, marks, ["r1-2", "r2-1"]).strong.stamps).toEqual(["a:1:1", "c:1:1"]);
    // A take that the state does not hold yet belongs to the run by its ID.
    expect(
      runMarks("r3", takes, { shown: "", groups: [{ takes: ["r3-1"], stamps: ["e"], selectors: [] }] }, []).all.stamps,
    ).toEqual(["e"]);
  });
});

describe("the shown take of each run (T-019)", () => {
  const r1 = [take("r1", 1, 1), take("r1", 2, 2)];
  const r2 = [take("r2", 1, 1)];

  it("chooses each run's own shown take, and toggles Original per run", () => {
    const showing = ["r1-2", "r2-1"];
    expect(chosenTake("r1", r1, showing, new Map())?.id).toBe("r1-2");
    expect(chosenTake("r2", r2, showing, new Map())?.id).toBe("r2-1");
    expect(showsOriginal(r1, showing)).toBe(false);
    // Run 1 shows the original: its picked take stays chosen; run 2 is not touched.
    expect(showsOriginal(r1, ["r2-1"])).toBe(true);
    expect(chosenTake("r1", r1, ["r2-1"], new Map([["r1", "r1-2"]]))?.id).toBe("r1-2");
    expect(showsOriginal(r2, ["r2-1"])).toBe(false);
  });

  it("reads the shown takes of a state from before T-019", () => {
    expect(showingOf({ shown: "r1-1" } as ThreadState)).toEqual(["r1-1"]);
    expect(showingOf({ shown: "" } as ThreadState)).toEqual([]);
    expect(showingOf({ shown: "r2-1", showing: ["r1-1", "r2-1"] })).toEqual(["r1-1", "r2-1"]);
  });

  it("names the asks that cover a take's files", () => {
    const all = [...r1, ...r2, take("r3", 1, 1)];
    const t = { ...r1[1]!, covered: [{ path: "src/styles.css", by: "r2-1" }] };
    expect(coverNote(t, all, ["r1", "r2", "r3"])?.text).toBe("Ask 2 holds styles.css");
    const two = {
      ...t,
      covered: [
        { path: "src/styles.css", by: "r2-1" },
        { path: "src/App.tsx", by: "r3-1" },
      ],
    };
    const note = coverNote(two, all, ["r1", "r2", "r3"])!;
    expect(note.text).toBe("Newer asks hold styles.css and App.tsx");
    expect(note.title).toBe(
      "styles.css shows Take 1 of ask 2, which is newer. App.tsx shows Take 1 of ask 3, which is newer. Show the original for those asks to see Take 2's version.",
    );
    expect(coverNote(r1[0]!, all, ["r1", "r2"])).toBeNull();
  });
});

describe("which bar is open", () => {
  const f = (run: string, running = false, queued = 0): FrameRun => ({
    run,
    running,
    queued,
    takes: [],
    tags: [],
    selected: [],
    step: "",
  });

  it("opens the newest run's bar, also while it works, or the one the person chose, or none", () => {
    expect(barRun([f("r1"), f("r2")], undefined)).toBe("r2");
    expect(barRun([f("r1"), f("r2")], "r1")).toBe("r1");
    expect(barRun([f("r1"), f("r2")], "")).toBe("");
    // The newest run works: it has its bar from the ask on (T-028).
    expect(barRun([f("r1"), f("r2", true)], undefined)).toBe("r2");
    expect(barRun([f("r1"), f("r2", true)], "r1")).toBe("r1");
    // A run that is gone falls back to the newest.
    expect(barRun([f("r1"), f("r2")], "r9")).toBe("r2");
    // An ask that waits has no bar: the run before it keeps its bar open.
    expect(barRun([f("r1"), f("r2", false, 1)], undefined)).toBe("r1");
    expect(barRun([f("r1"), f("r2", false, 1)], "r2")).toBe("r1");
    expect(barRun([f("r1"), f("r2", true), f("r3", false, 1)], undefined)).toBe("r2");
  });
});

describe("where the bar sits", () => {
  const v = { w: 1000, h: 800 };
  const size = { w: 300, h: 34 };

  it("sits above the element, lined up with its left edge", () => {
    expect(barSpot({ left: 100, top: 300, width: 200, height: 50 }, size, v)).toEqual({
      left: 100,
      top: 300 - BAR_GAP - 34,
      side: "above",
    });
  });

  it("sits below when there is no room above", () => {
    expect(barSpot({ left: 100, top: 20, width: 200, height: 50 }, size, v)).toEqual({
      left: 100,
      top: 20 + 50 + BAR_GAP,
      side: "below",
    });
  });

  it("keeps below when it sat below and still fits there, so a shorter bar does not jump above (T-028)", () => {
    // The bar with its status line did not fit above; without it, it would. It stays below.
    const el = { left: 100, top: 60, width: 200, height: 50 };
    expect(barSpot(el, { w: 300, h: 34 }, v).side).toBe("above");
    expect(barSpot(el, { w: 300, h: 34 }, v, "below")).toEqual({ left: 100, top: 60 + 50 + BAR_GAP, side: "below" });
    expect(barSpot(el, { w: 300, h: 34 }, v, "above").side).toBe("above");
  });

  it("sits outside a full-height element's left or right side, lined up with its top", () => {
    // A drawer on the right: the bar goes to its left, over the page behind it.
    expect(barSpot({ left: 600, top: 10, width: 400, height: 780 }, size, v)).toEqual({
      left: 600 - BAR_GAP - 300,
      top: 18,
      side: "left",
    });
    // A sidebar on the left: the bar goes to its right.
    expect(barSpot({ left: 0, top: 10, width: 200, height: 780 }, size, v)).toEqual({
      left: 200 + BAR_GAP,
      top: 18,
      side: "right",
    });
  });

  it("goes inside the bottom edge only when nothing else fits, never over the top", () => {
    expect(barSpot({ left: 0, top: 10, width: 1000, height: 780 }, size, v)).toEqual({
      left: BAR_GAP,
      top: 10 + 780 - BAR_GAP - 34,
      side: "inside",
    });
  });

  it("stays inside the viewport", () => {
    const s = barSpot({ left: 900, top: -400, width: 300, height: 2000 }, size, v);
    expect(s.left).toBeGreaterThanOrEqual(BAR_GAP);
    expect(s.left + size.w).toBeLessThanOrEqual(v.w - BAR_GAP);
    expect(s.top).toBeGreaterThanOrEqual(BAR_GAP);
    expect(s.top + size.h).toBeLessThanOrEqual(v.h - BAR_GAP);
    expect(barSpot({ left: -50, top: 300, width: 100, height: 50 }, size, v).left).toBe(BAR_GAP);
  });

  it("moves an older run's tag off a newer one's bar", () => {
    const bar = { left: 100, top: 100, width: 300, height: 34 };
    const tag = clearOf({ left: 100, top: 104, width: 80, height: 24 }, [bar], v);
    expect(tag.left).toBeGreaterThanOrEqual(400);
    expect(tag.top).toBe(104);
    // No room on the right: the next row.
    const wide = clearOf({ left: 100, top: 104, width: 600, height: 24 }, [bar], v);
    expect(wide.left).toBe(100);
    expect(wide.top).toBeGreaterThanOrEqual(134);
  });

  it("keeps the side it opened on while it fits, and comes back to it after a scroll (T-032, A5 and B4)", () => {
    // It opened above. A scroll takes the room above away: it goes below for now.
    const near = { left: 100, top: 30, width: 200, height: 50 };
    expect(barSpot(near, size, v, "above").side).toBe("below");
    // The scroll back gives the room back: above again, as when it opened.
    expect(barSpot({ ...near, top: 300 }, size, v, "above").side).toBe("above");
    // A bar that opened below stays below while it fits, though there is room above.
    expect(barSpot({ ...near, top: 300 }, size, v, "below").side).toBe("below");
  });

  it("keeps off another ask's element when another side has room (T-032, A6)", () => {
    // Ask 1 frames the heading; ask 2 the lead paragraph right under it.
    const heading = { left: 100, top: 100, width: 400, height: 40 };
    const lead = { left: 100, top: 146, width: 600, height: 30 };
    const at = barSpot(lead, size, v, undefined, [heading]);
    expect(at).toEqual({ left: 100, top: 146 + 30 + BAR_GAP, side: "below" });
    // The side it opened on gives way too, but only while another side is clear.
    expect(barSpot(lead, size, v, "above", [heading]).side).toBe("below");
    // No side is clear: the side it would take anyway.
    const all = { left: 0, top: 0, width: 1000, height: 800 };
    expect(barSpot(lead, size, v, undefined, [all]).side).toBe("above");
  });

  it("moves a tag off an open bar to another side, before it slides along a row (T-032, A6b)", () => {
    // The open bar of the run that works sits above the Save button, wider than the button.
    const save = { left: 285, top: 532, width: 152, height: 46 };
    const open = { left: 285, top: 484, width: 228, height: 40 };
    const clear = { left: 437, top: 532, width: 82, height: 46 };
    const tag = barSpot(clear, { w: 120, h: 24 }, v, undefined, [save, open]);
    expect(tag.side).toBe("below");
    expect(tag.top).toBe(532 + 46 + BAR_GAP);
  });

  it("stops at the viewport's edge over a tall element as its top scrolls off, and never jumps beside it (T-042, B5)", () => {
    // The invoices table, 1400 px tall, in a 520 px window. The bar opened above it.
    const short = { w: 1280, h: 520 };
    const bar = { w: 228, h: 40 };
    const table = (top: number) => ({ left: 264, top, width: 1008, height: 1400 });
    expect(barSpot(table(100), bar, short, "above")).toEqual({ left: 264, top: 100 - BAR_GAP - 40, side: "above" });
    // The page scrolls: the bar goes up with the table until it meets the edge, then it stays there.
    const tops = [60, 56, 40, 0, -300, -800].map((t) => barSpot(table(t), bar, short, "above"));
    expect(tops.map((s) => s.top)).toEqual([12, 8, 8, 8, 8, 8]);
    expect(tops.every((s) => s.side === "above" && s.left === 264)).toBe(true);
    // The table's bottom comes up: the bar leaves with it, as a sticky header does.
    expect(barSpot(table(30 - 1400), bar, short, "above").top).toBe(30 - BAR_GAP - 40);
    // An element that fits the viewport flips below as before (B4).
    expect(barSpot({ left: 100, top: 30, width: 200, height: 50 }, bar, short, "above").side).toBe("below");
    // A bar that opened below stays at the viewport's bottom edge while the table's bottom is below it.
    expect(barSpot(table(-200), bar, short, "below")).toEqual({ left: 264, top: 520 - BAR_GAP - 40, side: "below" });
  });
});

describe("where the bar's row sits, with its status line and expand (T-032)", () => {
  const v = { w: 1280, h: 700 };
  const el = { left: 264, top: 66, width: 195, height: 41 };

  it("puts the status line above the row when it fits, and the row stays where it was", () => {
    const tall = { left: 264, top: 300, width: 195, height: 41 };
    const plain = placeBar({ el: tall, w: 228, h: 40, stat: 0, slot: BAR_EXPAND_W }, v);
    const busy = placeBar({ el: tall, w: 228, h: 62, stat: 22, slot: BAR_EXPAND_W }, v);
    expect(busy.side).toBe("above");
    expect(busy.stat).toBe(true);
    expect(busy.box.top).toBe(plain.box.top - 22);
    expect(busy.box.top + busy.box.height).toBe(plain.box.top + plain.box.height);
  });

  it("hides the status line, not the side, when there is no room for it (A5)", () => {
    // A heading near the top: the row fits above it, the row and the status line do not.
    const plain = placeBar({ el, w: 262, h: 40, stat: 0, slot: 0 }, v, "above");
    const busy = placeBar({ el, w: 228, h: 62, stat: 22, slot: BAR_EXPAND_W }, v, "above");
    expect(plain.side).toBe("above");
    // The box is the bar at its widest: with the slot of expand, which shows while the chat is closed.
    expect(busy).toEqual({
      box: { left: 264, top: plain.box.top, width: 228 + BAR_EXPAND_W, height: 40 },
      side: "above",
      stat: false,
    });
  });

  it("puts the status line below the row when the bar sits below the element", () => {
    const top = { ...el, top: 10 };
    const busy = placeBar({ el: top, w: 228, h: 62, stat: 22, slot: BAR_EXPAND_W }, v);
    expect(busy.side).toBe("below");
    expect(busy.stat).toBe(true);
    expect(busy.box.top).toBe(10 + 41 + BAR_GAP);
  });

  it("keeps the row of tags in place when expand comes and goes on a bar left of its element (A10)", () => {
    // A form that fills a short window: the bar sits left of it, lined up with its right edge.
    const form = { left: 264, top: 3, width: 528, height: 396 };
    const short = { w: 1280, h: 400 };
    const closed = placeBar({ el: form, w: 228, h: 40, stat: 0, slot: 0 }, short);
    const open = placeBar({ el: form, w: 194, h: 40, stat: 0, slot: BAR_EXPAND_W }, short);
    expect(closed.side).toBe("left");
    expect(open.side).toBe("left");
    expect(open.box).toEqual(closed.box);
    // At the right edge of the viewport, the same.
    const edge = { left: 1150, top: 300, width: 100, height: 40 };
    expect(placeBar({ el: edge, w: 194, h: 40, stat: 0, slot: BAR_EXPAND_W }, v).box.left).toBe(
      placeBar({ el: edge, w: 228, h: 40, stat: 0, slot: 0 }, v).box.left,
    );
  });
});

describe("where the hold-Alt labels sit", () => {
  const v = { w: 1200, h: 800 };
  const g = LABEL_GAP;
  type B = { left: number; top: number; width: number; height: number };
  const hit = (a: B, b: B) =>
    a.left < b.left + b.width && a.left + a.width > b.left && a.top < b.top + b.height && a.top + a.height > b.top;
  const label = (anchor: B, w = 180, own: B[] = [anchor]) => ({ anchor, own, size: { w, h: 24 } });
  const noneOverlap = (spots: B[]) => {
    for (const [i, a] of spots.entries()) for (const b of spots.slice(i + 1)) expect(hit(a, b)).toBe(false);
  };

  // A project card with three outlined parts: the title, the budget block and its amounts.
  const card = { left: 240, top: 200, width: 360, height: 300 };
  const title = { left: 256, top: 216, width: 200, height: 30 };
  const budget = { left: 256, top: 380, width: 328, height: 70 };
  const amounts = { left: 260, top: 420, width: 200, height: 26 };

  it("sits above its outline, lined up with its right edge", () => {
    const [at] = labelSpots([label(budget)], v);
    expect(at).toEqual({ left: 256 + 328 - 180, top: 380 - g - 24, width: 180, height: 24 });
  });

  it("moves labels that start on one element apart, and keeps each off its outline", () => {
    // The T-005 run: three groups on the budget block of the first card.
    const asks = [label(budget, 170), label(budget, 190), label(budget, 200)];
    const spots = labelSpots(asks, v);
    noneOverlap(spots);
    for (const at of spots) expect(hit(at, budget)).toBe(false);
    // The second label slides along the top edge or goes below; none goes inside.
    expect(spots.every((at) => at.top + at.height <= budget.top || at.top >= budget.top + budget.height)).toBe(true);
  });

  it("keeps a label off the elements of the other groups when a spot near its own is free", () => {
    // The amounts' label would go above the amounts, inside the budget block that another group outlines.
    const spots = labelSpots([label(budget, 160), label(amounts, 160)], v);
    noneOverlap(spots);
    expect(hit(spots[1]!, budget)).toBe(false);
    expect(hit(spots[1]!, amounts)).toBe(false);
  });

  it("stays near its element when a card that holds the element covers every spot near it", () => {
    const spots = labelSpots([label(card), label(title)], v);
    noneOverlap(spots);
    const at = spots[1]!;
    // The title's label sits right above the title, though that is on the card.
    expect(at.top).toBe(title.top - g - 24);
    expect(hit(at, title)).toBe(false);
    expect(hit(at, card)).toBe(true);
  });

  it("goes below the outline when there is no room above", () => {
    const top = { left: 100, top: 6, width: 300, height: 40 };
    const [at] = labelSpots([label(top)], v);
    expect(at!.top).toBe(6 + 40 + g);
  });

  it("goes inside the outline only when nothing else fits, and stays in the viewport", () => {
    const page = { left: 0, top: 0, width: 1200, height: 800 };
    const spots = labelSpots([label(page), label(page)], v);
    noneOverlap(spots);
    for (const at of spots) {
      expect(at.left).toBeGreaterThanOrEqual(g);
      expect(at.top).toBeGreaterThanOrEqual(g);
      expect(at.left + at.width).toBeLessThanOrEqual(v.w - g);
      expect(at.top + at.height).toBeLessThanOrEqual(v.h - g);
    }
  });

  it("keeps a label off every outline of its own group, not only the first", () => {
    // The group's first element on screen, and another of its elements just above it:
    // the spot above the first element is on the other one.
    const first = { left: 100, top: 300, width: 120, height: 30 };
    const above = { left: 20, top: 266, width: 300, height: 30 };
    const [at] = labelSpots([label(first, 180, [first, above])], v);
    expect(hit(at!, first)).toBe(false);
    expect(hit(at!, above)).toBe(false);
  });
});

describe("the card of a take's note (T-030)", () => {
  const v = { w: 1280, h: 800 };
  const size = { w: 320, h: 300 };
  const hit = (a: { left: number; top: number; width: number; height: number }, b: typeof a) =>
    a.left < b.left + b.width && a.left + a.width > b.left && a.top < b.top + b.height && a.top + a.height > b.top;
  const box = (at: { left: number; top: number }) => ({ ...at, width: size.w, height: size.h });

  it("shows the shown take's card once it is ready; with [O] on, the chosen take's card with its options off", () => {
    const card = { title: "A ring", why: "The ring puts the amount left first.", points: ["A", "B"] };
    const f = frameRuns(
      thread({ entries: [ask("r1")], takes: [take("r1", 1, 1), { ...take("r1", 2, 2), card, note: card.why }] }),
    )[0]!;
    expect(cardTake(f, ["r1-2"], new Map())).toEqual({ take: f.takes[1], off: false });
    // Take 1 has no note: no card.
    expect(cardTake(f, ["r1-1"], new Map())).toBeUndefined();
    // The run shows the original: the card stays for the chosen take, with its options off.
    expect(cardTake(f, [], new Map([["r1", "r1-2"]]))).toEqual({ take: f.takes[1], off: true });
    expect(cardTake({ ...f, queued: 1 }, ["r1-2"], new Map())).toBeUndefined();
    // A take of a run that works shows its card once the agent noted it.
    const working = frameRuns(
      thread({ entries: [ask("r1")], takes: [take("r1", 1, 1)], running: "r1", showing: ["r1-1"] }),
    )[0]!;
    expect(cardTake(working, ["r1-1"], new Map())).toBeUndefined();
  });

  /** The room around a frame: bars, the frames of other asks, and the panel. */
  const room = (bars: B[] = [], panel: B | null = null, frames: B[] = []): CardRoom => ({ bars, frames, panel });
  type B = { left: number; top: number; width: number; height: number };
  const inside = (a: B, b: B) =>
    a.left <= b.left && a.top <= b.top && a.left + a.width >= b.left + b.width && a.top + a.height >= b.top + b.height;

  it("goes right of the frame, else left, else below, else above, else where it covers the least", () => {
    const bar = { left: 300, top: 252, width: 220, height: 40 };
    // Room on the right: lined up with the bar's top.
    const right = cardSpot({ left: 300, top: 300, width: 400, height: 200 }, bar, size, v, room([bar]));
    expect(right).toEqual({ left: 712, top: 252, side: "right", key: "block/block" });
    // No room on the right: left of the frame.
    const wide = { left: 400, top: 300, width: 600, height: 200 };
    expect(cardSpot(wide, { ...bar, left: 400 }, size, v, room()).side).toBe("left");
    expect(cardSpot(wide, { ...bar, left: 400 }, size, v, room()).left).toBe(400 - 12 - 320);
    // No room on either side: below the frame, then above it.
    const full = { left: 100, top: 80, width: 1080, height: 300 };
    expect(cardSpot(full, null, size, v, room())).toEqual({ left: 100, top: 392, side: "below", key: "block" });
    const low = { left: 100, top: 420, width: 1080, height: 300 };
    expect(cardSpot(low, null, size, v, room())).toEqual({ left: 100, top: 108, side: "above", key: "block" });
    // The whole page: nothing is free, and every spot is inside the frame. Beside the bar, off it.
    const page = { left: 0, top: 0, width: 1280, height: 800 };
    const pageBar = { left: 8, top: 8, width: 200, height: 40 };
    expect(cardSpot(page, pageBar, size, v, room([pageBar]))).toEqual({ left: 220, top: 8, side: "least" });
    // The content beside a 200 px sidebar: the card narrows into the sidebar's strip, left of the frame.
    const main = { left: 196, top: 20, width: 1080, height: 780 };
    const mainBar = { left: 202, top: 26, width: 240, height: 40 };
    const strip = cardSpot(main, mainBar, size, v, room([mainBar]));
    expect(strip).toEqual({ left: 8, top: 20, side: "left", width: 196 - 12 - 8, key: "block/block" });
    // A strip narrower than CARD_MIN_W is no room: the card covers what it must, but not the bar.
    const wider = { ...main, left: 120 };
    const least = cardSpot(wider, mainBar, size, v, room([mainBar]));
    expect(least.side).toBe("least");
    expect(hit(box(least), mainBar)).toBe(false);
    expect(inside(wider, box(least))).toBe(false);
  });

  it("keeps clear of the bars and the panel, and stays inside the viewport", () => {
    const frame = { left: 300, top: 300, width: 400, height: 200 };
    const panel = { left: 860, top: 0, width: 420, height: 800 };
    const bar = { left: 300, top: 252, width: 220, height: 40 };
    // The panel takes the right side: the card goes left of the frame.
    const moved = { ...frame, left: 400 };
    const at = cardSpot(moved, { ...bar, left: 400 }, size, v, room([{ ...bar, left: 400 }], panel));
    expect(at).toEqual({ left: 68, top: 252, side: "left", key: "block/block" });
    expect(hit(box(at), panel)).toBe(false);
    // An older run's bar right of the frame: the card goes below the bar's line, by the frame's top.
    const other = { left: 712, top: 252, width: 200, height: 40 };
    const below = cardSpot(frame, bar, size, v, room([bar, other]));
    expect(below).toEqual({ left: 712, top: 300, side: "right", key: "block/frame" });
    // A narrow window with the panel open: no side has room for the whole card, so it narrows into the
    // strip left of the frame, and stays off the frame and the panel.
    const narrow = { w: 900, h: 600 };
    const h1 = { left: 264, top: 120, width: 320, height: 50 };
    const h1Bar = { left: 264, top: 72, width: 200, height: 40 };
    const side = { left: 477, top: 124, width: 400, height: 400 };
    const spot = cardSpot(h1, h1Bar, { w: 320, h: 460 }, narrow, room([h1Bar], side));
    expect(spot).toEqual({ left: 8, top: 8, side: "left", width: 264 - 12 - 8, key: "block/block" });
    // With a strip too narrow too, the card covers what it must, off the panel and the bar.
    const tightBar = { ...h1Bar, left: 150 };
    const tight = cardSpot({ ...h1, left: 150 }, tightBar, { w: 320, h: 460 }, narrow, room([tightBar], side));
    expect(tight.side).toBe("least");
    expect(hit({ ...tight, width: 320, height: 460 }, side)).toBe(false);
    expect(hit({ ...tight, width: 320, height: 460 }, tightBar)).toBe(false);
    // A tall card scrolls inside: it is never taller than the viewport allows.
    const tall = cardSpot(frame, bar, { w: 320, h: 2000 }, v, room());
    expect(tall.top).toBe(8);
  });

  it("starts the right spot right of the frame and its bar, so the element's width does not move it (T-032, A1)", () => {
    // The Save button, 152 px with its frame, under a bar 228 px wide, near the bottom of a short window.
    const short = { w: 1280, h: 620 };
    const card = { w: 320, h: 392 };
    const bar = { left: 285, top: 484, width: 228, height: 40 };
    const frame = (width: number) => ({ left: 285, top: 532, width, height: 46 });
    const first = cardSpot(frame(152), bar, card, short, room([bar]));
    expect(first).toEqual({ left: 285 + 228 + CARD_GAP, top: 620 - 8 - 392, side: "right", key: "block/block" });
    expect(hit(box(first), bar)).toBe(false);
    // The element grows by the bar's overhang, as on a slider's release: the card stays.
    for (const w of [160, 200, 228]) expect(cardSpot(frame(w), bar, card, short, room([bar]))).toEqual(first);
    // Wider than the bar, it moves with the frame's edge, on the same side.
    expect(cardSpot(frame(252), bar, card, short, room([bar]))).toEqual({ ...first, left: 285 + 252 + CARD_GAP });
  });

  it("starts the left spot left of both, and the above spot above the bar", () => {
    // An element at the right edge: its bar is pushed in from the edge, so it sticks out on the left.
    const frame = { left: 1100, top: 300, width: 172, height: 60 };
    const bar = { left: 1044, top: 252, width: 228, height: 40 };
    const left = cardSpot(frame, bar, size, v, room([bar]));
    expect(left).toEqual({ left: 1044 - CARD_GAP - 320, top: 252, side: "left", key: "block/block" });
    // A row as wide as a narrow window: the card goes above the bar, not over it (the 800×600 resize).
    const row = { left: 31, top: 419, width: 738, height: 41 };
    const rowBar = { left: 31, top: 371, width: 228, height: 40 };
    const above = cardSpot(row, rowBar, { w: 320, h: 228 }, { w: 800, h: 600 }, room([rowBar]));
    expect(above).toEqual({ left: 31, top: 371 - CARD_GAP - 228, side: "above", key: "block" });
  });

  it("keeps off the frames of other asks (T-032, A7)", () => {
    // The Save button with its bar, and the Clear button of another ask right of it.
    const save = { left: 285, top: 532, width: 152, height: 46 };
    const bar = { left: 285, top: 484, width: 228, height: 40 };
    const clear = { left: 437, top: 532, width: 103, height: 46 };
    const at = cardSpot(save, bar, { w: 320, h: 184 }, { w: 1280, h: 860 }, room([bar], null, [clear]));
    expect(hit({ ...at, width: 320, height: 184 }, clear)).toBe(false);
    // Right of the bar is on the Clear button: the card goes below.
    expect(at).toEqual({ left: 285, top: 578 + CARD_GAP, side: "below", key: "block" });
  });

  it("keeps the side it opened on while that side has room, also narrowed (T-032, A8)", () => {
    // A form that fills a short window; its bar sits left of it. With the panel on the right, the card
    // opened in the strip left of the form, under the bar.
    const short = { w: 1280, h: 400 };
    const card = { w: 320, h: 184 };
    const form = { left: 264, top: 3, width: 528, height: 396 };
    const bar = { left: 28, top: 11, width: 228, height: 40 };
    const panel = { left: 860, top: 37, width: 392, height: 286 };
    const opened = cardSpot(form, bar, card, short, room([bar], panel));
    expect(opened).toEqual({
      left: 8,
      top: 11 + 40 + CARD_GAP,
      side: "left",
      width: 264 - CARD_GAP - 8,
      key: "frame/bar",
    });
    // The chat closes: right of the form is free now, but the card keeps its spot.
    expect(cardSpot(form, bar, card, short, room([bar]), { prefer: opened })).toEqual(opened);
    // Without the spot it opened on, it goes right.
    expect(cardSpot(form, bar, card, short, room([bar])).side).toBe("right");
  });

  it("keeps the spot it opened on, not only the side, while it is free (T-032)", () => {
    // A heading under a bar that is wider than it. The panel takes the right edge of the window, so
    // the spot right of the bar has no room: the card opened right of the heading, under the bar.
    const h1 = { left: 264, top: 66, width: 211, height: 41 };
    const bar = { left: 264, top: 18, width: 262, height: 40 };
    const card = { w: 320, h: 205 };
    const panel = { left: 856, top: 83, width: 400, height: 393 };
    const opened = cardSpot(h1, bar, card, { w: 1280, h: 520 }, room([bar], panel));
    expect(opened).toEqual({ left: 264 + 211 + CARD_GAP, top: 66, side: "right", key: "frame/frame" });
    // The chat closes: the spot right of the bar is free now, but the card stays where it is.
    expect(cardSpot(h1, bar, card, { w: 1280, h: 520 }, room([bar]), { prefer: opened })).toEqual(opened);
  });

  it("narrows into the strip under a bar beside a tall element, not over its own frame (T-032, B5)", () => {
    // A table taller than the viewport, scrolled: the bar sits left of it, over the sidebar.
    const short = { w: 1280, h: 520 };
    const table = { left: 264, top: -200, width: 1008, height: 1400 };
    const bar = { left: 28, top: 42, width: 228, height: 40 };
    const at = cardSpot(table, bar, { w: 320, h: 272 }, short, room([bar]), { heightAt: () => 335 });
    expect(at).toEqual({ left: 8, top: 42 + 40 + CARD_GAP, side: "left", width: 264 - CARD_GAP - 8, key: "frame/bar" });
  });

  it("places a strip card at its height as measured at the strip's width (T-032, A2)", () => {
    const main = { left: 196, top: 20, width: 1080, height: 780 };
    const widths: number[] = [];
    const at = cardSpot(main, null, { w: 320, h: 300 }, { w: 1280, h: 600 }, room(), {
      heightAt: (w) => {
        widths.push(w);
        return 580;
      },
    });
    // Measured once: 580 px tall, so it moves up from the frame's top to stay inside the viewport.
    expect(widths).toEqual([196 - CARD_GAP - 8]);
    expect(at).toEqual({ left: 8, top: 600 - 8 - 580, side: "left", width: 176, key: "block/block" });
  });

  it("goes where it covers the least when nothing is free: off the panel, never inside its own frame (T-032, B11)", () => {
    // A 700×600 window: a stat as wide as the content, its bar, and the panel over the right half.
    const small = { w: 700, h: 600 };
    const card = { w: 320, h: 228 };
    const frame = { left: 31, top: 419, width: 638, height: 41 };
    const bar = { left: 31, top: 371, width: 228, height: 40 };
    const panel = { left: 277, top: 123, width: 400, height: 392 };
    const at = cardSpot(frame, bar, card, small, room([bar], panel), { heightAt: () => 284 });
    // It narrows into the space left of the panel, above the bar, and covers nothing.
    expect(at).toEqual({ left: 8, top: 371 - CARD_GAP - 284, side: "least", width: 277 - CARD_GAP - 8 });
    expect(at.width).toBeGreaterThanOrEqual(CARD_MIN_W);
    // A frame that fills the viewport but for a corner: the card does not sit inside the frame.
    const big = { left: 0, top: 0, width: 1280, height: 600 };
    const bigBar = { left: 8, top: 8, width: 228, height: 40 };
    const far = cardSpot(big, bigBar, size, v, room([bigBar]));
    expect(inside(big, box(far))).toBe(false);
  });

  it("narrows into the strip up to the panel's edge, so it keeps its side with the chat open (T-042, A2-2)", () => {
    // The Save button under its bar in a short window, with the panel on the right. The card opened right of the bar.
    const short = { w: 1280, h: 620 };
    const card = { w: 320, h: 374 };
    const bar = { left: 285, top: 484, width: 228, height: 40 };
    const panel = { left: 856, top: 24, width: 400, height: 560 };
    const opened = { side: "right" as const, key: "block/block" };
    // An option widens the button past its bar: the whole card no longer fits left of the panel.
    const wide = { left: 285, top: 532, width: 252, height: 46 };
    const at = cardSpot(wide, bar, card, short, room([bar], panel), { prefer: opened, heightAt: () => 418 });
    const strip = panel.left - CARD_GAP - (285 + 252 + CARD_GAP);
    expect(at).toEqual({
      left: 285 + 252 + CARD_GAP,
      top: 620 - 8 - 418,
      side: "right",
      width: strip,
      key: "block/block",
    });
    expect(hit({ ...at, width: strip, height: 418 }, panel)).toBe(false);
    // Without the side it opened on, the card goes above, as before: the side it keeps is what holds it.
    expect(cardSpot(wide, bar, card, short, room([bar], panel), { heightAt: () => 418 }).side).toBe("above");
  });

  it("tries the rows past another ask's frame before it narrows over the sidebar (T-042, A2-6)", () => {
    // The heading of ask A under its bar; the lead paragraph of ask B right under it, with B's queue tag.
    const a = { left: 264, top: 120, width: 271, height: 41 };
    const bar = { left: 264, top: 72, width: 228, height: 40 };
    const b = { left: 264, top: 165, width: 974, height: 26 };
    const tag = { left: 264, top: 199, width: 120, height: 24 };
    const card = { w: 320, h: 184 };
    const at = cardSpot(a, bar, card, { w: 1280, h: 860 }, room([bar, tag], null, [b]), {
      prefer: { side: "right", key: "block/block" },
    });
    // Right of the heading still, just under B's paragraph: not 539 px away over the sidebar.
    expect(at).toEqual({ left: 264 + 271 + CARD_GAP, top: 165 + 26 + CARD_GAP, side: "right", key: "block/clear" });
    expect(hit({ ...at, width: 320, height: 184 }, b)).toBe(false);
    // A new card goes there too.
    expect(cardSpot(a, bar, card, { w: 1280, h: 860 }, room([bar, tag], null, [b]))).toEqual(at);
  });

  it("keeps off the dock (T-044, A3-7)", () => {
    const wide = { w: 1280, h: 860 };
    const frame = { left: 700, top: 700, width: 160, height: 90 };
    const bar = { left: 700, top: 652, width: 228, height: 40 };
    const card = { w: 320, h: 184 };
    const dock = dockBox("bottom-right", wide);
    // Without the dock in its room, the card goes right of the block, over the dock.
    const over = cardSpot(frame, bar, card, wide, room([bar]));
    expect(over.side).toBe("right");
    expect(hit({ ...over, width: 320, height: 184 }, dock)).toBe(true);
    const at = cardSpot(frame, bar, card, wide, { ...room([bar]), dock });
    expect(at.side).toBe("left");
    expect(hit({ ...at, width: 320, height: 184 }, dock)).toBe(false);
  });

  it("covers a bar only when every spot covers one (T-044, B14)", () => {
    // 390 × 844 with the chat open: the panel takes the middle, the bar sits above the button.
    const phone = { w: 390, h: 844 };
    const frame = { left: 33, top: 742, width: 152, height: 46 };
    const bar = { left: 33, top: 694, width: 228, height: 40 };
    const panel = { left: 25, top: 80, width: 340, height: 556 };
    const card = { w: 320, h: 374 };
    const at = cardSpot(frame, bar, card, phone, room([bar], panel));
    expect(at.side).toBe("least");
    // The bar's Keep and Skip stay in reach; the card's head shows above the panel.
    expect(hit({ ...at, width: 320, height: 374 }, bar)).toBe(false);
    expect(at.top).toBeLessThan(panel.top);
  });
});

describe("the place that the card of a take's note keeps (T-042)", () => {
  const frame = { left: 600, top: 400, width: 160, height: 90 };
  const right: CardSpot = { left: 772, top: 352, side: "right", key: "block/block" };
  const left: CardSpot = { left: 268, top: 352, side: "left", key: "block/block" };
  const now = (t: number, scrolling = false, f = frame): CardNow => ({
    run: "r1",
    take: "t1",
    now: t,
    frame: f,
    scrolling,
  });

  it("keeps the spot it opened on, and while the page scrolls, the spot where it is now", () => {
    const first = nextCardMemory(null, right, now(0));
    expect(first).toEqual({ mem: expect.objectContaining({ at: right, cur: right, since: 0 }), hold: false, wait: 0 });
    expect(keptSpot(first.mem, now(1000))).toBe(right);
    // The panel opens on the right: the card goes left at once, and still keeps the spot it opened on.
    const moved = nextCardMemory(first.mem, left, now(1000));
    expect(moved.hold).toBe(false);
    expect(moved.mem.at).toBe(right);
    expect(keptSpot(moved.mem, now(1100))).toBe(right);
    // While the page scrolls, the spot where it is now comes first: it does not go back right for a moment.
    expect(keptSpot(moved.mem, now(1100, true))).toBe(left);
    // Another take's card keeps nothing.
    expect(keptSpot(moved.mem, { ...now(1100), take: "t2" })).toBeUndefined();
  });

  it("holds its side for a moment while the page scrolls, then changes sides once (B2-2)", () => {
    const mem = nextCardMemory(null, left, now(0)).mem;
    // The scroll takes the room on the left away: the card stays where it is.
    const a = nextCardMemory(mem, right, now(1000, true));
    expect(a).toMatchObject({ hold: true, wait: CARD_HOLD });
    const b = nextCardMemory(a.mem, right, now(1000 + CARD_HOLD - 50, true));
    expect(b).toMatchObject({ hold: true, wait: 50 });
    // The room is back within the moment: it never moved.
    const back = nextCardMemory(b.mem, left, now(1000 + CARD_HOLD - 40, true));
    expect(back.hold).toBe(false);
    expect(back.mem.lost).toBe(0);
    // No room for the whole moment: it changes sides, and the new side comes first while the page scrolls.
    const c = nextCardMemory(b.mem, right, now(1000 + CARD_HOLD, true));
    expect(c.hold).toBe(false);
    expect(c.mem.cur).toBe(right);
    expect(keptSpot(c.mem, now(1400, true))).toBe(right);
    // Without a scroll, the card does not wait.
    expect(nextCardMemory(mem, right, now(1000)).hold).toBe(false);
  });

  it("takes a new spot when its frame changes size just after it shows, as on a take switch (A2-7)", () => {
    // The new take's card is placed while the page still shows the old take, which is wide.
    const wide = { ...frame, width: 791 };
    const below: CardSpot = { left: 600, top: 502, side: "below", key: "block" };
    const first = nextCardMemory(null, below, now(0, false, wide)).mem;
    // The page shows the new take a frame later: the element is narrower, and the card goes right.
    expect(keptSpot(first, now(40))).toBeUndefined();
    const settled = nextCardMemory(first, right, now(40)).mem;
    expect(settled.at).toBe(right);
    expect(keptSpot(settled, now(100))).toBe(right);
    // Later, a change of the element's size keeps the spot, as before (T-032).
    expect(keptSpot(settled, now(CARD_SETTLE + 100, false, wide))).toBe(right);
  });
});
