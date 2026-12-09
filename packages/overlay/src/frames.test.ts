import type { AskView, Entry, LiveReply, LiveStep, StepView, TakeView, ThreadState } from "@onsite/core";
import { describe, expect, it } from "vitest";
import {
  askMarks,
  chosenTab,
  clearOf,
  FRAME_LABELS,
  FRAME_LINE,
  FRAME_MOTIONS,
  FRAME_OUTLINES,
  FRAME_PAD,
  type FrameAsk,
  frameAsks,
  frameLabelsFrom,
  frameMotionFrom,
  frameOutlineFrom,
  inBoxes,
  LABEL_GAP,
  labelShows,
  labelSpot,
  labelSpots,
  showingOf,
  shownTag,
  stepTag,
} from "./frames.ts";
import { takeBarView } from "./takebar.ts";
import { activityLine, refinedNo, runTakes } from "./takemsg.ts";
import { coverNote, doneMeta, tagTip, takeRef } from "./words.ts";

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
  version: 1,
  line: `${run}-${n}`,
  state,
  files: [],
});
/** Version `version` of a take, made by run `run` on `line`. */
const version = (run: string, line: string, no: number, v: number, state: TakeView["state"] = "open"): TakeView => ({
  ...take(run, 1, no, state),
  version: v,
  line,
});
const one = (id: string, runs = [id], p: Partial<AskView> = {}): AskView => ({
  id,
  title: id === "r1" ? "Budget" : "Chart",
  runs,
  shown: "",
  state: "ready",
  seq: 1,
  ...p,
});
const thread = (p: Partial<ThreadState>): ThreadState => ({
  entries: [],
  takes: [],
  comments: [],
  asks: [],
  shown: "",
  showing: [],
  running: [],
  seq: 1,
  ...p,
});
/** A state whose asks are each person's entry on its own, as an older log folds. */
const own = (p: Partial<ThreadState>): ThreadState => {
  const t = thread(p);
  return {
    ...t,
    asks: t.entries
      .filter((e) => e.who === "person")
      .map((e) => one(e.id, [e.id], { shown: (t.showing ?? []).find((id) => id.startsWith(`${e.id}-`)) ?? "" })),
  };
};

