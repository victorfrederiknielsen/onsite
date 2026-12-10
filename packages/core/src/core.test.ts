import { appendFileSync, cpSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { createTools, FakeAgent, type Script } from "@onsite/agent";
import { afterEach, describe, expect, it, vi } from "vitest";
import { io } from "./atomic.ts";
import type { CoreEvent, OnsiteCore, ThreadState } from "./contracts.ts";
import { MAX_QUEUE, TIME_PER_TAKE_MS, TMP_MARK } from "./contracts.ts";
import { CANCELED_REASON, CLOSED_REASON, type CreateCoreOptions, createCore, duration } from "./core.ts";
import { STOPPED_REASON, takeReady } from "./fold.ts";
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

/** Lets one run work at a time, so the asks after it wait in the queue. Returns dir. */
function oneAtOnce(dir: string): string {
  writeApp(dir, ".onsite/prefs.json", JSON.stringify({ scheme: "auto", runsAtOnce: 1 }));
  return dir;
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

/** Waits until the check is true, polling. */
async function waitFor(check: () => boolean, ms = 5000): Promise<void> {
  for (let t = 0; t < ms && !check(); t += 5) await new Promise((r) => setTimeout(r, 5));
  if (!check()) throw new Error("timed out");
}

/** Waits until no run works, and returns the state after the run's last events. */
async function idle(core: OnsiteCore): Promise<ThreadState> {
  await until(core, (s) => s.running.length === 0);
  return core.state();
}

/** The events without state and without a change's writes, as short strings, for order checks. */
function trail(events: CoreEvent[]): string[] {
  return events.flatMap((e) => {
    if (e.type === "shown") return [`shown ${e.take || "original"} ${e.reason}`];
    if (e.type === "wrote") return [`wrote ${e.take} ${e.path}`];
    if (e.type === "text") return [`text ${e.text}`];
    return [];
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
    expect(core.state().running).toEqual([run]);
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
    expect(call.tools).toEqual(["src_list", "src_read", "src_write", "src_edit", "take_note"]);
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
    const during = events.find((e) => e.type === "state" && e.state.live?.[0]?.text) as Extract<
      CoreEvent,
      { type: "state" }
    >;
    expect(during.state.live).toEqual([{ run, text: "I will make the title big.", dataAt: expect.any(String) }]);
  });

  it("with Show changes at the run's end, shows take 1 once, after its last write", async () => {
    const dir = app();
    const { core, events } = await open(dir, new FakeAgent(bigScript));
    await core.setPrefs({ scheme: "auto", showChanges: "end" });
    const { run } = await core.ask({ message: "Make the title big", context: pageContext() });
    const s = await idle(core);

    expect(s.shown).toBe(`${run}-1`);
    // No write lands in the page on its own: one switch shows them all.
    expect(trail(events).filter((t) => !t.startsWith("text"))).toEqual([
      `wrote ${run}-1 src/App.tsx`,
      `wrote ${run}-1 src/components/Note.tsx`,
      `shown ${run}-1 run`,
    ]);
  });

  it("shows what the agent writes now until the call lands, and clears it at the end", async () => {
    const dir = app();
    const agent = new FakeAgent({
      steps: [
        { event: { type: "thinking" } },
        { gate: "thinking" },
        { event: { type: "writing", tool: "src_write", chars: 40 } },
        { event: { type: "writing", tool: "src_write", path: "src/components/Note.tsx", chars: 12_000 } },
        { gate: "writing" },
        { tool: "src_write", input: { path: "src/components/Note.tsx", content: "export const Note = () => null;\n" } },
        { gate: "landed" },
        { event: { type: "writing", tool: "src_edit", path: "src/App.tsx", chars: 300 } },
        { gate: "stop" },
      ],
      usage: { inputTokens: 900, outputTokens: 120, turns: 2 },
      last: "Last data from Claude: the input of a src_edit call, 1.0 s before the end.",
    });
    const { core, events } = await open(dir, agent);
    const { run } = await core.ask({ message: "Add a note", context: pageContext() });
    const live = () => core.state().live?.find((l) => l.run === run);
    await waitFor(() => agent.waitsAt("thinking"));
    expect(live()?.step).toEqual({ type: "thinking" });
    agent.open("thinking");
    await waitFor(() => agent.waitsAt("writing"));
    // A run of one take writes take 1. The text events carry the step too.
    expect(live()?.step).toEqual({
      type: "writing",
      tool: "src_write",
      path: "src/components/Note.tsx",
      take: 1,
      chars: 12_000,
    });
    expect(Date.parse(live()?.dataAt ?? "")).toBeGreaterThan(0);
    await waitFor(() => events.some((e) => e.type === "text" && e.step?.type === "writing" && e.step.chars === 12_000));
    agent.open("writing");
    await waitFor(() => agent.waitsAt("landed"));
    // The call landed: the log shows the write, and the live step is gone.
    expect(live()?.step).toBeUndefined();
    expect(core.state().entries[0]!.steps!.at(-1)).toMatchObject({
      tool: "src_write",
      path: "src/components/Note.tsx",
    });
    agent.open("landed");
    await waitFor(() => agent.waitsAt("stop"));
    expect(live()?.step).toMatchObject({ tool: "src_edit", path: "src/App.tsx" });
    // The person stops the run: the step ends with it, the reply says what came last, and the cost is unknown.
    await core.stop(run);
    const s = await idle(core);
    expect(s.live).toBeUndefined();
    const reply = s.entries.find((e) => e.id === run && e.who === "agent")!;
    expect(reply.stopped).toBe(true);
    expect(reply.text).toContain("Last data from Claude: the input of a src_edit call");
    expect(reply.costUSD).toBeUndefined();
  });

  it("reads the cost of a stopped run in an older log as unknown, and keeps a real one", async () => {
    const dir = app();
    const at = "2026-01-01T00:00:00.000Z";
    const ctx = pageContext();
    const lines = [
      { seq: 1, at, type: "asked", payload: { id: "r1", kind: "ask", message: "a", count: 1, context: ctx } },
      {
        seq: 2,
        at,
        type: "took",
        payload: { id: "r1", reply: "", takeIds: [], stopped: true, usage: { costUSD: 0, turns: 1 } },
      },
      { seq: 3, at, type: "asked", payload: { id: "r2", kind: "ask", message: "b", count: 1, context: ctx } },
      { seq: 4, at, type: "took", payload: { id: "r2", reply: "Done.", takeIds: [], usage: { costUSD: 0.04 } } },
    ];
    writeApp(dir, ".onsite/log.jsonl", `${lines.map((l) => JSON.stringify(l)).join("\n")}\n`);
    const { core } = await open(dir, new FakeAgent({ steps: [] }));
    const replies = core.state().entries.filter((e) => e.who === "agent");
    expect(replies.map((e) => e.costUSD)).toEqual([undefined, 0.04]);
  });

  it("refuses bad asks", async () => {
    const dir = app();
    const { core } = await open(dir, new FakeAgent({ steps: [{ wait: 5000 }] }));
    const { run } = await core.ask({ message: "one", context: pageContext() });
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
    expect(s.entries[1]!.text).toContain("took longer than 1 second.");
    expect(s.takes[0]!.state).toBe("open");
    expect(s.shown).toBe("");
  });

  it("gives a run TIME_PER_TAKE_MS for each take, and says the limit in words", () => {
    expect(TIME_PER_TAKE_MS).toBe(30 * 60 * 1000);
    expect(duration(3 * TIME_PER_TAKE_MS)).toBe("90 minutes");
    expect(duration(60_000)).toBe("1 minute");
    expect(duration(2_000)).toBe("2 seconds");
    expect(duration(50)).toBe("1 second");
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

describe("the queue", () => {
  const edit = (path: string, old: string, neu: string) => ({
    tool: "src_edit" as const,
    input: { path, old, new: neu },
  });
  const note = (body: string) => ({
    tool: "src_write" as const,
    input: { path: "src/components/Note.tsx", content: `export const Note = () => ${body};\n` },
  });

  it("queues asks while a run works and starts each when the one before ends, first in, first out", async () => {
    const dir = oneAtOnce(app());
    const agent = new FakeAgent((ask) =>
      ask.message === "one"
        ? { steps: [edit("src/App.tsx", "<h1>Hi</h1>", "<h1>One</h1>"), { wait: 200 }], reply: "One." }
        : { steps: [note(ask.message === "two" ? "2" : "3")], reply: ask.message },
    );
    const { core } = await open(dir, agent);
    const one = await core.ask({ message: "one", context: pageContext() });
    await until(core, (s) => s.shown === `${one.run}-1`);
    // The shown take is the working run's: the asks that wait take no base from it.
    const two = await core.ask({ message: "two", context: pageContext() });
    const three = await core.ask({ message: "three", context: pageContext() });
    expect(one.queued).toBeUndefined();
    expect(two.queued).toBe(1);
    expect(three.queued).toBe(2);
    let s = core.state();
    expect(s.running).toEqual([one.run]);
    expect(s.queue).toEqual([two.run, three.run]);

    await until(core, (x) => x.running.includes(two.run));
    expect(core.state().queue).toEqual([three.run]);
    s = await until(core, (x) => x.running.length === 0 && x.queue === undefined && x.entries.length === 6);
    expect(agent.calls.map((c) => c.ask.message)).toEqual(["one", "two", "three"]);
    expect(agent.calls[1]!.ask.baseNo).toBeUndefined();
    // Each ask numbers its takes from 1.
    expect(s.takes.map((t) => [t.of, t.no])).toEqual([
      [one.run, 1],
      [two.run, 1],
      [three.run, 1],
    ]);
    expect(core.take(`${two.run}-1`)!.files[0]!.before).toBe(null);
  });

  it("refuses an ask when the queue is full", async () => {
    const dir = oneAtOnce(app());
    const { core } = await open(dir, new FakeAgent({ steps: [{ wait: 5000 }] }));
    const { run } = await core.ask({ message: "one", context: pageContext() });
    for (const m of ["a", "b", "c"]) await core.ask({ message: m, context: pageContext() });
    expect(core.state().queue).toHaveLength(MAX_QUEUE);
    await expect(core.ask({ message: "d", context: pageContext() })).rejects.toMatchObject({ code: "busy" });
    for (const r of [...core.state().queue!]) await core.cancel(r);
    await core.stop(run);
    await idle(core);
  });

  it("cancels an ask that waits: it never starts, and the thread says why", async () => {
    const dir = oneAtOnce(app());
    const agent = new FakeAgent({ steps: [{ wait: 5000 }] });
    const { core } = await open(dir, agent);
    const one = await core.ask({ message: "one", context: pageContext() });
    const two = await core.ask({ message: "two", context: pageContext() });
    await core.cancel(two.run);
    const s = core.state();
    expect(s.queue).toBeUndefined();
    expect(s.running).toEqual([one.run]);
    expect(s.entries.at(-1)).toMatchObject({ id: two.run, who: "error", text: CANCELED_REASON });
    await expect(core.cancel(two.run)).rejects.toMatchObject({ code: "not_queued" });
    await expect(core.cancel(one.run)).rejects.toMatchObject({ code: "not_queued" });
    await core.stop(one.run);
    await idle(core);
    await new Promise((r) => setTimeout(r, 20));
    expect(agent.calls).toHaveLength(1);
  });

  it("keeps and skips other runs' takes while a run works, and waits only for the files it uses", async () => {
    const dir = app();
    const agent = new FakeAgent((ask) => {
      if (ask.message === "title") return { steps: [edit("src/App.tsx", "<h1>Hi</h1>", "<h1>Title</h1>")], reply: "" };
      if (ask.message === "note") return { steps: [note("null")], reply: "" };
      return { steps: [{ tool: "src_read", input: { path: "src/App.tsx" } }, { wait: 5000 }], reply: "" };
    });
    const { core } = await open(dir, agent);
    const title = await core.ask({ message: "title", context: pageContext() });
    await idle(core);
    // From the original, so the note's take holds only Note.tsx.
    await core.show("");
    const noteRun = await core.ask({ message: "note", context: pageContext() });
    await idle(core);
    // From the original: a run that builds on the note's take would hold that take open.
    await core.show("");
    const busy = await core.ask({ message: "busy", context: pageContext() });
    await until(core, (s) => (s.entries.find((e) => e.id === busy.run)?.steps?.length ?? 0) > 0);

    // The working run read App.tsx: a keep of a take that changes it waits.
    await expect(core.keep(`${title.run}-1`)).rejects.toMatchObject({ code: "busy" });
    expect(readApp(dir, "src/App.tsx")).toBe(ORIG);
    // Note.tsx is free: it lands on disk while the run works.
    await core.keep(`${noteRun.run}-1`);
    expect(readApp(dir, "src/components/Note.tsx")).toBe("export const Note = () => null;\n");
    expect(core.state().running).toEqual([busy.run]);
    await core.stop(busy.run);
    await idle(core);
  });

  it("refuses to keep or skip a take of the run that works", async () => {
    const dir = app();
    const { core } = await open(
      dir,
      new FakeAgent({ steps: [edit("src/App.tsx", "<h1>Hi</h1>", "<h1>X</h1>"), { wait: 5000 }] }),
    );
    const { run } = await core.ask({ message: "x", context: pageContext() });
    await until(core, (s) => s.takes.length === 1);
    await expect(core.keep(`${run}-1`)).rejects.toMatchObject({ code: "busy" });
    await expect(core.skip(`${run}-1`)).rejects.toMatchObject({ code: "busy" });
    await core.stop(run);
    await idle(core);
  });

  it("lets an ask that waits build on a take of a finished run, which stays open until it starts", async () => {
    const dir = oneAtOnce(app());
    const agent = new FakeAgent((ask) => {
      if (ask.message === "title") return { steps: [edit("src/App.tsx", "<h1>Hi</h1>", "<h1>Title</h1>")], reply: "" };
      if (ask.message === "long") return { steps: [{ wait: 400 }], reply: "" };
      return { steps: [edit("src/App.tsx", "<h1>Title</h1>", "<h1>Title!</h1>")], reply: "" };
    });
    const { core } = await open(dir, agent);
    const title = await core.ask({ message: "title", context: pageContext() });
    await idle(core);
    // A long run starts from the original, and a refine of the title's take waits behind it.
    await core.show("");
    await core.ask({ message: "long", context: pageContext() });
    const refine = await core.ask({ message: "refine", context: pageContext(), base: `${title.run}-1` });
    expect(refine.queued).toBe(1);
    // The take that the waiting ask builds on stays open until that ask starts.
    await expect(core.keep(`${title.run}-1`)).rejects.toMatchObject({ code: "busy" });
    await expect(core.skip(`${title.run}-1`)).rejects.toMatchObject({ code: "busy" });
    await until(core, (s) => s.running.includes(refine.run));
    // While the refine works, its base stays open too.
    await expect(core.skip(`${title.run}-1`)).rejects.toMatchObject({ code: "busy" });
    const s = await until(
      core,
      (x) => x.running.length === 0 && x.entries.filter((e) => e.who === "agent").length === 3,
    );
    expect(agent.calls.find((c) => c.ask.message === "refine")?.ask.baseNo).toBe(1);
    expect(core.take(`${refine.run}-1`)!.files[0]!.after).toBe("export const App = () => <h1>Title!</h1>;\n");
    expect(s.entries.find((e) => e.id === refine.run && e.who === "error")).toBeUndefined();
  });

  it("drops the base of an ask that waits when the take belongs to a run that is not done", async () => {
    const dir = app();
    const agent = new FakeAgent((ask) =>
      ask.message === "one"
        ? { steps: [edit("src/App.tsx", "<h1>Hi</h1>", "<h1>One</h1>"), { wait: 200 }], reply: "" }
        : { steps: [note("2")], reply: "" },
    );
    const { core } = await open(dir, agent);
    const one = await core.ask({ message: "one", context: pageContext() });
    await until(core, (s) => s.takes.length === 1);
    await core.ask({ message: "two", context: pageContext(), base: `${one.run}-1` });
    await until(core, (s) => s.running.length === 0 && s.queue === undefined && s.takes.length === 2);
    expect(agent.calls[1]!.ask.baseNo).toBeUndefined();
  });

  it("fails the asks that wait when Onsite closes", async () => {
    const dir = oneAtOnce(app());
    const { core } = await open(dir, new FakeAgent({ steps: [{ wait: 5000 }] }));
    await core.ask({ message: "one", context: pageContext() });
    const two = await core.ask({ message: "two", context: pageContext() });
    await core.close();
    const again = await open(dir, new FakeAgent({ steps: [] }));
    const s = again.core.state();
    expect(s.running).toEqual([]);
    expect(s.entries.find((e) => e.id === two.run && e.who === "error")?.text).toBe(CLOSED_REASON);
  });
});

describe("the shown take", () => {
  it("is shown for its run when the person showed another run's take since the ask", async () => {
    const dir = app();
    let script: Script = { steps: [{ tool: "src_write", input: { path: "src/App.tsx", content: "one\n" } }] };
    const { core, events } = await open(dir, new FakeAgent(() => script));
    const first = await core.ask({ message: "one", context: pageContext() });
    await idle(core);
    expect(core.state().shown).toBe(`${first.run}-1`);
    script = {
      steps: [{ wait: 50 }, { tool: "src_write", input: { path: "src/components/Two.tsx", content: "two\n" } }],
    };
    await core.show("");
    const second = await core.ask({ message: "two", context: pageContext() });
    await core.show(`${first.run}-1`);
    const s = await idle(core);
    // Each run shows its own take: the second run's auto-show leaves the first run's take.
    expect(s.shown).toBe(`${second.run}-1`);
    expect(s.showing).toEqual([`${first.run}-1`, `${second.run}-1`]);
    expect(trail(events).filter((t) => t.startsWith("shown"))).toEqual([
      `shown ${first.run}-1 run`,
      "shown original show",
      `shown ${first.run}-1 show`,
      `shown ${second.run}-1 run`,
    ]);
    expect(s.takes.map((t) => t.id)).toEqual([`${first.run}-1`, `${second.run}-1`]);
  });

  it("is not taken over by a run when the person showed the original for that run since the ask", async () => {
    const dir = app();
    let script: Script = { steps: [{ tool: "src_write", input: { path: "src/App.tsx", content: "one\n" } }] };
    const { core } = await open(dir, new FakeAgent(() => script));
    const first = await core.ask({ message: "one", context: pageContext() });
    await idle(core);
    script = {
      steps: [{ wait: 50 }, { tool: "src_write", input: { path: "src/components/Two.tsx", content: "two\n" } }],
    };
    const second = await core.ask({ message: "two", context: pageContext() });
    await core.show("", second.run);
    const s = await idle(core);
    expect(s.showing).toEqual([`${first.run}-1`]);
    expect(s.shown).toBe(`${first.run}-1`);
    await expect(core.show("", "nope")).rejects.toMatchObject({ code: "not_found" });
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

  it("tells the plugin which files a keep and an undo write, before the first and after the last", async () => {
    const { dir, core, run } = await twoTakes();
    const seen: string[] = [];
    core.on((e) => {
      const disk = `App ${readApp(dir, "src/App.tsx") === ORIG ? "old" : "new"}`;
      if (e.type === "writing") seen.push(`writing ${e.files.join(" ")}, ${disk}`);
      if (e.type === "written") seen.push(`written, ${disk}`);
      if (e.type === "shown") seen.push(`shown ${e.reason}`);
    });
    const k = await core.keep(`${run}-1`);
    const id = (e: CoreEvent) => (e.type === "writing" || e.type === "written" ? e.change : "");
    expect(seen).toEqual(["writing src/App.tsx src/components/Note.tsx, App old", "shown keep", "written, App new"]);
    seen.length = 0;
    const ids: string[] = [];
    core.on((e) => {
      if (id(e)) ids.push(id(e));
    });
    const u = await core.undo(k.change);
    expect(seen).toEqual(["writing src/App.tsx src/components/Note.tsx, App new", "written, App old"]);
    expect(ids).toEqual([u.change, u.change]);
    // A skip writes no file: no writing.
    seen.length = 0;
    await core.skip(`${run}-2`);
    expect(seen.filter((s) => s.startsWith("writ"))).toEqual([]);
  });

  it("says written also when a write fails", async () => {
    const { core, run } = await twoTakes();
    const types: string[] = [];
    core.on((e) => {
      if (e.type === "writing" || e.type === "written") types.push(e.type);
    });
    const rename = io.rename;
    io.rename = async () => {
      throw new Error("disk full");
    };
    try {
      await expect(core.keep(`${run}-1`)).rejects.toMatchObject({ code: "internal" });
    } finally {
      io.rename = rename;
    }
    expect(types).toEqual(["writing", "written"]);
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
    expect(s.running).toEqual([]);
    expect(s.entries[s.entries.length - 1]).toMatchObject({ who: "error", id: run, text: STOPPED_REASON });
    expect(s.takes[0]!.state).toBe("open");
    expect(fresh.take(`${run}-1`)!.files.map((f) => [f.path, f.after])).toEqual([
      ["src/App.tsx", ORIG.replace("Hi", "Hello")],
      ["src/Note.tsx", "note\n"],
    ]);
    expect(s.shown).toBe(`${run}-1`);
    await core.stop(run);
  });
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

  it("logs each take's note card, which survives a restart and goes, fenced, to an ask that refines the take", async () => {
    const dir = app();
    const card = {
      title: "A bigger title",
      why: "A bigger title in src/components/Hero.tsx, so the page says what it is at once.",
      points: ["**Bigger** title", "Less space above it"],
    };
    const agent = new FakeAgent((ask) =>
      ask.message === "refine"
        ? { steps: [{ tool: "src_edit", input: { path: "src/App.tsx", old: "Big", new: "Bigger" } }], reply: "" }
        : {
            steps: [
              { tool: "src_write", input: { path: "src/App.tsx", content: "<h1>Big</h1>\n", take: 1 } },
              { tool: "take_note", input: { take: 1, ...card, why: "Too short." } },
              { tool: "take_note", input: { take: 1, ...card } },
              { tool: "src_write", input: { path: "src/App.tsx", content: "<h1>Small</h1>\n", take: 2 } },
            ],
            reply: "Take 1: big\nTake 2: small",
          },
    );
    const { core, events } = await open(dir, agent);
    const { run } = await core.ask({ message: "Two titles", count: 2, context: pageContext() });
    const s = await idle(core);
    expect(agent.calls[0]!.tools).toContain("take_note");
    // The short why line is refused with a reason; the second note lands, with the path shortened.
    expect(agent.calls[0]!.results.filter((r) => r.tool === "take_note").map((r) => r.result)).toEqual([
      { text: expect.stringContaining("why is 10 characters; write 20 to 160."), isError: true },
      { text: "Noted take 1: A bigger title." },
    ]);
    const why = "A bigger title in Hero.tsx, so the page says what it is at once.";
    expect(s.takes.map((t) => [t.no, t.note, t.card?.title])).toEqual([
      [1, why, "A bigger title"],
      [2, undefined, undefined],
    ]);
    // A note is a logged event, so a state follows it.
    expect(events.some((e) => e.type === "state" && e.state.takes[0]?.note === why)).toBe(true);

    await core.close();
    const { core: again } = await open(dir, agent);
    expect(again.state().takes.map((t) => t.card?.why)).toEqual([why, undefined]);
    // A new ask on take 1 refines it: the agent gets its note card.
    await again.show(`${run}-1`);
    await again.ask({ message: "refine", context: pageContext() });
    await idle(again);
    expect(agent.calls[1]!.ask).toMatchObject({ baseNo: 1, baseNote: why, baseCard: { ...card, why } });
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
    expect(call.tools).toEqual(["src_list", "src_read", "src_write", "src_edit", "take_note", "skill_read"]);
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

  it("logs the design base with the ask and gives the run the base's installed packages", async () => {
    const dir = app();
    const agent = new FakeAgent({ steps: [] });
    const asked: string[] = [];
    const { core } = await open(dir, agent, {
      home: path.join(dir, "home"),
      designPackages: (b) => {
        asked.push(b);
        return b === "shadcn" ? ["lucide-react", "tailwindcss"] : [];
      },
    });
    await core.setPrefs({ scheme: "auto", designBase: "shadcn" });
    await core.ask({ message: "Tighter", context: pageContext() });
    await idle(core);
    expect(agent.calls[0]!.ask.designBase).toBe("shadcn");
    expect(agent.calls[0]!.ask.designPackages).toEqual(["lucide-react", "tailwindcss"]);
    expect(asked).toEqual(["shadcn"]);
    const log = readApp(dir, ".onsite/log.jsonl")
      .trim()
      .split("\n")
      .map((l) => JSON.parse(l) as { type: string; payload: Record<string, unknown> });
    expect(log.find((e) => e.type === "asked")!.payload.designBase).toBe("shadcn");

    // A base whose packages the app lacks: the run gets an empty list.
    await core.setPrefs({ designBase: "radix" } as never);
    await core.ask({ message: "Again", context: pageContext() });
    await idle(core);
    expect(agent.calls[1]!.ask).toMatchObject({ designBase: "radix", designPackages: [] });

    // Off: the ask and the log carry no design base.
    await core.setPrefs({ designBase: null } as never);
    await core.ask({ message: "Plain", context: pageContext() });
    await idle(core);
    expect("designBase" in agent.calls[2]!.ask).toBe(false);
    expect("designPackages" in agent.calls[2]!.ask).toBe(false);
    expect(asked).toEqual(["shadcn", "radix"]);
  });

  it("runs a queued ask with the design base it was sent with", async () => {
    const dir = oneAtOnce(app());
    const agent = new FakeAgent({ steps: [{ wait: 80 }] });
    const { core } = await open(dir, agent, { home: path.join(dir, "home") });
    await core.setPrefs({ scheme: "auto", designBase: "material" });
    await core.ask({ message: "One", context: pageContext() });
    const second = await core.ask({ message: "Two", context: pageContext() });
    expect(second.queued).toBe(1);
    await core.setPrefs({ designBase: null } as never);
    await until(core, (s) => s.entries.filter((e) => e.who === "agent").length === 2);
    expect(agent.calls.map((c) => c.ask.designBase)).toEqual(["material", "material"]);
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

describe("takes as they land", () => {
  const IDEAS = [
    "A bigger title on the page, so people see at once what the page is for.",
    "A quieter title on the page, so the cards below it get the attention first.",
    "A title with a short line under it, so the page says what it holds and why.",
  ];
  const write = (n: number, content: string) => ({
    tool: "src_write" as const,
    input: { path: "src/App.tsx", content, take: n },
  });
  const noteOf = (n: number) => ({
    tool: "take_note" as const,
    input: { take: n, title: `Title ${n}`, why: IDEAS[n - 1], points: ["A title", "No line"] },
  });
  /** A run of three takes that waits at "after-1" once take 1 is noted, and at "after-2" once take 2 is noted. */
  const three: Script = {
    steps: [
      { text: "Take 1: big\nTake 2: quiet\nTake 3: with a line\n" },
      { tool: "src_read", input: { path: "src/App.tsx" } },
      write(1, "<h1>Big</h1>\n"),
      noteOf(1),
      { gate: "after-1" },
      write(2, "<h1>Quiet</h1>\n"),
      noteOf(2),
      { gate: "after-2" },
      write(3, "<h1>Line</h1>\n"),
    ],
  };
  const ready = (s: ThreadState) => s.takes.filter((t) => takeReady(t, s.running)).map((t) => t.no);
  /** Waits until the fake agent waits at a gate. A gate logs nothing, so this polls. */
  const atGate = async (agent: FakeAgent, gate: string) => {
    for (let t = 0; t < 5000 && !agent.waitsAt(gate); t += 5) await new Promise((r) => setTimeout(r, 5));
    if (!agent.waitsAt(gate)) throw new Error(`the agent never reached ${gate}`);
  };

  it("counts a take as ready at its note, and every take with a write at the run's end", async () => {
    const dir = app();
    const agent = new FakeAgent(three);
    const { core } = await open(dir, agent);
    const { run } = await core.ask({ message: "Titles", count: 3, context: pageContext() });
    // The ask knows its count before any take has a write.
    expect(core.state().entries[0]).toMatchObject({ id: run, who: "person", count: 3 });
    await atGate(agent, "after-1");
    expect(ready(core.state())).toEqual([1]);
    // The names of the takes from the reply so far, for the bar's tags.
    expect(core.state().live?.[0]?.labels).toEqual(["big", "quiet", "with a line"]);
    // Take 1 shows from its first write, as before.
    expect(core.state().shown).toBe(`${run}-1`);
    agent.open("after-1");
    await atGate(agent, "after-2");
    expect(ready(core.state())).toEqual([1, 2]);
    // A later take never takes over the page on its own.
    expect(core.state().showing).toEqual([`${run}-1`]);
    agent.open("after-2");
    const s = await idle(core);
    // Take 3 has no note, but the run ended: it counts as ready.
    expect(s.takes.map((t) => [t.no, t.note !== undefined])).toEqual([
      [1, true],
      [2, true],
      [3, false],
    ]);
    expect(ready(s)).toEqual([1, 2, 3]);
  });

  it("keeps a ready take of the working run: it stops the run, then keeps the take; the queue waits for the keep", async () => {
    const dir = oneAtOnce(app());
    const agent = new FakeAgent((ask) =>
      ask.message === "next"
        ? { steps: [{ tool: "src_read", input: { path: "src/App.tsx" } }], reply: "Read." }
        : three,
    );
    const { core } = await open(dir, agent);
    const { run } = await core.ask({ message: "Titles", count: 3, context: pageContext() });
    await atGate(agent, "after-1");
    agent.open("after-1");
    await atGate(agent, "after-2");
    const next = await core.ask({ message: "next", context: pageContext() });
    expect(next.queued).toBe(1);
    await core.keep(`${run}-2`);
    expect(readApp(dir, "src/App.tsx")).toBe("<h1>Quiet</h1>\n");
    const s = await until(core, (x) => x.running.length === 0 && x.queue === undefined && x.entries.length >= 5);
    // The run stopped before take 3; take 2 is kept and take 1 is set aside.
    expect(s.entries.find((e) => e.id === run && e.who === "agent")).toMatchObject({ stopped: true });
    expect(s.takes.filter((t) => t.of === run).map((t) => [t.no, t.state])).toEqual([
      [1, "aside"],
      [2, "kept"],
    ]);
    // The ask that waited started after the keep, so it read the kept file.
    expect(agent.calls[1]!.results[0]!.result.text).toContain("<h1>Quiet</h1>");
  });

  it("skips a ready take of the working run: the run goes on, the page moves to the next ready take, and a write into the skipped take is refused", async () => {
    const dir = app();
    const agent = new FakeAgent({
      steps: [
        write(1, "<h1>Big</h1>\n"),
        noteOf(1),
        write(2, "<h1>Quiet</h1>\n"),
        noteOf(2),
        { gate: "go" },
        write(1, "<h1>Bigger</h1>\n"),
        noteOf(1),
        write(3, "<h1>Line</h1>\n"),
        noteOf(3),
      ],
    });
    const { core, events } = await open(dir, agent);
    const { run } = await core.ask({ message: "Titles", count: 3, context: pageContext() });
    await atGate(agent, "go");
    expect(core.state().shown).toBe(`${run}-1`);
    events.length = 0;
    await core.skip(`${run}-1`);
    expect(trail(events)).toEqual(["shown original skip", `shown ${run}-2 show`]);
    expect(core.state().running).toEqual([run]);
    agent.open("go");
    const s = await idle(core);
    const refused = agent.calls[0]!.results.slice(-4, -2).map((r) => r.result);
    expect(refused).toEqual([
      { text: expect.stringContaining("the person skipped take 1"), isError: true },
      { text: expect.stringContaining("the person skipped take 1"), isError: true },
    ]);
    expect(s.entries.find((e) => e.id === run && e.who === "agent")?.stopped).toBeUndefined();
    expect(s.takes.map((t) => [t.no, t.state])).toEqual([
      [1, "skipped"],
      [2, "open"],
      [3, "open"],
    ]);
    expect(core.take(`${run}-1`)!.files[0]!.after).toBe("<h1>Big</h1>\n");
    expect(s.showing).toEqual([`${run}-2`]);
  });

  it("shows the original after a skip of the shown take when no other take is ready", async () => {
    const dir = app();
    const agent = new FakeAgent({ steps: [write(1, "<h1>Big</h1>\n"), noteOf(1), { gate: "go" }, write(2, "x\n")] });
    const { core } = await open(dir, agent);
    const { run } = await core.ask({ message: "Titles", count: 2, context: pageContext() });
    await atGate(agent, "go");
    await core.skip(`${run}-1`);
    expect(core.state().showing).toEqual([]);
    agent.open("go");
    const s = await idle(core);
    // Take 2 does not take over the page.
    expect(s.showing).toEqual([]);
    expect(s.takes.map((t) => t.state)).toEqual(["skipped", "open"]);
  });

  it("still refuses a keep or a skip of a take of the working run that is not ready", async () => {
    const dir = app();
    const agent = new FakeAgent({ steps: [write(1, "<h1>Big</h1>\n"), { gate: "go" }, noteOf(1)] });
    const { core } = await open(dir, agent);
    const { run } = await core.ask({ message: "Titles", count: 2, context: pageContext() });
    await atGate(agent, "go");
    await expect(core.keep(`${run}-1`)).rejects.toMatchObject({
      code: "busy",
      message: expect.stringContaining("still writes"),
    });
    await expect(core.skip(`${run}-1`)).rejects.toMatchObject({ code: "busy" });
    expect(core.state().running).toEqual([run]);
    agent.open("go");
    await idle(core);
  });
});

describe("options", () => {
  const CSS = ".hero { animation: rise 320ms /* onsite:speed */ ease both; }\n";
  const TSX = 'export const enter = "rise" /* onsite:enter */;\n';
  const SPEED = { id: "speed", label: "Speed", kind: "range", min: 120, max: 600, step: 20, unit: "ms", default: 320 };
  const ENTER = {
    id: "enter",
    label: "Hero entrance",
    kind: "choice",
    values: [
      { value: "fade", label: "Fade" },
      { value: "rise", label: "Rise" },
      { value: "none", label: "None" },
    ],
    default: "rise",
  };
  const NOTE = {
    title: "Hero rises in",
    why: "The hero rises in on load, so the page feels alive at once.",
    points: ["**Rise** on load", "A short ease"],
  };
  const steps = (gate?: string): Script["steps"] => [
    { tool: "src_write", input: { path: "src/hero.css", content: CSS } },
    { tool: "src_write", input: { path: "src/enter.ts", content: TSX } },
    { tool: "take_note", input: { ...NOTE, options: [SPEED, ENTER] } },
    ...(gate
      ? [
          { gate },
          { tool: "src_edit" as const, input: { path: "src/hero.css", old: "ease both", new: "ease-out both" } },
        ]
      : []),
  ];

  it("rewrites an option's value in the take as the person's write, and keeps the take without markers", async () => {
    const dir = app();
    const agent = new FakeAgent({ steps: steps(), reply: "A rise." });
    const { core, events } = await open(dir, agent);
    const { run } = await core.ask({ message: "Animate the hero", context: pageContext() });
    const s = await idle(core);
    const take = `${run}-1`;
    expect(s.takes[0]!.options?.map((o) => [o.id, o.path, o.value])).toEqual([
      ["speed", "src/hero.css", 320],
      ["enter", "src/enter.ts", "rise"],
    ]);
    const steps0 = s.entries[0]!.steps!.length;
    events.length = 0;

    expect(await core.setOption({ take, option: "speed", value: 473 })).toEqual({ value: 480, path: "src/hero.css" });
    expect(await core.setOption({ take, option: "enter", value: "fade" })).toEqual({
      value: "fade",
      path: "src/enter.ts",
    });
    expect(core.take(take)?.files.map((f) => f.after)).toEqual([
      CSS.replace("320ms", "480ms"),
      TSX.replace('"rise"', '"fade"'),
    ]);
    // The served files follow; the page updates by HMR, with no flash and no step of the agent.
    expect(core.shownFiles().get("src/hero.css")).toBe(CSS.replace("320ms", "480ms"));
    expect(events.filter((e) => e.type === "wrote")).toEqual([
      { type: "wrote", take, path: "src/hero.css", from: 1, to: 1, by: "person" },
      { type: "wrote", take, path: "src/enter.ts", from: 1, to: 1, by: "person" },
    ]);
    expect(core.state().entries[0]!.steps).toHaveLength(steps0);
    expect(core.state().takes[0]!.options?.map((o) => o.value)).toEqual([480, "fade"]);
    // The log has the person's writes, so they survive a restart.
    const lines = readApp(dir, ".onsite/log.jsonl")
      .trim()
      .split("\n")
      .map((l) => JSON.parse(l));
    expect(lines.filter((l) => l.type === "tuned").map((l) => [l.payload.option, l.payload.value])).toEqual([
      ["speed", 480],
      ["enter", "fade"],
    ]);

    // Bad moves are refused with a reason.
    await expect(core.setOption({ take, option: "speed", value: 900 })).rejects.toMatchObject({ code: "bad_request" });
    await expect(core.setOption({ take, option: "enter", value: "jump" })).rejects.toMatchObject({
      code: "bad_request",
    });
    await expect(core.setOption({ take, option: "size", value: 1 })).rejects.toMatchObject({ code: "not_found" });

    // Keep writes the chosen values, without the markers.
    await core.keep(take);
    expect(readApp(dir, "src/hero.css")).toBe(".hero { animation: rise 480ms ease both; }\n");
    expect(readApp(dir, "src/enter.ts")).toBe('export const enter = "fade";\n');
    await expect(core.setOption({ take, option: "speed", value: 400 })).rejects.toMatchObject({ code: "not_open" });
  });

  it("takes a move into a take of the run that works, so the agent's next write keeps it", async () => {
    const dir = app();
    const agent = new FakeAgent({ steps: steps("go"), reply: "A rise." });
    const { core } = await open(dir, agent);
    const { run } = await core.ask({ message: "Animate the hero", context: pageContext() });
    for (let t = 0; t < 5000 && !agent.waitsAt("go"); t += 5) await new Promise((r) => setTimeout(r, 5));
    await core.setOption({ take: `${run}-1`, option: "speed", value: 200 });
    agent.open("go");
    await idle(core);
    expect(core.take(`${run}-1`)?.files[0]?.after).toBe(
      ".hero { animation: rise 200ms /* onsite:speed */ ease-out both; }\n",
    );
  });

  it("gives a refine the base take's options with their values now, and the files hold those values", async () => {
    const dir = app();
    const agent = new FakeAgent((ask) =>
      ask.message === "Slower"
        ? { steps: [{ tool: "src_read", input: { path: "src/hero.css" } }] }
        : { steps: steps() },
    );
    const { core } = await open(dir, agent);
    const { run } = await core.ask({ message: "Animate the hero", context: pageContext() });
    await idle(core);
    await core.setOption({ take: `${run}-1`, option: "speed", value: 560 });
    await core.ask({ message: "Slower", base: `${run}-1`, context: pageContext() });
    await idle(core);
    const call = agent.calls[1]!;
    expect(call.ask.baseCard).toEqual(NOTE);
    expect(call.ask.baseOptions?.map((o) => [o.id, o.value])).toEqual([
      ["speed", 560],
      ["enter", "rise"],
    ]);
    expect(call.results[0]!.result.text).toContain("rise 560ms /* onsite:speed */");
  });
});
