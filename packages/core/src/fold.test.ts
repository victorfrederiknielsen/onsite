import { describe, expect, it } from "vitest";
import type { LogEvent, LogPayloads, LogType } from "./contracts.ts";
import { Fold, labels, parseStamp } from "./fold.ts";
import { ORIG, pageContext } from "./testkit.ts";

/** An event log in memory. */
class TLog {
  events: LogEvent[] = [];
  add<T extends LogType>(type: T, payload: LogPayloads[T]): this {
    this.events.push({ seq: this.events.length + 1, at: "2026-11-28T12:00:00.000Z", type, payload } as LogEvent);
    return this;
  }
  fold(): Fold {
    return new Fold(this.events);
  }
}

const ctx = pageContext();
const asked = (id: string, count = 1, base?: string): LogPayloads["asked"] => ({
  id,
  kind: count > 1 ? "takes" : "ask",
  message: `message ${id}`,
  count,
  context: ctx,
  ...(base ? { base } : {}),
});
const wrote = (run: string, n: number, content: string, path = "src/App.tsx", before: string | null = ORIG) => ({
  run,
  take: `${run}-${n}`,
  n,
  path,
  before,
  content,
  from: 1,
  to: 1,
});

describe("fold", () => {
  // Loupe's TestFoldTakeStates.
  it("folds take states: skip, keep, aside, undo, and the shown take only when open", () => {
    const l = new TLog().add("asked", asked("q1", 3));
    ["a", "b", "c"].forEach((s, i) => {
      l.add("wrote", wrote("q1", i + 1, s));
    });
    l.add("took", { id: "q1", reply: "Take 1: A\n**Take 2:** B\nTake 3 — C", takeIds: ["q1-1", "q1-2", "q1-3"] });
    l.add("shown", { take: "q1-2" });
    l.add("changing", { id: "s1", kind: "skip", takeId: "q1-1", files: [] });
    l.add("changed", { id: "s1" });
    l.add("changing", {
      id: "k1",
      kind: "keep",
      takeId: "q1-2",
      aside: ["q1-3"],
      files: [{ path: "src/App.tsx", before: ORIG, after: "b" }],
    });
    let f = l.fold();
    let s = f.state();
    expect(s.takes.map((t) => t.label)).toEqual(["A", "B", "C"]);
    // A keep that has not ended counts for nothing.
    expect(s.takes.map((t) => t.state)).toEqual(["skipped", "open", "open"]);
    expect(s.shown).toBe("q1-2");
    expect(f.unfinished().map((c) => c.id)).toEqual(["k1"]);

    l.add("changed", { id: "k1" });
    s = l.fold().state();
    expect(s.takes.map((t) => t.state)).toEqual(["skipped", "kept", "aside"]);
    expect(s.shown).toBe("");

    l.add("changing", { id: "u1", kind: "undo", undoes: "k1", takeId: "q1-2", files: [] });
    l.add("changed", { id: "u1" });
    f = l.fold();
    s = f.state();
    expect(s.takes.map((t) => t.state)).toEqual(["skipped", "open", "open"]);
    // The page shows the code that the undo put back, not the take again.
    expect(s.shown).toBe("");
    expect(f.change("k1")?.undone).toBe(true);
    expect(s.entries.find((e) => e.id === "k1")?.undone).toBe(true);
    expect(s.entries.find((e) => e.id === "u1")).toMatchObject({ kind: "undo", undoes: "k1", take: 2 });
    expect(f.newestUndoable()).toBe("s1");

    // A second run numbers its takes from 1 again, as its reply does.
    l.add("asked", asked("q2", 2));
    ["d", "e"].forEach((c, i) => {
      l.add("wrote", wrote("q2", i + 1, c));
    });
    l.add("took", { id: "q2", reply: "Take 1: D\nTake 2: E", takeIds: ["q2-1", "q2-2"] });
    s = l.fold().state();
    expect(s.entries[s.entries.length - 1]!.text).toBe("Take 1: D\nTake 2: E");
    expect(s.takes[3]).toMatchObject({ no: 1, label: "D", of: "q2" });
    expect(s.entries[s.entries.length - 1]!.takes).toEqual([1, 2]);
  });

  // Loupe's TestFoldNamesTheRunningRun.
  it("names the running run, and puts steps on the person's entry", () => {
    const l = new TLog().add("asked", asked("q1"));
    l.add("step", { run: "q1", tool: "src_list", path: "src" });
    let s = l.fold().state({ run: "q1", text: "so far" });
    expect(s.running).toBe("q1");
    expect(s.live).toEqual({ run: "q1", text: "so far" });
    expect(s.entries[0]!.steps).toEqual([{ tool: "src_list", path: "src" }]);
    l.add("took", { id: "q1", reply: "", takeIds: [], stopped: true });
    s = l.fold().state({ run: "q1", text: "so far" });
    expect(s.running).toBe("");
    expect(s.live).toBeUndefined();
    expect(s.entries[1]).toMatchObject({ who: "agent", text: "Stopped before any change.", stopped: true });
  });

  it("names the takes of the running run from the reply so far, and puts the ask's count on its entry (T-028)", () => {
    const l = new TLog().add("asked", asked("q1", 3));
    const s = l
      .fold()
      .state({ run: "q1", text: "First:\n**Take 1: A bar** — fills up.\nTake 3: A big number\nTake 9: no" });
    expect(s.live?.labels).toEqual(["A bar", "", "A big number"]);
    expect(s.entries[0]!.count).toBe(3);
    expect(l.fold().state({ run: "q1", text: "No names yet." }).live).toEqual({ run: "q1", text: "No names yet." });
    // An ask of one take carries no count.
    expect(new TLog().add("asked", asked("q2")).fold().state().entries[0]!.count).toBeUndefined();
  });

  // From Loupe's TestStopKeepsTheWrittenFilesInTheTake: the fold's part.
  it("marks a stopped run's take and its steps", () => {
    const l = new TLog().add("asked", asked("q1"));
    l.add("step", { run: "q1", tool: "src_read", path: "src/App.tsx" });
    l.add("wrote", wrote("q1", 1, 'export const App = () => <h1 className="big">Hi</h1>;\n'));
    l.add("took", { id: "q1", reply: "", takeIds: ["q1-1"], stopped: true });
    const f = l.fold();
    const s = f.state();
    expect(s.entries[0]!.steps).toEqual([
      { tool: "src_read", path: "src/App.tsx" },
      { tool: "src_write", path: "src/App.tsx", take: 1, from: 1, to: 1 },
    ]);
    expect(s.entries[1]).toMatchObject({
      text: "Stopped. The take keeps what was written.",
      stopped: true,
      takes: [1],
    });
    expect(s.entries[1]!.files).toEqual([{ path: "src/App.tsx", status: "changed", added: 1, removed: 1 }]);
    expect(s.takes[0]).toMatchObject({ state: "open", stopped: true });
    expect(s.seq).toBe(4);
    expect(f.take("q1-1")?.take.files).toHaveLength(1);
  });

  // From Loupe's TestRunStartsFromTheBaseTake: the fold's part.
  it("starts a take from its run's base take", () => {
    const one = "export const App = () => <h2>One</h2>;\n";
    const l = new TLog().add("asked", asked("q1"));
    l.add("wrote", wrote("q1", 1, one));
    l.add("wrote", wrote("q1", 1, "export const Note = 1;\n", "src/Note.tsx", null));
    l.add("took", { id: "q1", reply: "one", takeIds: ["q1-1"] });
    l.add("asked", asked("q2", 1, "q1-1"));
    l.add("wrote", wrote("q2", 1, "export const App = () => <h2>One, bigger</h2>;\n", "src/App.tsx", one));
    const t = l.fold().take("q2-1")!.take;
    expect(t.base).toBe("q1-1");
    expect(t.files.map((f) => [f.path, f.before, f.after])).toEqual([
      ["src/App.tsx", ORIG, "export const App = () => <h2>One, bigger</h2>;\n"],
      ["src/Note.tsx", null, "export const Note = 1;\n"],
    ]);
    // A file written back to its disk version drops out of the take.
    l.add("wrote", wrote("q2", 1, ORIG));
    expect(
      l
        .fold()
        .take("q2-1")!
        .take.files.map((f) => f.path),
    ).toEqual(["src/Note.tsx"]);
  });

  it("ends a failed run with an error entry and keeps its takes open", () => {
    const l = new TLog().add("asked", asked("q1"));
    l.add("wrote", wrote("q1", 1, "x"));
    l.add("failed", { id: "q1", reason: "model error" });
    const s = l.fold().state();
    expect(s.running).toBe("");
    expect(s.entries[1]).toMatchObject({ who: "error", text: "model error" });
    expect(s.takes[0]!.state).toBe("open");
  });

  it("folds comments and their resolution", () => {
    const l = new TLog().add("asked", asked("q1"));
    l.add("wrote", wrote("q1", 1, "x"));
    l.add("comment", {
      id: "m1",
      text: "Too loud",
      stamp: { src: "src/App.tsx:1:27", comp: "App" },
      take: "q1-1",
      context: ctx,
    });
    l.add("comment", { id: "m2", text: "Fine", stamp: { src: "src/components/Card.tsx:12:5" }, take: "" });
    l.add("resolved", { id: "m2", resolved: true });
    const s = l.fold().state();
    expect(s.comments).toEqual([
      {
        id: "m1",
        at: "2026-11-28T12:00:00.000Z",
        text: "Too loud",
        stamp: { src: "src/App.tsx:1:27", comp: "App" },
        file: "src/App.tsx",
        line: 1,
        take: "q1-1",
        takeNo: 1,
        resolved: false,
      },
      {
        id: "m2",
        at: "2026-11-28T12:00:00.000Z",
        text: "Fine",
        stamp: { src: "src/components/Card.tsx:12:5" },
        file: "src/components/Card.tsx",
        line: 12,
        take: "",
        resolved: true,
      },
    ]);
    l.add("resolved", { id: "m2", resolved: false });
    expect(l.fold().state().comments[1]!.resolved).toBe(false);
  });

  it("puts a change's note in its entry", () => {
    const l = new TLog().add("asked", asked("q1"));
    l.add("wrote", wrote("q1", 1, "x"));
    l.add("took", { id: "q1", reply: "", takeIds: ["q1-1"] });
    l.add("changing", {
      id: "k1",
      kind: "keep",
      takeId: "q1-1",
      files: [{ path: "src/App.tsx", before: ORIG, after: "x" }],
    });
    l.add("changed", { id: "k1", note: "left src/App.tsx" });
    const s = l.fold().state();
    expect(s.entries[2]).toMatchObject({ kind: "keep", take: 1, text: "left src/App.tsx" });
  });

  it("folds each take's newest note, also a note that came before the take's first write (T-024)", () => {
    const l = new TLog().add("asked", asked("q1", 3));
    l.add("wrote", wrote("q1", 1, "a"));
    l.add("noted", { run: "q1", take: "q1-1", n: 1, text: "First idea." });
    // Take 2 is noted before its write; take 3 is noted and never written.
    l.add("noted", { run: "q1", take: "q1-2", n: 2, text: "Second idea." });
    l.add("noted", { run: "q1", take: "q1-3", n: 3, text: "Third idea." });
    // While the run works, the note shows on its take.
    expect(
      l
        .fold()
        .state()
        .takes.map((t) => t.note),
    ).toEqual(["First idea."]);
    l.add("wrote", wrote("q1", 2, "b"));
    l.add("noted", { run: "q1", take: "q1-1", n: 1, text: "First idea, again." });
    l.add("took", { id: "q1", reply: "Take 1: A\nTake 2: B", takeIds: ["q1-1", "q1-2"] });
    const s = l.fold().state();
    expect(s.takes.map((t) => [t.id, t.label, t.note])).toEqual([
      ["q1-1", "A", "First idea, again."],
      ["q1-2", "B", "Second idea."],
    ]);
    expect(l.fold().take("q1-2")?.view.note).toBe("Second idea.");
  });

  it("folds a note card with options, and the person's moves of an option as no write of the agent (T-030)", () => {
    const card = { title: "Rise in", why: "The hero rises in, so the page feels alive.", points: ["A rise", "A fade"] };
    const speed = {
      id: "speed",
      label: "Speed",
      kind: "range" as const,
      min: 100,
      max: 600,
      step: 20,
      unit: "ms",
      default: 320,
      path: "src/App.tsx",
    };
    const l = new TLog().add("asked", asked("q1"));
    l.add("wrote", wrote("q1", 1, "a 320ms /* onsite:speed */"));
    l.add("noted", { run: "q1", take: "q1-1", n: 1, text: card.why, card, options: [speed] });
    const before = l.fold().state();
    expect(before.takes[0]).toMatchObject({ note: card.why, card, options: [{ ...speed, value: 320 }] });
    l.add("tuned", {
      take: "q1-1",
      option: "speed",
      value: 480,
      path: "src/App.tsx",
      content: "a 480ms /* onsite:speed */",
    });
    const f = l.fold();
    expect(f.state().takes[0]!.options).toEqual([{ ...speed, value: 480 }]);
    expect(f.take("q1-1")?.take.files[0]?.after).toBe("a 480ms /* onsite:speed */");
    // No step and no write range for the person's move.
    expect(f.state().entries[0]!.steps).toHaveLength(1);
    expect(f.take("q1-1")?.take.writes).toHaveLength(1);
    // A state read before stays as it was.
    expect(before.takes[0]!.options![0]!.value).toBe(320);
    // A later note replaces the card and the options; an old note has neither.
    l.add("noted", { run: "q1", take: "q1-1", n: 1, text: "A plain note from before T-030, long enough to read." });
    expect(l.fold().state().takes[0]).not.toHaveProperty("card");
    expect(l.fold().state().takes[0]).not.toHaveProperty("options");
  });

  it("folds a log with no note to takes with no note", () => {
    const l = new TLog().add("asked", asked("q1"));
    l.add("wrote", wrote("q1", 1, "x"));
    l.add("took", { id: "q1", reply: "Done.", takeIds: ["q1-1"] });
    const t = l.fold().state().takes[0]!;
    expect(t).not.toHaveProperty("note");
  });

  it("takes the first concept line of each take, short and without Markdown (T-005 reply)", () => {
    // The reply of the T-005 real run, with the concept lines at the top and again in the summary.
    const reply = [
      "Take 1: Show remaining budget as a secondary stat below the total",
      "Take 2: Put the remaining budget first",
      "",
      "I've made two takes of the budget display:",
      "",
      "**Take 1: Secondary remaining** — Keeps the total as the main number and shows the remaining budget below it.",
      '**Take 2: Direct remaining focus** — Shows remaining budget ($10,500) as the primary number with "left" label, displays the total below.',
    ].join("\n");
    expect([...labels(reply)]).toEqual([
      [1, "Show remaining budget as a secondary stat below the total"],
      [2, "Put the remaining budget first"],
    ]);
    // Only the summary: the label stops at " — " and drops the bold marks.
    expect(labels(reply.split("\n").slice(5).join("\n")).get(2)).toBe("Direct remaining focus");
    // A period ends the label; a period inside a number does not.
    expect(labels("Take 1: A $10.50 ring. It shows the rest.").get(1)).toBe("A $10.50 ring");
    expect(labels("Take 1: `ProgressRing` in the *card*").get(1)).toBe("ProgressRing in the card");
    // A long label stops at a word, at most 80 characters with the ellipsis.
    const long = labels(`Take 1: ${"word ".repeat(30)}`).get(1)!;
    expect(long.length).toBeLessThanOrEqual(80);
    expect(long).toMatch(/^word( word)*…$/);
  });

  it("reads labels and stamps", () => {
    expect([...labels("Take 1: a ring\n**Take 2.** **a bar**\nnot a take")]).toEqual([
      [1, "a ring"],
      [2, "a bar"],
    ]);
    // A list mark or a heading mark may open the line; a line without a concept does not count.
    expect([...labels("- **Take 1:** a ring\n### Take 2:\n1. Take 2 — a bar")]).toEqual([
      [1, "a ring"],
      [2, "a bar"],
    ]);
    expect(parseStamp("src/a:b.tsx:12:5")).toEqual({ file: "src/a:b.tsx", line: 12 });
    expect(parseStamp("nope")).toEqual({ file: "", line: 0 });
  });
});