describe("which asks show a frame", () => {
  it("frames an ask that works, and an ask with an open take, oldest first", () => {
    const t = own({
      entries: [ask("r1", ["a.tsx:1:1"]), ask("r2"), ask("r3"), ask("r4")],
      takes: [take("r1", 1, 1), take("r2", 1, 2, "kept"), take("r3", 1, 3, "skipped"), take("r3", 2, 4, "aside")],
      running: ["r4"],
    });
    const f = frameAsks(t);
    expect(f.map((x) => [x.ask, x.running])).toEqual([
      ["r1", ""],
      ["r4", "r4"],
    ]);
    expect(f[0]?.selected).toEqual(["a.tsx:1:1"]);
  });

  it("frames the asks that wait in the queue, with their place", () => {
    const t = own({
      entries: [ask("r1"), ask("r2", ["b.tsx:2:1"]), ask("r3")],
      running: ["r1"],
      queue: ["r2", "r3"],
    });
    expect(frameAsks(t).map((x) => [x.ask, x.running, x.queued])).toEqual([
      ["r1", "r1", 0],
      ["r2", "", 1],
      ["r3", "", 2],
    ]);
  });

  it("holds every run of an ask in one frame, with the elements of each run", () => {
    const t = thread({
      entries: [ask("r1", ["a.tsx:1:1"]), ask("r2", ["b.tsx:1:1"])],
      asks: [one("r1", ["r1", "r2"])],
      takes: [take("r1", 1, 1)],
      running: ["r2"],
    });
    const f = frameAsks(t);
    expect(f.map((x) => [x.ask, x.title, x.running])).toEqual([["r1", "Budget", "r2"]]);
    expect(f[0]?.selected).toEqual(["a.tsx:1:1", "b.tsx:1:1"]);
  });

  it("names the current step", () => {
    expect(stepTag([], false)).toBe("Working…");
    expect(stepTag([{ tool: "src_read", path: "src/components/ProjectCard.tsx" }], false)).toBe(
      "Reading ProjectCard.tsx",
    );
    expect(stepTag([{ tool: "src_list", path: "src" }], false)).toBe("Looking through src");
    expect(stepTag([{ tool: "src_edit", path: "src/styles.css", take: 2 }], false)).toBe("Writing styles.css");
    expect(stepTag([{ tool: "src_write", path: "src/styles.css", take: 2 }], true)).toBe("Writing take 2 · styles.css");
    expect(stepTag([{ tool: "page_look", path: "" }], false)).toBe("Looking at the page");
  });

  it("names what the run does now over the last logged step", () => {
    const read: StepView[] = [{ tool: "src_read", path: "src/CLAUDE.md" }];
    const at = Date.parse("2026-01-01T00:10:00.000Z");
    const live = (p: Partial<LiveReply>): LiveReply => ({ run: "r1", text: "", ...p });
    const writing = (p: Partial<Extract<LiveStep, { type: "writing" }>>): LiveStep => ({
      type: "writing",
      tool: "src_write",
      chars: 0,
      ...p,
    });
    expect(stepTag(read, false, live({ step: writing({}) }), at)).toBe("Writing a file");
    expect(stepTag(read, false, live({ step: writing({ chars: 2100 }) }), at)).toBe("Writing a file · 2.1 kB");
    expect(stepTag(read, false, live({ step: writing({ path: "src/ActionBar.tsx", chars: 12_400 }) }), at)).toBe(
      "Writing ActionBar.tsx · 12 kB",
    );
    expect(
      stepTag(read, true, live({ step: writing({ tool: "src_edit", path: "src/a.tsx", take: 2, chars: 300 }) }), at),
    ).toBe("Editing take 2 · a.tsx · 0.3 kB");
    expect(stepTag(read, false, live({ step: { type: "thinking" } }), at)).toBe("Thinking…");
    expect(stepTag(read, false, live({ step: { type: "thinking", tokens: 4240 } }), at)).toBe("Thinking · 4.2k tokens");
    expect(stepTag(read, false, live({ step: { type: "thinking", tokens: 800 } }), at)).toBe("Thinking · 800 tokens");
    expect(stepTag(read, false, live({ step: { type: "retrying", attempt: 3, max: 10, status: 529 } }), at)).toBe(
      "Claude is busy · trying again, 3 of 10",
    );
    const since = (s: number) => new Date(at - s * 1000).toISOString();
    expect(
      stepTag(
        read,
        false,
        live({ step: { type: "tool", tool: "src_read", path: "src/a/Labs.tsx", since: since(2) } }),
        at,
      ),
    ).toBe("Reading Labs.tsx");
    expect(
      stepTag(
        read,
        false,
        live({ step: { type: "tool", tool: "src_read", path: "src/a/Labs.tsx", since: since(40) } }),
        at,
      ),
    ).toBe("Reading Labs.tsx · 0:40");
    expect(stepTag(read, false, live({ step: { type: "tool", tool: "page_look", since: since(1) } }), at)).toBe(
      "Looking at the page",
    );
    // No data for 30 s or more: the run waits for Claude, whatever the last step was.
    const quiet = (s: number) => new Date(at - s * 1000).toISOString();
    expect(stepTag(read, false, live({ dataAt: quiet(29), step: { type: "thinking" } }), at)).toBe("Thinking…");
    expect(stepTag(read, false, live({ dataAt: quiet(45), step: { type: "thinking" } }), at)).toBe(
      "Waiting for Claude · 0:45",
    );
    expect(stepTag(read, false, live({ dataAt: quiet(375) }), at)).toBe("Waiting for Claude · 6:15");
    expect(stepTag(read, false, live({ dataAt: quiet(10) }), at)).toBe("Reading CLAUDE.md");
  });

  it("shows the cost of a run when it is known, and none when it is not", () => {
    const asked: Entry = { ...ask("r1"), at: "2026-01-01T00:00:00.000Z" };
    const reply: Entry = { id: "r1", at: "2026-01-01T00:00:09.400Z", who: "agent", text: "Done.", takes: [] };
    expect(doneMeta({ ...reply, costUSD: 0.07 }, asked, [])).toBe("No take · 9.4 s · $0.07");
    expect(doneMeta(reply, asked, [])).toBe("No take · 9.4 s");
  });
});

