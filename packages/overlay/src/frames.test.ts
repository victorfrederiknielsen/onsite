import type { Entry, TakeView, ThreadState } from "@onsite/core";
import { describe, expect, it } from "vitest";
import { BAR_GAP, barRun, barSpot, clearOf, frameRuns, runMarks, stepTag } from "./frames.ts";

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
    const f = frameRuns(t, new Set());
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
    expect(frameRuns(t, new Set()).map((x) => [x.run, x.running, x.queued])).toEqual([
      ["r1", true, 0],
      ["r2", false, 1],
      ["r3", false, 2],
    ]);
  });

  it("leaves out a run that the person hid", () => {
    const t = thread({ entries: [ask("r1")], takes: [take("r1", 1, 1)] });
    expect(frameRuns(t, new Set(["r1"]))).toEqual([]);
  });

  it("names the current step in the tag", () => {
    expect(stepTag([], false)).toBe("Working…");
    expect(stepTag([{ tool: "src_read", path: "src/components/ProjectCard.tsx" }], false)).toBe(
      "Reading ProjectCard.tsx",
    );
    expect(stepTag([{ tool: "src_list", path: "src" }], false)).toBe("Looking through src");
    expect(stepTag([{ tool: "src_edit", path: "src/styles.css", take: 2 }], false)).toBe("Editing styles.css");
    expect(stepTag([{ tool: "src_write", path: "src/styles.css", take: 2 }], true)).toBe("Editing styles.css · Take 2");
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
    const m = runMarks("r1", takes, marks, "r1-2");
    expect(m.all).toEqual({ stamps: ["a:1:1", "b:1:1", "c:1:1"], selectors: [".x"] });
    expect(m.strong).toEqual({ stamps: ["a:1:1", "c:1:1"], selectors: [] });
    // Another run's take shows: nothing of this run is strong.
    expect(runMarks("r1", takes, marks, "r2-1").strong.stamps).toEqual([]);
    // A take that the state does not hold yet belongs to the run by its ID.
    expect(
      runMarks("r3", takes, { shown: "", groups: [{ takes: ["r3-1"], stamps: ["e"], selectors: [] }] }, "").all.stamps,
    ).toEqual(["e"]);
  });
});

describe("which bar is open", () => {
  const f = (run: string, running = false, queued = 0) => ({ run, running, queued, takes: [], selected: [], step: "" });

  it("opens the newest finished run's bar, or the one the person chose, or none", () => {
    expect(barRun([f("r1"), f("r2")], undefined)).toBe("r2");
    expect(barRun([f("r1"), f("r2")], "r1")).toBe("r1");
    expect(barRun([f("r1"), f("r2")], "")).toBe("");
    // The newest run works: it shows its tag, and older bars stay closed.
    expect(barRun([f("r1"), f("r2", true)], undefined)).toBe("");
    // A run that is gone falls back to the newest.
    expect(barRun([f("r1"), f("r2")], "r9")).toBe("r2");
    // An ask that waits has no bar: the finished run keeps its bar open.
    expect(barRun([f("r1"), f("r2", false, 1)], undefined)).toBe("r1");
    expect(barRun([f("r1"), f("r2", false, 1)], "r2")).toBe("r1");
    expect(barRun([f("r1"), f("r2", true), f("r3", false, 1)], undefined)).toBe("");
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