describe("the shown takes (T-019)", () => {
  /** Two finished runs: q1 changes src/App.tsx and src/a.css, q2 changes src/B.tsx and src/a.css. */
  function twoRuns(): TLog {
    const l = new TLog().add("asked", asked("q1", 2));
    l.add("wrote", wrote("q1", 1, "a1"));
    l.add("wrote", wrote("q1", 1, ".a{}", "src/a.css", ""));
    l.add("wrote", wrote("q1", 2, "a2"));
    l.add("took", { id: "q1", reply: "", takeIds: ["q1-1", "q1-2"] });
    l.add("asked", asked("q2"));
    l.add("wrote", wrote("q2", 1, "b1", "src/B.tsx", null));
    l.add("wrote", wrote("q2", 1, ".b{}", "src/a.css", ""));
    l.add("took", { id: "q2", reply: "", takeIds: ["q2-1"] });
    return l;
  }

  it("folds a log from before T-019 to what it showed then: one take for the whole app", () => {
    // The old shape has no run: each switch shows one take, and the original for every other run.
    const l = twoRuns().add("shown", { take: "q1-1" }).add("shown", { take: "q2-1" });
    let s = l.fold().state();
    expect(s.shown).toBe("q2-1");
    expect(s.showing).toEqual(["q2-1"]);
    expect(s.takes.every((t) => t.covered === undefined)).toBe(true);

    l.add("shown", { take: "q1-2" });
    s = l.fold().state();
    expect(s.showing).toEqual(["q1-2"]);

    l.add("shown", { take: "" });
    s = l.fold().state();
    expect(s.shown).toBe("");
    expect(s.showing).toEqual([]);

    // An old keep set every other open take aside, and logged the original before its writes.
    l.add("shown", { take: "q2-1" });
    l.add("changing", {
      id: "k1",
      kind: "keep",
      takeId: "q2-1",
      aside: ["q1-1", "q1-2"],
      files: [{ path: "src/B.tsx", before: null, after: "b1" }],
    });
    l.add("shown", { take: "" });
    l.add("changed", { id: "k1" });
    s = l.fold().state();
    expect(s.takes.map((t) => t.state)).toEqual(["aside", "aside", "kept"]);
    expect(s.showing).toEqual([]);
    // Its undo leaves the page on the code on disk, as before.
    l.add("changing", { id: "u1", kind: "undo", undoes: "k1", takeId: "q2-1", files: [] });
    l.add("changed", { id: "u1" });
    s = l.fold().state();
    expect(s.takes.map((t) => t.state)).toEqual(["open", "open", "open"]);
    expect(s.showing).toEqual([]);
  });

  it("shows one take per run with the new shape, in run order, and names the covered files", () => {
    const l = twoRuns().add("shown", { take: "q2-1", run: "q2" }).add("shown", { take: "q1-1", run: "q1" });
    let s = l.fold().state();
    // In run order, whatever the order of the switches; the newest switch is `shown`.
    expect(s.showing).toEqual(["q1-1", "q2-1"]);
    expect(s.shown).toBe("q1-1");
    // Both change src/a.css: the newer run's take serves it.
    expect(s.takes.find((t) => t.id === "q1-1")?.covered).toEqual([{ path: "src/a.css", by: "q2-1" }]);
    expect(s.takes.find((t) => t.id === "q2-1")?.covered).toBeUndefined();

    // Another take of the same run takes its run's place.
    l.add("shown", { take: "q1-2", run: "q1" });
    s = l.fold().state();
    expect(s.showing).toEqual(["q1-2", "q2-1"]);
    expect(s.takes.some((t) => t.covered)).toBe(false);

    // The original for one run.
    l.add("shown", { take: "", run: "q2" });
    s = l.fold().state();
    expect(s.showing).toEqual(["q1-2"]);
    expect(s.shown).toBe("q1-2");
  });

  it("drops a run's take from the shown takes when it is skipped or kept, and leaves the other runs", () => {
    const l = twoRuns().add("shown", { take: "q1-1", run: "q1" }).add("shown", { take: "q2-1", run: "q2" });
    l.add("changing", { id: "s1", kind: "skip", takeId: "q2-1", files: [] });
    l.add("changed", { id: "s1" });
    let s = l.fold().state();
    expect(s.showing).toEqual(["q1-1"]);
    expect(s.shown).toBe("q1-1");
    // The undo of the skip opens the take again, and the page stays as it is.
    l.add("changing", { id: "u1", kind: "undo", undoes: "s1", takeId: "q2-1", files: [] });
    l.add("changed", { id: "u1" });
    expect(l.fold().state().showing).toEqual(["q1-1"]);

    l.add("shown", { take: "q2-1", run: "q2" });
    l.add("changing", {
      id: "k1",
      kind: "keep",
      takeId: "q1-1",
      aside: ["q1-2"],
      files: [{ path: "src/App.tsx", before: ORIG, after: "a1" }],
    });
    l.add("changed", { id: "k1" });
    s = l.fold().state();
    expect(s.takes.map((t) => t.state)).toEqual(["kept", "aside", "open"]);
    expect(s.showing).toEqual(["q2-1"]);
  });
});