describe("the tabs of an ask's takes", () => {
  const takes3 = (p: Partial<Entry> = {}): Entry => ({ ...ask("r1"), kind: "takes", count: 3, ...p });
  const write = (n: number) => ({ tool: "src_write" as const, path: "src/a.tsx", take: n });
  const noted = (t: TakeView): TakeView => ({ ...t, note: "The idea of this take." });
  const states = (f: FrameAsk) => f.tabs.map((t) => t.state);
  const first = (p: Partial<ThreadState>) => frameAsks(own(p))[0]!;

  it("has one tab per take that the ask asked for, before any take has a write", () => {
    const f = first({ entries: [takes3({ steps: [{ tool: "src_read", path: "src/a.tsx" }] })], running: ["r1"] });
    expect(f.tabs.map((t) => t.no)).toEqual([1, 2, 3]);
    // The agent reads: take 1 is the one it works on next.
    expect(states(f)).toEqual(["writing", "wait", "wait"]);
  });

  it("goes through the stages: writing, ready at the note, and the next take written", () => {
    const steps = [write(1)];
    let f = first({ entries: [takes3({ steps })], takes: [take("r1", 1, 1)], running: ["r1"] });
    expect(states(f)).toEqual(["writing", "wait", "wait"]);
    f = first({ entries: [takes3({ steps })], takes: [noted(take("r1", 1, 1))], running: ["r1"] });
    // Take 1 is ready: the spinner moves on to take 2 before its first write.
    expect(states(f)).toEqual(["ready", "writing", "wait"]);
    f = first({
      entries: [takes3({ steps: [write(1), write(2)] })],
      takes: [noted(take("r1", 1, 1)), take("r1", 2, 2)],
      running: ["r1"],
    });
    expect(states(f)).toEqual(["ready", "writing", "wait"]);
    expect(f.tabs[1]?.step).toBe("Writing take 2 · a.tsx");
  });

  it("strikes a skipped take, and keeps its place", () => {
    const f = first({
      entries: [takes3({ steps: [write(1), write(2)] })],
      takes: [noted(take("r1", 1, 1, "skipped")), take("r1", 2, 2)],
      running: ["r1"],
    });
    expect(states(f)).toEqual(["gone", "writing", "wait"]);
    expect(f.tabs[0]?.why).toBe("skipped");
  });

  it("counts every take with a write as ready after the run, and strikes a take with no write", () => {
    const entries = [takes3({ steps: [write(1), write(2)] }), { ...ask("r1"), who: "agent" as const, stopped: true }];
    const f = first({ entries, takes: [take("r1", 1, 1), take("r1", 2, 2)] });
    expect(states(f)).toEqual(["ready", "ready", "gone"]);
    expect(f.tabs[2]?.why).toBe("stopped");
    const done = first({ entries: [takes3({ steps: [write(1)] })], takes: [take("r1", 1, 1)] });
    expect(done.tabs[1]?.why).toBe("not made");
  });

  it("names the tabs from the reply so far", () => {
    const live = { run: "r1", text: "Take 1: A bar\nTake 3: A number\n", labels: ["A bar", "", "A number"] };
    const f = first({ entries: [takes3()], running: ["r1"], live: [live] });
    expect(f.tabs.map((t) => t.label)).toEqual(["A bar", undefined, "A number"]);
  });

  it("names each tab in its tooltip: the take's name, the step while it is written, or why it is off", () => {
    expect(tagTip(2, "writing", { step: "Writing take 2 · Card.tsx" })).toBe("Writing take 2 · Card.tsx");
    expect(tagTip(2, "writing", { step: "Reading Card.tsx", label: "A ring" })).toBe("Take 2 · Reading Card.tsx");
    expect(tagTip(2, "writing", { label: "A ring" })).toBe("Take 2 · A ring · being written");
    expect(tagTip(3, "wait", { label: "A number" })).toBe("Take 3 · A number · waits its turn");
    expect(tagTip(1, "ready", { label: "A bar", stopped: true })).toBe("Take 1 · A bar · stopped");
    expect(tagTip(2, "gone", { why: "skipped" })).toBe("Take 2 · skipped");
  });

  it("numbers the new takes of a later run after the ask's last take", () => {
    const t = thread({
      entries: [
        { ...ask("r1"), count: 2 },
        { ...ask("r2"), count: 2 },
      ],
      asks: [one("r1", ["r1", "r2"])],
      takes: [take("r1", 1, 1), take("r1", 2, 2)],
      running: ["r2"],
    });
    const f = frameAsks(t)[0]!;
    expect(f.tabs.map((x) => [x.no, x.state])).toEqual([
      [1, "ready"],
      [2, "ready"],
      [3, "writing"],
      [4, "wait"],
    ]);
  });

  it("keeps a take's versions in one tab: a refine leaves it ready and busy until its version is ready", () => {
    const v1 = take("r1", 1, 1);
    const t = (p: Partial<ThreadState>) =>
      thread({
        entries: [ask("r1"), ask("r2")],
        asks: [one("r1", ["r1", "r2"], { shown: "r1-1" })],
        takes: [v1],
        showing: ["r1-1"],
        running: ["r2"],
        ...p,
      });
    // Before the refine's first write: the shown take's tab is busy.
    let f = frameAsks(t({}))[0]!;
    expect(f.tabs.map((x) => [x.no, x.state, x.busy])).toEqual([[1, "ready", true]]);
    // The new version is written: it is not ready yet, so the tab stands for version 1.
    const v2 = version("r2", "r1-1", 1, 2);
    f = frameAsks(t({ takes: [v1, v2] }))[0]!;
    expect(f.tabs[0]?.take?.id).toBe("r1-1");
    expect(f.tabs[0]?.versions.map((x) => x.version)).toEqual([1, 2]);
    // The run ends: version 2 is ready, and the ask shows it.
    f = frameAsks(
      t({ takes: [v1, v2], running: [], showing: [v2.id], asks: [one("r1", ["r1", "r2"], { shown: v2.id })] }),
    )[0]!;
    expect(f.tabs.map((x) => [x.no, x.state, x.busy])).toEqual([[1, "ready", undefined]]);
    expect(f.tabs[0]?.take?.id).toBe(v2.id);
  });

  it("stands for the version the person showed last while the ask shows the original", () => {
    const v1 = take("r1", 1, 1);
    const v2 = version("r2", "r1-1", 1, 2);
    const t = thread({ entries: [ask("r1"), ask("r2")], asks: [one("r1", ["r1", "r2"])], takes: [v1, v2] });
    expect(frameAsks(t)[0]?.tabs[0]?.take?.id).toBe(v2.id);
    expect(frameAsks(t, new Map([["r1-1", "r1-1"]]))[0]?.tabs[0]?.take?.id).toBe("r1-1");
  });
});

