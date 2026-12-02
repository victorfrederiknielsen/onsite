import type { Entry, TakeView, ThreadState } from "@onsite/core";
import { describe, expect, it } from "vitest";
import { cardSpot } from "./card.ts";
import {
  actTake,
  anyReady,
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

  it("goes right of the frame, else left, else below, else above, else beside the bar", () => {
    const bar = { left: 300, top: 252, width: 220, height: 40 };
    // Room on the right: lined up with the bar's top.
    const right = cardSpot({ left: 300, top: 300, width: 400, height: 200 }, bar, size, v, [bar]);
    expect(right).toEqual({ left: 712, top: 252, side: "right" });
    // No room on the right: left of the frame.
    const wide = { left: 400, top: 300, width: 600, height: 200 };
    expect(cardSpot(wide, { ...bar, left: 400 }, size, v, []).side).toBe("left");
    expect(cardSpot(wide, { ...bar, left: 400 }, size, v, []).left).toBe(400 - 12 - 320);
    // No room on either side: below the frame, then above it.
    const full = { left: 100, top: 80, width: 1080, height: 300 };
    expect(cardSpot(full, null, size, v, [])).toEqual({ left: 100, top: 392, side: "below" });
    const low = { left: 100, top: 420, width: 1080, height: 300 };
    expect(cardSpot(low, null, size, v, [])).toEqual({ left: 100, top: 108, side: "above" });
    // The whole page: beside the bar.
    const page = { left: 0, top: 0, width: 1280, height: 800 };
    const pageBar = { left: 8, top: 8, width: 200, height: 40 };
    expect(cardSpot(page, pageBar, size, v, [pageBar])).toEqual({ left: 220, top: 8, side: "bar" });
    // The content beside a 200 px sidebar: the card narrows into the sidebar's strip, left of the frame.
    const main = { left: 196, top: 20, width: 1080, height: 780 };
    const mainBar = { left: 202, top: 26, width: 240, height: 40 };
    const strip = cardSpot(main, mainBar, size, v, [mainBar]);
    expect(strip).toMatchObject({ left: 8, side: "left", width: 196 - 12 - 8 });
    expect(strip.top).toBe(26);
    // A strip narrower than CARD_MIN_W is no room: beside the bar.
    const wider = { ...main, left: 120 };
    expect(cardSpot(wider, mainBar, size, v, [mainBar]).side).toBe("bar");
  });

  it("keeps clear of the bars and the panel, and stays inside the viewport", () => {
    const frame = { left: 300, top: 300, width: 400, height: 200 };
    const panel = { left: 860, top: 0, width: 420, height: 800 };
    const bar = { left: 300, top: 252, width: 220, height: 40 };
    // The panel takes the right side: the card goes left of the frame.
    const moved = { ...frame, left: 400 };
    const at = cardSpot(moved, { ...bar, left: 400 }, size, v, [{ ...bar, left: 400 }, panel]);
    expect(at).toEqual({ left: 68, top: 252, side: "left" });
    expect(hit(box(at), panel)).toBe(false);
    // An older run's bar right of the frame: the card goes below the bar's line, by the frame's top.
    const other = { left: 712, top: 252, width: 200, height: 40 };
    const below = cardSpot(frame, bar, size, v, [bar, other]);
    expect(below).toEqual({ left: 712, top: 300, side: "right" });
    // A narrow window with the panel open: no side has room for the whole card, so it narrows into the
    // strip left of the frame, and stays off the frame and the panel.
    const narrow = { w: 900, h: 600 };
    const h1 = { left: 264, top: 120, width: 320, height: 50 };
    const h1Bar = { left: 264, top: 72, width: 200, height: 40 };
    const side = { left: 477, top: 124, width: 400, height: 400 };
    const spot = cardSpot(h1, h1Bar, { w: 320, h: 460 }, narrow, [h1Bar, side]);
    expect(spot).toEqual({ left: 8, top: 8, side: "left", width: 264 - 12 - 8 });
    // With a strip too narrow too, the card goes beside the bar, off the panel.
    const tight = cardSpot({ ...h1, left: 150 }, { ...h1Bar, left: 150 }, { w: 320, h: 460 }, narrow, [
      { ...h1Bar, left: 150 },
      side,
    ]);
    expect(tight.side).toBe("bar");
    // A tall card scrolls inside: it is never taller than the viewport allows.
    const tall = cardSpot(frame, bar, { w: 320, h: 2000 }, v, []);
    expect(tall.top).toBe(8);
  });
});
