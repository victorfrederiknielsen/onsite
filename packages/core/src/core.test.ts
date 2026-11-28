import { appendFileSync, cpSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { createTools, FakeAgent, type Script } from "@onsite/agent";
import { afterEach, describe, expect, it, vi } from "vitest";
import { io } from "./atomic.ts";
import type { CoreEvent, OnsiteCore, ThreadState } from "./contracts.ts";
import { TMP_MARK } from "./contracts.ts";
import { type CreateCoreOptions, createCore } from "./core.ts";
import { STOPPED_REASON } from "./fold.ts";
import { Log } from "./log.ts";
import { makeApp, ORIG, pageContext, readApp, writeApp } from "./testkit.ts";

const cleanups: Array<() => unknown> = [];
afterEach(async () => {
  for (const f of cleanups.splice(0).reverse()) await f();
});

function app(): string {
  const a = makeApp();
  cleanups.push(a.done);
  writeApp(a.dir, ".gitignore", "node_modules/\n");
  return a.dir;
}

async function open(dir: string, agent: FakeAgent, more: Partial<CreateCoreOptions> = {}) {
  const core = await createCore({
    root: dir,
    agent,
    makeTools: createTools,
    now: () => new Date("2026-11-28T14:05:00Z"),
    // Never the developer's real ~/.claude/skills.
    home: path.join(dir, "no-home"),
    ...more,
  });
  cleanups.push(() => core.close());
  const events: CoreEvent[] = [];
  core.on((e) => events.push(e));
  return { core, events };
}

/** Waits until the state matches. */
function until(core: OnsiteCore, pred: (s: ThreadState) => boolean, ms = 5000): Promise<ThreadState> {
  return new Promise((resolve, reject) => {
    if (pred(core.state())) return resolve(core.state());
    const t = setTimeout(() => {
      off();
      reject(new Error(`timed out; state ${JSON.stringify(core.state())}`));
    }, ms);
    const off = core.on(() => {
      const s = core.state();
      if (pred(s)) {
        clearTimeout(t);
        off();
        resolve(s);
      }
    });
  });
}

/** Waits until no run works, and returns the state after the run's last events. */
async function idle(core: OnsiteCore): Promise<ThreadState> {
  await until(core, (s) => s.running === "");
  return core.state();
}

/** The events without state, as short strings, for order checks. */
function trail(events: CoreEvent[]): string[] {
  return events
    .filter((e) => e.type !== "state")
    .map((e) => {
      if (e.type === "shown") return `shown ${e.take || "original"} ${e.reason}`;
      if (e.type === "wrote") return `wrote ${e.take} ${e.path}`;
      return `text ${e.text}`;
    });
}

const big = 'export const App = () => <h1 className="big">Hi</h1>;\n';
const bigScript: Script = {
  steps: [
    { text: "I will make the title big." },
    { tool: "src_read", input: { path: "src/App.tsx" } },
    { tool: "src_edit", input: { path: "src/App.tsx", old: "<h1>Hi</h1>", new: '<h1 className="big">Hi</h1>' } },
    { tool: "src_write", input: { path: "src/components/Note.tsx", content: "export const Note = () => null;\n" } },
  ],
  reply: " Made the title big. ",
  usage: { costUSD: 0.5 },
};

describe("a run", () => {
  it("answers at once, writes into a take, logs every step, and shows take 1 after its first write", async () => {
    const dir = app();
    writeApp(dir, "AGENTS.md", "rules");
    const agent = new FakeAgent(bigScript);
    const { core, events } = await open(dir, agent);
    const { run } = await core.ask({ message: "Make the title big", context: pageContext() });
    expect(core.state().running).toBe(run);
    const s = await idle(core);

    expect(readApp(dir, "src/App.tsx")).toBe(ORIG);
    expect(readApp(dir, "src/components/Note.tsx")).toBe("<none>");
    expect(s.takes).toHaveLength(1);
    expect(s.takes[0]).toMatchObject({ id: `${run}-1`, no: 1, of: run, state: "open" });
    expect(s.shown).toBe(`${run}-1`);
    expect(s.live).toBeUndefined();
    expect(s.entries.map((e) => [e.who, e.text])).toEqual([
      ["person", "Make the title big"],
      ["agent", "Made the title big."],
    ]);
    expect(s.entries[0]!.steps!.map((x) => x.tool)).toEqual(["src_read", "src_write", "src_write"]);
    expect(s.entries[1]).toMatchObject({ costUSD: 0.5, takes: [1] });
    expect(core.take(`${run}-1`)!.files.map((f) => f.path)).toEqual(["src/App.tsx", "src/components/Note.tsx"]);
    expect(core.shownFiles().get("src/App.tsx")).toBe(big);

    // The agent got the rules, the source folders, and the context.
    const call = agent.calls[0]!;
    expect(call.ask).toMatchObject({
      run,
      message: "Make the title big",
      count: 1,
      rules: ["AGENTS.md"],
      src: ["src"],
    });
    expect(call.tools).toEqual(["src_list", "src_read", "src_write", "src_edit"]);
    expect(call.context.selection[0]!.src).toBe("src/App.tsx:1:27");

    // The order of events: text as it grows, each write, and the shown take after the first write.
    expect(trail(events)).toEqual([
      "text I will make the title big.",
      `wrote ${run}-1 src/App.tsx`,
      `shown ${run}-1 run`,
      `wrote ${run}-1 src/components/Note.tsx`,
    ]);
    // A state follows every logged event: asked, step, wrote, shown, wrote, took.
    expect(events.filter((e) => e.type === "state")).toHaveLength(6);
    // A state during the run holds the reply so far.
    const during = events.find((e) => e.type === "state" && e.state.live) as Extract<CoreEvent, { type: "state" }>;
    expect(during.state.live).toEqual({ run, text: "I will make the title big." });
  });

  it("refuses a second ask while a run works (busy), and refuses bad asks", async () => {
    const dir = app();
    const { core } = await open(dir, new FakeAgent({ steps: [{ wait: 5000 }] }));
    const { run } = await core.ask({ message: "one", context: pageContext() });
    await expect(core.ask({ message: "two", context: pageContext() })).rejects.toMatchObject({ code: "busy" });
    await expect(core.keep(`${run}-1`)).rejects.toMatchObject({ code: "busy" });
    await core.stop(run);
    await idle(core);
    await expect(core.ask({ message: "", context: pageContext() })).rejects.toMatchObject({ code: "bad_request" });
    await expect(core.ask({ message: "x", count: 4, context: pageContext() })).rejects.toMatchObject({
      code: "bad_request",
    });
    await expect(core.ask({ message: "x", context: {} as never })).rejects.toMatchObject({ code: "bad_request" });
    await expect(core.ask({ message: "x", base: "nope", context: pageContext() })).rejects.toMatchObject({
      code: "not_found",
    });
    await expect(core.stop(run)).rejects.toMatchObject({ code: "not_running" });
  });

  // Loupe's TestStopKeepsTheWrittenFilesInTheTake.
  it("keeps the written files in the take when the person stops the run", async () => {
    const dir = app();
    const { core, events } = await open(
      dir,
      new FakeAgent({
        steps: [
          { tool: "src_read", input: { path: "src/App.tsx" } },
          { tool: "src_edit", input: { path: "src/App.tsx", old: "<h1>Hi</h1>", new: '<h1 className="big">Hi</h1>' } },
          { wait: 10_000 },
          { tool: "src_write", input: { path: "src/late.ts", content: "late" } },
        ],
      }),
    );
    const { run } = await core.ask({ message: "bigger", context: pageContext() });
    await until(core, (s) => s.takes.length === 1);
    await core.stop(run);
    const s = await idle(core);
    expect(readApp(dir, "src/App.tsx")).toBe(ORIG);
    expect(s.entries[1]).toMatchObject({
      who: "agent",
      stopped: true,
      text: "Stopped. The take keeps what was written.",
    });
    expect(s.takes[0]).toMatchObject({ state: "open", stopped: true });
    expect(s.shown).toBe(`${run}-1`);
    expect(core.take(`${run}-1`)!.files.map((f) => f.path)).toEqual(["src/App.tsx"]);
    expect(events.filter((e) => e.type === "shown")).toHaveLength(1);
    // The person can still keep it.
    await core.keep(`${run}-1`);
    expect(readApp(dir, "src/App.tsx")).toBe(big);
  });

  it("ends a run that takes too long as a failure, and shows the original again", async () => {
    const dir = app();
    const { core } = await open(
      dir,
      new FakeAgent({
        steps: [{ tool: "src_write", input: { path: "src/App.tsx", content: "x\n" } }, { wait: 10_000 }],
      }),
      { runTimeoutMs: 50 },
    );
    const { run } = await core.ask({ message: "slow", context: pageContext() });
    const s = await idle(core);
    expect(s.entries[1]).toMatchObject({ who: "error", id: run });
    expect(s.entries[1]!.text).toContain("took longer than");
    expect(s.takes[0]!.state).toBe("open");
    expect(s.shown).toBe("");
  });

  it("ends the run itself when the agent ignores the stop", async () => {
    const dir = app();
    const deaf = {
      run: () => new Promise<never>(() => {}),
    };
    const core = await createCore({ root: dir, agent: deaf, makeTools: createTools, stopGraceMs: 20 });
    cleanups.push(() => core.close());
    const { run } = await core.ask({ message: "x", context: pageContext() });
    await core.stop(run);
    const s = await idle(core);
    expect(s.entries[1]).toMatchObject({ stopped: true, text: "Stopped before any change." });
  });

  it("paces text events, and sends the newest text", async () => {
    const dir = app();
    const steps: Script["steps"] = Array.from({ length: 20 }, () => ({ text: "a" }));
    const { core, events } = await open(dir, new FakeAgent({ steps: [...steps, { wait: 150 }] }));
    await core.ask({ message: "x", context: pageContext() });
    await idle(core);
    const texts = events.filter((e) => e.type === "text").map((e) => (e as { text: string }).text);
    expect(texts.length).toBeLessThan(5);
    expect(texts[texts.length - 1]).toBe("a".repeat(20));
  });
});

describe("the shown take", () => {
  it("is not taken over by a run when the person showed another take since the ask", async () => {
    const dir = app();
    let script: Script = { steps: [{ tool: "src_write", input: { path: "src/App.tsx", content: "one\n" } }] };
    const { core, events } = await open(dir, new FakeAgent(() => script));
    const first = await core.ask({ message: "one", context: pageContext() });
    await idle(core);
    expect(core.state().shown).toBe(`${first.run}-1`);
    script = {
      steps: [{ wait: 50 }, { tool: "src_write", input: { path: "src/App.tsx", content: "two\n" } }],
    };
    await core.show("");
    const second = await core.ask({ message: "two", context: pageContext() });
    await core.show(`${first.run}-1`);
    const s = await idle(core);
    expect(s.shown).toBe(`${first.run}-1`);
    expect(trail(events).filter((t) => t.startsWith("shown"))).toEqual([
      `shown ${first.run}-1 run`,
      "shown original show",
      `shown ${first.run}-1 show`,
    ]);
    expect(s.takes.map((t) => t.id)).toEqual([`${first.run}-1`, `${second.run}-1`]);
  });

  it("shows the run's first take at its end when take 1 got no write", async () => {
    const dir = app();
    const { core, events } = await open(
      dir,
      new FakeAgent({
        steps: [{ tool: "src_write", input: { path: "src/App.tsx", content: "two\n", take: 2 } }],
        reply: "Take 1: nothing\nTake 2: a two",
      }),
    );
    const { run } = await core.ask({ message: "", count: 2, context: pageContext() });
    const s = await idle(core);
    expect(s.shown).toBe(`${run}-2`);
    expect(s.takes).toHaveLength(1);
    expect(s.takes[0]!.label).toBeUndefined();
    expect(trail(events)).toEqual([`wrote ${run}-2 src/App.tsx`, `shown ${run}-2 run`]);
  });

  it("shows the original again when a run fails after its first write, and keeps its take open", async () => {
    const dir = app();
    const { core, events } = await open(
      dir,
      new FakeAgent({
        steps: [{ tool: "src_write", input: { path: "src/App.tsx", content: "x\n" } }, { fail: "model error" }],
      }),
    );
    const { run } = await core.ask({ message: "x", context: pageContext() });
    const s = await idle(core);
    expect(s.entries[1]).toMatchObject({ who: "error", text: "model error" });
    expect(s.shown).toBe("");
    expect(s.takes[0]!.state).toBe("open");
    expect(trail(events)).toEqual([`wrote ${run}-1 src/App.tsx`, `shown ${run}-1 run`, "shown original run"]);
  });

  it("refuses to show a take that is not open, and builds a new ask on the shown take", async () => {
    const dir = app();
    let script: Script = { steps: [{ tool: "src_write", input: { path: "src/App.tsx", content: "one\n" } }] };
    const agent = new FakeAgent(() => script);
    const { core } = await open(dir, agent);
    const first = await core.ask({ message: "one", context: pageContext() });
    await idle(core);
    script = { steps: [{ tool: "src_edit", input: { path: "src/App.tsx", old: "one", new: "one more" } }] };
    const second = await core.ask({ message: "more", context: pageContext() });
    await idle(core);
    expect(agent.calls[1]!.ask.baseNo).toBe(1);
    const t = core.take(`${second.run}-1`)!;
    expect(t.base).toBe(`${first.run}-1`);
    expect(t.files).toEqual([{ path: "src/App.tsx", before: ORIG, after: "one more\n" }]);
    await core.skip(`${first.run}-1`);
    await expect(core.show(`${first.run}-1`)).rejects.toMatchObject({ code: "not_open" });
    await expect(core.show("nope")).rejects.toMatchObject({ code: "not_found" });
  });
});

describe("keep, skip and undo", () => {
  async function twoTakes() {
    const dir = app();
    const { core, events } = await open(
      dir,
      new FakeAgent({
        steps: [
          { tool: "src_write", input: { path: "src/App.tsx", content: big, take: 1 } },
          { tool: "src_write", input: { path: "src/components/Note.tsx", content: "note\n", take: 1 } },
          { tool: "src_write", input: { path: "src/App.tsx", content: "two\n", take: 2 } },
        ],
        reply: "Take 1: big\nTake 2: two",
      }),
    );
    const { run } = await core.ask({ message: "", count: 2, context: pageContext() });
    await idle(core);
    return { dir, core, events, run };
  }

  it("keeps a take write-ahead, sets the other takes aside, and stops serving the take before any file lands", async () => {
    const { dir, core, events, run } = await twoTakes();
    events.length = 0;
    const seen: string[] = [];
    core.on((e) => {
      if (e.type === "shown")
        seen.push(`shown ${e.reason}, disk ${readApp(dir, "src/App.tsx") === ORIG ? "old" : "new"}`);
    });
    const res = await core.keep(`${run}-1`);
    expect(seen).toEqual(["shown keep, disk old"]);
    expect(res.files).toEqual([
      { path: "src/App.tsx", status: "changed", added: 1, removed: 1 },
      { path: "src/components/Note.tsx", status: "added", added: 1, removed: 0 },
    ]);
    expect(readApp(dir, "src/App.tsx")).toBe(big);
    expect(readApp(dir, "src/components/Note.tsx")).toBe("note\n");
    expect(readdirSync(path.join(dir, "src")).filter((n) => n.includes(TMP_MARK))).toEqual([]);
    const s = core.state();
    expect(s.takes.map((t) => t.state)).toEqual(["kept", "aside"]);
    expect(s.shown).toBe("");
    expect(core.shownFiles().size).toBe(0);
    // The log holds changing, shown and changed, in that order.
    const log = readFileSync(path.join(dir, ".onsite", "log.jsonl"), "utf8")
      .trim()
      .split("\n")
      .map((l) => JSON.parse(l));
    expect(log.slice(-3).map((e) => e.type)).toEqual(["changing", "shown", "changed"]);
    expect(log[log.length - 3].payload).toMatchObject({ kind: "keep", takeId: `${run}-1`, aside: [`${run}-2`] });
    // Undo puts the files back and opens the takes again; the page shows the code on disk.
    await core.undo(res.change);
    expect(readApp(dir, "src/App.tsx")).toBe(ORIG);
    expect(readApp(dir, "src/components/Note.tsx")).toBe("<none>");
    const u = core.state();
    expect(u.takes.map((t) => t.state)).toEqual(["open", "open"]);
    expect(u.shown).toBe("");
    expect(u.entries.find((e) => e.id === res.change)?.undone).toBe(true);
  });

  it("refuses a keep when a file on disk moved, and writes nothing", async () => {
    const { dir, core, run } = await twoTakes();
    writeApp(dir, "src/App.tsx", "edited by hand");
    await expect(core.keep(`${run}-1`)).rejects.toMatchObject({ code: "moved" });
    expect(readApp(dir, "src/App.tsx")).toBe("edited by hand");
    expect(readApp(dir, "src/components/Note.tsx")).toBe("<none>");
    expect(core.state().takes.map((t) => t.state)).toEqual(["open", "open"]);
  });

  it("skips without writing, and undoes only the newest keep or skip", async () => {
    const { dir, core, events, run } = await twoTakes();
    expect(core.state().shown).toBe(`${run}-1`);
    events.length = 0;
    const s1 = await core.skip(`${run}-1`);
    expect(trail(events)).toEqual(["shown original skip"]);
    expect(readApp(dir, "src/App.tsx")).toBe(ORIG);
    const s2 = await core.skip(`${run}-2`);
    await expect(core.undo(s1.change)).rejects.toMatchObject({ code: "not_newest" });
    await expect(core.skip(`${run}-2`)).rejects.toMatchObject({ code: "not_open" });
    await expect(core.keep("nope")).rejects.toMatchObject({ code: "not_found" });
    const u2 = await core.undo(s2.change);
    await expect(core.undo(u2.change)).rejects.toMatchObject({ code: "bad_request" });
    await expect(core.undo(s2.change)).rejects.toMatchObject({ code: "not_newest" });
    await core.undo(s1.change);
    expect(core.state().takes.map((t) => t.state)).toEqual(["open", "open"]);
    await expect(core.undo("nope")).rejects.toMatchObject({ code: "not_found" });
  });

  it("refuses an undo when a file is not as the keep left it", async () => {
    const { dir, core, run } = await twoTakes();
    const k = await core.keep(`${run}-2`);
    writeApp(dir, "src/App.tsx", "edited after the keep");
    await expect(core.undo(k.change)).rejects.toMatchObject({ code: "moved" });
    expect(readApp(dir, "src/App.tsx")).toBe("edited after the keep");
  });

  it("finishes a keep that failed halfway on a disk error on the next request", async () => {
    const { dir, core, run } = await twoTakes();
    const rename = io.rename;
    let n = 0;
    io.rename = async (a, b) => {
      n++;
      if (n === 2) throw new Error("disk full");
      return rename(a, b);
    };
    try {
      await expect(core.keep(`${run}-1`)).rejects.toMatchObject({ code: "internal" });
    } finally {
      io.rename = rename;
    }
    expect(readApp(dir, "src/App.tsx")).toBe(big);
    expect(readApp(dir, "src/components/Note.tsx")).toBe("<none>");
    expect(core.state().takes[0]!.state).toBe("open");
    // The next request finishes it.
    await core.changes();
    expect(readApp(dir, "src/components/Note.tsx")).toBe("note\n");
    const s = core.state();
    expect(s.takes.map((t) => t.state)).toEqual(["kept", "aside"]);
    expect(s.entries[s.entries.length - 1]).toMatchObject({ kind: "keep", text: "" });
  });
});

describe("recovery", () => {
  // Loupe's TestACrashKeepsTheWritesAndFailsTheRun.
  it("keeps the writes of a crash after N writes, and fails the run at the next start", async () => {
    const dir = app();
    const { core } = await open(
      dir,
      new FakeAgent({
        steps: [
          { tool: "src_edit", input: { path: "src/App.tsx", old: "Hi", new: "Hello" } },
          { tool: "src_write", input: { path: "src/Note.tsx", content: "note\n" } },
          { wait: 10_000 },
        ],
      }),
    );
    const { run } = await core.ask({ message: "hello", context: pageContext() });
    await until(core, (s) => (s.entries[0]?.steps?.length ?? 0) === 2);
    // The process dies here: a copy of the folder is the disk after the crash.
    const after = app();
    cpSync(dir, after, { recursive: true });
    const { core: fresh } = await open(after, new FakeAgent({ steps: [] }));
    const s = fresh.state();
    expect(s.running).toBe("");
    expect(s.entries[s.entries.length - 1]).toMatchObject({ who: "error", id: run, text: STOPPED_REASON });
    expect(s.takes[0]!.state).toBe("open");
    expect(fresh.take(`${run}-1`)!.files.map((f) => [f.path, f.after])).toEqual([
      ["src/App.tsx", ORIG.replace("Hi", "Hello")],
      ["src/Note.tsx", "note\n"],
    ]);
    expect(s.shown).toBe(`${run}-1`);
    await core.stop(run);
  });

  // Loupe's TestRecoverFinishesAStartedKeep, plus a file changed by hand.
  it("finishes a started keep at start, and leaves a file changed by hand", async () => {
    const dir = app();
    const bigger = "export const App = () => <h1>Big</h1>;\n";
    const opened = Log.open(path.join(dir, ".onsite", "log.jsonl"));
    const l = opened.log;
    l.append("asked", { id: "q1", kind: "ask", message: "big", count: 1, context: pageContext() });
    l.append("wrote", {
      run: "q1",
      take: "q1-1",
      n: 1,
      path: "src/App.tsx",
      before: ORIG,
      content: bigger,
      from: 1,
      to: 1,
    });
    l.append("wrote", {
      run: "q1",
      take: "q1-1",
      n: 1,
      path: "src/Note.tsx",
      before: null,
      content: "note\n",
      from: 1,
      to: 1,
    });
    l.append("wrote", {
      run: "q1",
      take: "q1-1",
      n: 1,
      path: "src/Hand.tsx",
      before: null,
      content: "hand\n",
      from: 1,
      to: 1,
    });
    l.append("took", { id: "q1", reply: "", takeIds: ["q1-1"] });
    l.append("shown", { take: "q1-1" });
    l.append("changing", {
      id: "k1",
      kind: "keep",
      takeId: "q1-1",
      files: [
        { path: "src/App.tsx", before: ORIG, after: bigger },
        { path: "src/Note.tsx", before: null, after: "note\n" },
        { path: "src/Hand.tsx", before: null, after: "hand\n" },
      ],
    });
    l.close();
    writeApp(dir, "src/App.tsx", bigger); // The first write landed before the crash.
    writeApp(dir, "src/Hand.tsx", "by hand\n"); // Someone made this file meanwhile.
    const { core } = await open(dir, new FakeAgent({ steps: [] }));
    expect(readApp(dir, "src/App.tsx")).toBe(bigger);
    expect(readApp(dir, "src/Note.tsx")).toBe("note\n");
    expect(readApp(dir, "src/Hand.tsx")).toBe("by hand\n");
    const s = core.state();
    expect(s.takes[0]!.state).toBe("kept");
    expect(s.shown).toBe("");
    expect(s.entries[s.entries.length - 1]!.text).toContain("except src/Hand.tsx: changed by hand meanwhile");
  });

  it("opens a log with a torn last line", async () => {
    const dir = app();
    {
      const { core } = await open(dir, new FakeAgent({ steps: [] }));
      await core.comment({ text: "one", stamp: { src: "src/App.tsx:1:27" } });
      await core.close();
    }
    appendFileSync(path.join(dir, ".onsite", "log.jsonl"), '{"seq":2,"at":"x","type":"comm');
    const { core } = await open(dir, new FakeAgent({ steps: [] }));
    expect(core.state().comments.map((c) => c.text)).toEqual(["one"]);
    await core.comment({ text: "two", stamp: { src: "src/App.tsx:1:27" } });
    await core.close();
    const { core: again } = await open(dir, new FakeAgent({ steps: [] }));
    expect(again.state().comments.map((c) => c.text)).toEqual(["one", "two"]);
  });
});

describe("comments", () => {
  it("logs a comment with the shown take, resolves it, and both survive a restart", async () => {
    const dir = app();
    const { core } = await open(
      dir,
      new FakeAgent({ steps: [{ tool: "src_write", input: { path: "src/App.tsx", content: "x\n" } }] }),
    );
    const { run } = await core.ask({ message: "x", context: pageContext() });
    await idle(core);
    const { id } = await core.comment({ text: "Too loud", stamp: { src: "src/App.tsx:1:27", comp: "App" } });
    await core.resolve({ id, resolved: true });
    await expect(core.resolve({ id: "nope", resolved: true })).rejects.toMatchObject({ code: "not_found" });
    await expect(core.comment({ text: "", stamp: { src: "x" } })).rejects.toMatchObject({ code: "bad_request" });
    await core.close();
    const { core: again } = await open(dir, new FakeAgent({ steps: [] }));
    expect(again.state().comments).toEqual([
      expect.objectContaining({
        id,
        text: "Too loud",
        take: `${run}-1`,
        takeNo: 1,
        resolved: true,
        file: "src/App.tsx",
      }),
    ]);
  });

  it("sends the chosen comments with an ask", async () => {
    const dir = app();
    const agent = new FakeAgent({ steps: [{ tool: "src_write", input: { path: "src/App.tsx", content: "x\n" } }] });
    const { core } = await open(dir, agent);
    const { id } = await core.comment({ text: "Make it calmer", stamp: { src: "src/App.tsx:1:27" } });
    await core.ask({ message: "Do the comment", comments: [id], context: pageContext() });
    const s = await idle(core);
    expect(agent.calls[0]!.ask.comments.map((c) => c.text)).toEqual(["Make it calmer"]);
    expect(s.entries[0]!.comments).toEqual([id]);
    await expect(core.ask({ message: "x", comments: ["nope"], context: pageContext() })).rejects.toMatchObject({
      code: "not_found",
    });
  });
});

describe("first run and prefs", () => {
  it("adds .onsite/ to the root's .gitignore once", async () => {
    const dir = app();
    await open(dir, new FakeAgent({ steps: [] }));
    expect(readApp(dir, ".gitignore")).toBe("node_modules/\n.onsite/\n");
  });

  it("leaves a .gitignore that has the line, and tells the person when there is none", async () => {
    const dir = app();
    writeFileSync(path.join(dir, ".gitignore"), "/.onsite\n");
    await open(dir, new FakeAgent({ steps: [] }));
    expect(readApp(dir, ".gitignore")).toBe("/.onsite\n");

    const bare = makeApp();
    cleanups.push(bare.done);
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    try {
      await open(bare.dir, new FakeAgent({ steps: [] }));
      expect(info).toHaveBeenCalledTimes(1);
      expect(String(info.mock.calls[0]![0])).toContain(".onsite/");
    } finally {
      info.mockRestore();
    }
  });

  it("keeps prefs in .onsite/prefs.json", async () => {
    const dir = app();
    const { core } = await open(dir, new FakeAgent({ steps: [] }));
    expect(await core.prefs()).toEqual({ scheme: "auto" });
    expect(await core.setPrefs({ scheme: "dark" })).toEqual({ scheme: "dark" });
    expect(await core.prefs()).toEqual({ scheme: "dark" });
    expect(JSON.parse(readApp(dir, ".onsite/prefs.json"))).toEqual({ scheme: "dark" });
    await expect(core.setPrefs({ scheme: "blue" as never })).rejects.toMatchObject({ code: "bad_request" });
  });
});

describe("settings: skills, model, info and presets", () => {
  const skillMd = (name: string, description: string) =>
    `---\nname: ${name}\ndescription: ${description}\n---\n\nUse the tokens in tokens.md.\n`;

  /** An app with two project skills, and a home folder with one user skill. */
  function withSkills() {
    const dir = app();
    const home = path.join(dir, "home");
    writeApp(dir, ".claude/skills/design/SKILL.md", skillMd("design-system", "The house tokens."));
    writeApp(dir, ".claude/skills/design/tokens.md", "--space-2: 8px;\n");
    writeApp(dir, ".claude/skills/copy/SKILL.md", skillMd("ui-copy", "How we write."));
    writeApp(dir, "home/.claude/skills/bold/SKILL.md", skillMd("bold-design", "Loud design."));
    return { dir, home };
  }

  it("lists the skills with their defaults, and follows the toggles in the prefs", async () => {
    const { dir, home } = withSkills();
    const { core } = await open(dir, new FakeAgent({ steps: [] }), { home });
    const state = async () => (await core.skills()).map((s) => `${s.id} ${s.enabled ? "on" : "off"}`);
    expect(await state()).toEqual(["project:ui-copy on", "project:design-system on", "user:bold-design off"]);
    await core.setPrefs({ skills: { "user:bold-design": true, "project:ui-copy": false } } as never);
    expect(await state()).toEqual(["project:ui-copy off", "project:design-system on", "user:bold-design on"]);
    // A toggle of a skill that does not exist is dropped on save, and scheme stays.
    await core.setPrefs({ scheme: "dark" });
    const out = await core.setPrefs({ skills: { "project:gone": true } } as never);
    expect(out).toEqual({ scheme: "dark", skills: { "user:bold-design": true, "project:ui-copy": false } });
  });

  it("gives a run the turned-on skills, skill_read and the model from the prefs", async () => {
    const { dir, home } = withSkills();
    const agent = new FakeAgent({
      steps: [
        { tool: "skill_read", input: { skill: "project:design-system" } },
        { tool: "skill_read", input: { skill: "project:design-system", file: "tokens.md" } },
        { tool: "skill_read", input: { skill: "user:bold-design" } },
        { tool: "skill_read", input: { skill: "project:design-system", file: "../copy/SKILL.md" } },
      ],
    });
    const { core } = await open(dir, agent, { home });
    await core.setPrefs({ scheme: "auto", model: "claude-opus-5-5", skills: { "project:ui-copy": false } });
    await core.ask({ message: "Tighter", context: pageContext() });
    await idle(core);
    const call = agent.calls[0]!;
    expect(call.ask.skills.map((s) => s.id)).toEqual(["project:design-system"]);
    expect(call.ask.model).toBe("claude-opus-5-5");
    expect(call.tools).toEqual(["src_list", "src_read", "src_write", "src_edit", "skill_read"]);
    const [skill, file, off, up] = call.results.map((r) => r.result);
    expect(skill?.text).toContain("Use the tokens in tokens.md.");
    expect(skill?.text).toContain("Other files in this skill: tokens.md");
    expect(file).toEqual({ text: "--space-2: 8px;\n" });
    expect(off).toMatchObject({ isError: true });
    expect(up).toMatchObject({ isError: true });
  });

  it("gives no skill_read and no model when no skill is on and no model is set", async () => {
    const dir = app();
    const agent = new FakeAgent({ steps: [] });
    const { core } = await open(dir, agent, { home: path.join(dir, "home") });
    await core.ask({ message: "x", context: pageContext() });
    await idle(core);
    expect(agent.calls[0]!.ask.skills).toEqual([]);
    expect(agent.calls[0]!.ask.model).toBeUndefined();
    expect(agent.calls[0]!.tools).not.toContain("skill_read");
  });

  it("answers info with the version, the source folders and the effective model", async () => {
    const dir = app();
    const { core } = await open(dir, new FakeAgent({ steps: [] }), { version: "1.2.3", model: "claude-sonnet-5-5" });
    expect(await core.info()).toEqual({
      version: "1.2.3",
      src: ["src"],
      model: "claude-sonnet-5-5",
      pluginModel: "claude-sonnet-5-5",
    });
    await core.setPrefs({ scheme: "auto", model: "claude-opus-5-5" });
    expect((await core.info()).model).toBe("claude-opus-5-5");

    const bare = app();
    const { core: c2 } = await open(bare, new FakeAgent({ steps: [] }));
    expect(await c2.info()).toEqual({ version: "0.0.0", src: ["src"], model: "", pluginModel: "" });
  });

  it("saves, lists and deletes presets in .onsite/presets.json", async () => {
    const dir = app();
    const { core } = await open(dir, new FakeAgent({ steps: [] }));
    const p = await core.savePreset({ name: "Match the table", message: "Like the invoices table.", count: 2 });
    const list = await core.presets();
    expect(list.filter((x) => x.source === "builtin")).toHaveLength(6);
    expect(list.at(-1)).toEqual(p);
    expect(JSON.parse(readApp(dir, ".onsite/presets.json")).presets[0].name).toBe("Match the table");
    await expect(core.deletePreset("builtin:simplify")).rejects.toMatchObject({ code: "bad_request" });
    await core.deletePreset(p.id);
    expect((await core.presets()).some((x) => x.source === "project")).toBe(false);
  });
});