describe("the take bar of an ask", () => {
  const noted = (t: TakeView): TakeView => ({
    ...t,
    note: "Why.",
    card: { title: "A bar", why: "Why.", points: ["a", "b"] },
  });
  const opts = { running: [] as string[], made: () => "", cover: () => null, busy: false, list: false };

  it("acts on the shown take once it is ready; with the original showing, stands for the chosen take", () => {
    const takes = [noted(take("r1", 1, 1)), noted(take("r1", 2, 2))];
    const shown = thread({
      entries: [ask("r1")],
      takes,
      asks: [one("r1", ["r1"], { shown: "r1-2" })],
      showing: ["r1-2"],
    });
    let v = takeBarView(frameAsks(shown)[0]!, opts);
    expect([v.act?.id, v.version?.id, v.original, v.tab?.no, v.begun]).toEqual(["r1-2", "r1-2", false, 2, true]);
    const orig = thread({ entries: [ask("r1")], takes, asks: [one("r1")] });
    v = takeBarView(frameAsks(orig)[0]!, { ...opts, picked: "r1-2" });
    expect([v.act, v.version?.id, v.original, v.tab?.no]).toEqual([undefined, "r1-2", true, 2]);
    expect(chosenTab(frameAsks(orig)[0]!)?.no).toBe(1);
  });

  it("acts on nothing while the shown take is being written, and has not begun", () => {
    const t = thread({
      entries: [ask("r1")],
      takes: [take("r1", 1, 1)],
      asks: [one("r1", ["r1"], { shown: "r1-1" })],
      showing: ["r1-1"],
      running: ["r1"],
    });
    const v = takeBarView(frameAsks(t)[0]!, { ...opts, running: ["r1"] });
    expect([v.act, v.begun]).toEqual([undefined, false]);
  });

  it("counts the time of the run that works, and names the place of the run that waits", () => {
    const working = thread({ entries: [ask("r1")], asks: [one("r1")], running: ["r1"] });
    const now = Date.parse(at) + 75_000;
    expect(takeBarView(frameAsks(working)[0]!, { ...opts, now }).time).toBe("1:15");
    const waiting = thread({ entries: [ask("r1")], asks: [one("r1")], queue: ["r1"] });
    expect(takeBarView(frameAsks(waiting)[0]!, opts).time).toBe("Queued · next");
  });
});

describe("the label's take", () => {
  it("names the take by number with two takes or more, and by version with two versions or more", () => {
    const v1 = take("r1", 1, 1);
    const v2 = version("r2", "r1-1", 1, 2);
    const two = take("r1", 2, 2);
    const tag = (takes: TakeView[], shown: string) =>
      shownTag(
        frameAsks(
          thread({
            entries: [{ ...ask("r1"), count: 2 }, ask("r2")],
            asks: [one("r1", ["r1", "r2"], { shown })],
            takes,
            showing: shown ? [shown] : [],
          }),
        )[0]!,
      );
    expect(tag([v1, two, v2], v2.id)).toEqual({ text: "1 · v2", spoken: "take 1, version 2" });
    expect(tag([v1, two, v2], "r1-2")).toEqual({ text: "2", spoken: "take 2" });
    expect(tag([v1, two], "")).toBeNull();
    const alone = thread({
      entries: [ask("r1"), ask("r2")],
      asks: [one("r1", ["r1", "r2"], { shown: v2.id })],
      takes: [v1, v2],
      showing: [v2.id],
    });
    expect(shownTag(frameAsks(alone)[0]!)?.text).toBe("v2");
    const single = thread({ entries: [ask("r1")], asks: [one("r1", ["r1"], { shown: "r1-1" })], takes: [v1] });
    expect(shownTag(frameAsks(single)[0]!)).toBeNull();
  });
});

describe("the take messages of a run", () => {
  const noted = (t: TakeView, title = "A bar"): TakeView => ({
    ...t,
    note: "Why.",
    card: { title, why: "Why.", points: ["a"] },
  });
  const takes2 = { ...ask("r1"), kind: "takes" as const, count: 2 };

  it("plans every take at once while the run works, and fills each in when it is ready", () => {
    const live = { run: "r1", text: "", labels: ["A bar", "A ring"] };
    let t = thread({ entries: [takes2], asks: [one("r1")], running: ["r1"], live: [live] });
    let msgs = runTakes("r1", frameAsks(t)[0], t.takes, t.running);
    expect(msgs.map((m) => [m.no, m.state, m.title])).toEqual([
      [1, "writing", "A bar"],
      [2, "wait", "A ring"],
    ]);
    t = thread({
      entries: [{ ...takes2, steps: [{ tool: "src_write", path: "src/a.tsx", take: 2 }] }],
      asks: [one("r1", ["r1"], { shown: "r1-1" })],
      takes: [noted(take("r1", 1, 1), "A clear bar"), take("r1", 2, 2)],
      showing: ["r1-1"],
      running: ["r1"],
      live: [live],
    });
    msgs = runTakes("r1", frameAsks(t)[0], t.takes, t.running);
    expect(msgs.map((m) => [m.no, m.state, m.title, m.shown])).toEqual([
      [1, "ready", "A clear bar", true],
      [2, "writing", "A ring", false],
    ]);
  });

  it("shows a refine's version in the refine's turn, and marks the older version", () => {
    const v1 = noted(take("r1", 1, 1));
    const v2 = noted(version("r2", "r1-1", 1, 2));
    const t = thread({
      entries: [ask("r1"), ask("r2")],
      asks: [one("r1", ["r1", "r2"], { shown: v2.id })],
      takes: [v1, v2],
      showing: [v2.id],
    });
    const f = frameAsks(t)[0];
    expect(runTakes("r1", f, t.takes, t.running).map((m) => [m.no, m.versioned, m.older, m.shown])).toEqual([
      [1, true, true, false],
    ]);
    expect(runTakes("r2", f, t.takes, t.running).map((m) => [m.no, m.versioned, m.older, m.shown])).toEqual([
      [1, true, false, true],
    ]);
    expect([refinedNo("r1", f, t.takes), refinedNo("r2", f, t.takes)]).toEqual([0, 1]);
    // Before the refine writes: its turn plans the next version of the take that it refines.
    const before = thread({
      entries: [ask("r1"), ask("r2")],
      asks: [one("r1", ["r1", "r2"], { shown: v1.id })],
      takes: [v1],
      showing: [v1.id],
      running: ["r2"],
    });
    const g = frameAsks(before)[0];
    expect(runTakes("r2", g, before.takes, before.running).map((m) => [m.no, m.state])).toEqual([[1, "writing"]]);
    expect(refinedNo("r2", g, before.takes)).toBe(1);
  });

  it("keeps a kept or skipped take in its turn, with its state", () => {
    const t = thread({ entries: [ask("r1")], takes: [take("r1", 1, 1, "kept"), take("r1", 2, 2, "skipped")] });
    expect(runTakes("r1", undefined, t.takes, []).map((m) => m.state)).toEqual(["kept", "skipped"]);
  });
});

describe("the steps' fold lines", () => {
  const read = (path: string): StepView => ({ tool: "src_read", path });
  const look: StepView = { tool: "page_look", path: "", look: "l1", shots: [] };
  const write = (path: string, n: number): StepView => ({ tool: "src_write", path, take: n });

  it("folds a finished run's activity into one line", () => {
    const steps = [look, read("CLAUDE.md"), read("a.tsx"), read("a.tsx"), write("a.tsx", 1), write("b.tsx", 2)];
    expect(activityLine(steps, 2)).toBe("Looked at the page, read 2 files, wrote 2 takes");
    expect(activityLine([read("a.tsx"), write("a.tsx", 1)], 0)).toBe("Read 1 file, edited 1 file");
  });
});

describe("what a frame outlines", () => {
  it("takes the union of the ask's groups, and the shown take's groups as strong", () => {
    const takes = [take("r1", 1, 1), take("r1", 2, 2)];
    const marks = {
      shown: "r1-2",
      groups: [
        { takes: ["r1-1", "r1-2"], stamps: ["a:1:1"], selectors: [] },
        { takes: ["r1-1"], stamps: ["b:1:1"], selectors: [".x"] },
        { takes: ["r1-2", "r2-1"], stamps: ["c:1:1"], selectors: [] },
        { takes: ["r2-1"], stamps: ["d:1:1"], selectors: [] },
      ],
    };
    const m = askMarks({ takes, shown: "r1-2" }, marks);
    expect(m.all).toEqual({ stamps: ["a:1:1", "b:1:1", "c:1:1"], selectors: [".x"] });
    expect(m.strong).toEqual({ stamps: ["a:1:1", "c:1:1"], selectors: [] });
    expect(askMarks({ takes, shown: "" }, marks).strong.stamps).toEqual([]);
  });
});

describe("the names of takes and asks", () => {
  const r1 = [take("r1", 1, 1), take("r1", 2, 2)];
  const r2 = [take("r2", 1, 1)];
  const titles = (run: string) => ({ r1: "Budget", r2: "Chart", r3: "Header" })[run] ?? "";

  it("reads the shown takes of a state from an older version", () => {
    expect(showingOf({ shown: "r1-1" } as ThreadState)).toEqual(["r1-1"]);
    expect(showingOf({ shown: "" } as ThreadState)).toEqual([]);
    expect(showingOf({ shown: "r2-1", showing: ["r1-1", "r2-1"] })).toEqual(["r1-1", "r2-1"]);
  });

  it("names a take by its ask's title in a list of more than one ask, and its version after the first", () => {
    expect(takeRef(r1[1]!, r1, titles)).toBe("Take 2");
    expect(takeRef(r1[1]!, [...r1, ...r2], titles)).toBe("Take 2 · Budget");
    expect(takeRef(version("r2", "r1-1", 1, 3), r1, () => "Budget")).toBe("Take 1 v3");
  });

  it("names the asks that cover a take's files", () => {
    const all = [...r1, ...r2, take("r3", 1, 1)];
    const t = { ...r1[1]!, covered: [{ path: "src/styles.css", by: "r2-1" }] };
    expect(coverNote(t, all, titles)?.text).toBe("Chart holds styles.css");
    const two = {
      ...t,
      covered: [
        { path: "src/styles.css", by: "r2-1" },
        { path: "src/App.tsx", by: "r3-1" },
      ],
    };
    const note = coverNote(two, all, titles)!;
    expect(note.text).toBe("Newer asks hold styles.css and App.tsx");
    expect(note.title).toBe(
      "styles.css shows Take 1 of Chart, which is newer. App.tsx shows Take 1 of Header, which is newer. Show the original for those asks to see Take 2's version.",
    );
    expect(coverNote(r1[0]!, all, titles)).toBeNull();
  });
});

describe("where a frame's label sits", () => {
  const v = { w: 1000, h: 800 };
  const size = { w: 80, h: 20 };

  it("is a tab on the outline: its left edge on the outline's left edge, its bottom on the outline's top edge", () => {
    // The outline is the element's box grown by FRAME_PAD: the label meets the outline, not the element.
    const el = { left: 104, top: 304, width: 192, height: 42 };
    const outline = {
      left: el.left - FRAME_PAD,
      top: el.top - FRAME_PAD,
      width: el.width + FRAME_PAD * 2,
      height: el.height + FRAME_PAD * 2,
    };
    expect(labelSpot(outline, size, v)).toEqual({ left: 100, top: 280, side: "above" });
    // Just enough room above: the tab's top is on the window's top edge.
    expect(labelSpot({ left: 100, top: 20, width: 200, height: 50 }, size, v)).toEqual({
      left: 100,
      top: 0,
      side: "above",
    });
  });

  it("goes just inside the outline's top-left corner when there is no room above, flush with the line", () => {
    expect(labelSpot({ left: 100, top: 10, width: 200, height: 50 }, size, v)).toEqual({
      left: 100 + FRAME_LINE,
      top: 10 + FRAME_LINE,
      side: "inside",
    });
    // An outline at the window's top: no room above.
    expect(labelSpot({ left: 0, top: 0, width: 1000, height: 800 }, size, v)).toEqual({
      left: FRAME_LINE,
      top: FRAME_LINE,
      side: "inside",
    });
  });

  it("stops at the window's top edge over a tall element whose top scrolled away, and leaves with its bottom", () => {
    const tall = { left: 100, top: -500, width: 400, height: 1200 };
    expect(labelSpot(tall, size, v)).toEqual({ left: 100 + FRAME_LINE, top: 0, side: "inside" });
    // The outline's bottom comes up: the label leaves with it, inside the line.
    const top = -1190;
    expect(labelSpot({ ...tall, top }, size, v)).toEqual({
      left: 100 + FRAME_LINE,
      top: top + 1200 - FRAME_LINE - 20,
      side: "inside",
    });
  });

  it("never leaves the window at the left or the right", () => {
    expect(labelSpot({ left: -40, top: 300, width: 200, height: 50 }, size, v).left).toBe(0);
    expect(labelSpot({ left: 960, top: 300, width: 200, height: 50 }, size, v).left).toBe(1000 - 80);
  });

  it("moves off a label placed before it: to its right, else onto the next row", () => {
    const placed = [{ left: 100, top: 277, width: 80, height: 20 }];
    expect(clearOf({ left: 120, top: 277, width: 80, height: 20 }, placed, v)).toMatchObject({ left: 184, top: 277 });
    expect(clearOf({ left: 120, top: 277, width: 80, height: 20 }, placed, { w: 260, h: 800 })).toMatchObject({
      left: 120,
      top: 301,
    });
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
    // A real run: three groups on the budget block of the first card.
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

describe("the frame settings", () => {
  it("read each choice, and the default for a missing or unknown value", () => {
    for (const v of FRAME_MOTIONS) expect(frameMotionFrom(v)).toBe(v);
    for (const v of FRAME_OUTLINES) expect(frameOutlineFrom(v)).toBe(v);
    for (const v of FRAME_LABELS) expect(frameLabelsFrom(v)).toBe(v);
    for (const bad of [undefined, null, "", "spin", 3, {}]) {
      expect(frameMotionFrom(bad)).toBe("icon");
      expect(frameOutlineFrom(bad)).toBe("corners");
      expect(frameLabelsFrom(bad)).toBe("hover");
    }
  });

  it("show a frame's label on hover or with its chat open, always, or never", () => {
    const all = [
      [false, false],
      [true, false],
      [false, true],
      [true, true],
    ] as const;
    expect(all.map(([hover, chat]) => labelShows("hover", hover, chat))).toEqual([false, true, true, true]);
    expect(all.map(([hover, chat]) => labelShows("always", hover, chat))).toEqual([true, true, true, true]);
    expect(all.map(([hover, chat]) => labelShows("off", hover, chat))).toEqual([false, false, false, false]);
  });

  it("hover a frame on its boxes, edges included", () => {
    const boxes = [
      { left: 10, top: 10, width: 100, height: 40 },
      { left: 10, top: -14, width: 80, height: 20 },
    ];
    expect(inBoxes(boxes, 50, 30)).toBe(true);
    expect(inBoxes(boxes, 10, 50)).toBe(true);
    expect(inBoxes(boxes, 20, 0)).toBe(true);
    expect(inBoxes(boxes, 111, 30)).toBe(false);
    expect(inBoxes([], 0, 0)).toBe(false);
  });
});
