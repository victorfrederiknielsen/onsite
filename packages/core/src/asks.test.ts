// An ask is a chat: its first run and every later run in it. A refine in
// an ask makes the next version of the take that the ask shows. Up to
// Prefs.runsAtOnce runs work at once.

import path from "node:path";
import { createTools, FakeAgent, type Script } from "@onsite/agent";
import { afterEach, describe, expect, it } from "vitest";
import type { LogEvent, LogPayloads, LogType, OnsiteCore, ThreadState } from "./contracts.ts";
import { createCore } from "./core.ts";
import { askTitle, Fold } from "./fold.ts";
import { makeApp, ORIG, pageContext, readApp, writeApp } from "./testkit.ts";

const cleanups: Array<() => unknown> = [];
afterEach(async () => {
  for (const f of cleanups.splice(0).reverse()) await f();
});

function app(): string {
  const a = makeApp();
  cleanups.push(a.done);
  writeApp(a.dir, ".gitignore", ".onsite/\n");
  return a.dir;
}

function prefs(dir: string, runsAtOnce: number): void {
  writeApp(dir, ".onsite/prefs.json", JSON.stringify({ scheme: "auto", runsAtOnce }));
}

async function open(dir: string, agent: FakeAgent): Promise<OnsiteCore> {
  const core = await createCore({ root: dir, agent, makeTools: createTools, home: path.join(dir, "no-home") });
  cleanups.push(() => core.close());
  return core;
}

function until(core: OnsiteCore, pred: (s: ThreadState) => boolean, ms = 5000): Promise<ThreadState> {
  return new Promise((resolve, reject) => {
    if (pred(core.state())) return resolve(core.state());
    const t = setTimeout(() => {
      off();
      reject(new Error(`timed out; state ${JSON.stringify(core.state())}`));
    }, ms);
    const off = core.on(() => {
      if (pred(core.state())) {
        clearTimeout(t);
        off();
        resolve(core.state());
      }
    });
  });
}

const idle = (core: OnsiteCore) => until(core, (s) => s.running.length === 0 && !s.queue);

/** Waits until a run of the fake agent waits at the gate. */
async function atGate(agent: FakeAgent, gate: string): Promise<void> {
  for (let t = 0; t < 5000 && !agent.waitsAt(gate); t += 5) await new Promise((r) => setTimeout(r, 5));
  if (!agent.waitsAt(gate)) throw new Error(`the agent never reached ${gate}`);
}

/** A script that writes App.tsx with this title into each take it asks for. */
const titles = (...words: string[]): Script => ({
  steps: words.map((w, i) => ({
    tool: "src_write" as const,
    input: { path: "src/App.tsx", content: `export const App = () => <h1>${w}</h1>;\n`, take: i + 1 },
  })),
  reply: "Done.",
});

const app1 = (w: string) => `export const App = () => <h1>${w}</h1>;\n`;

/** The takes of a state as [no, version, title in App.tsx, state]. */
function rows(core: OnsiteCore, s: ThreadState): Array<[number, number, string, string]> {
  return s.takes.map((t) => {
    const after = core.take(t.id)?.files.find((f) => f.path === "src/App.tsx")?.after ?? "";
    return [t.no, t.version, /<h1>(.*)<\/h1>/.exec(after)?.[1] ?? "", t.state];
  });
}

describe("an ask", () => {
  it("is a chat of runs with one title, and a refine makes the next version of the shown take", async () => {
    const dir = app();
    // Each message names the title it writes, or three for a takes ask.
    const agent = new FakeAgent((ask) => (ask.count > 1 ? titles("A", "B", "C") : titles(ask.message)));
    const core = await open(dir, agent);
    const first = await core.ask({ message: "Make three", count: 3, context: pageContext() });
    let s = await idle(core);
    expect(s.asks).toEqual([
      { id: first.run, title: "App", runs: [first.run], shown: `${first.run}-1`, state: "ready", seq: s.seq },
    ]);
    // The ask shows take 2; a message in the ask refines it: one take, its version 2.
    await core.show(`${first.run}-2`);
    const v2 = await core.ask({ message: "B2", count: 3, ask: first.run, title: "Ignored", context: pageContext() });
    s = await idle(core);
    expect(agent.calls[1]!.ask).toMatchObject({ count: 1, baseNo: 2, version: 2 });
    expect(s.takes.find((t) => t.of === v2.run)).toMatchObject({ no: 2, version: 2, line: `${first.run}-2` });
    // The new version shows in the ask after its first write.
    expect(s.asks[0]).toMatchObject({ runs: [first.run, v2.run], shown: `${v2.run}-1`, title: "App" });
    // A refine of version 2 makes version 3.
    await core.ask({ message: "B3", ask: first.run, context: pageContext() });
    s = await idle(core);
    // Picking version 1 again and refining it makes version 4: the next version of the line.
    await core.show(`${first.run}-2`);
    await core.ask({ message: "B4", ask: first.run, context: pageContext() });
    s = await idle(core);
    expect(rows(core, s)).toEqual([
      [1, 1, "A", "open"],
      [2, 1, "B", "open"],
      [3, 1, "C", "open"],
      [2, 2, "B2", "open"],
      [2, 3, "B3", "open"],
      [2, 4, "B4", "open"],
    ]);
    // Version 4 starts from version 1, not from version 3.
    expect(core.take(s.takes[5]!.id)!.base).toBe(`${first.run}-2`);
    // The thread names each take by its number in the ask.
    expect(s.entries.filter((e) => e.who === "agent").map((e) => e.takes)).toEqual([[1, 2, 3], [2], [2], [2]]);
    // One ask, four runs.
    expect(s.asks).toHaveLength(1);
    expect(s.asks[0]!.runs).toHaveLength(4);
  });

  it("starts new takes after the ask's last number when the ask shows the original", async () => {
    const dir = app();
    const agent = new FakeAgent((ask) => (ask.count > 1 ? titles("A", "B") : titles(ask.message)));
    const core = await open(dir, agent);
    const first = await core.ask({ message: "Two", count: 2, context: pageContext() });
    await idle(core);
    await core.show("", first.run);
    const more = await core.ask({ message: "More", count: 2, ask: first.run, context: pageContext() });
    const s = await idle(core);
    expect(agent.calls[1]!.ask.baseNo).toBeUndefined();
    expect(agent.calls[1]!.ask.version).toBeUndefined();
    expect(rows(core, s).map(([no, v]) => [no, v])).toEqual([
      [1, 1],
      [2, 1],
      [3, 1],
      [4, 1],
    ]);
    expect(s.takes.filter((t) => t.of === more.run).map((t) => t.line)).toEqual([`${more.run}-1`, `${more.run}-2`]);
    // The new run's take 1 shows in the ask.
    expect(s.asks[0]!.shown).toBe(`${more.run}-1`);
  });

  it("derives a title, keeps a given one short, and refuses an ask that does not exist", async () => {
    expect(askTitle("make the budget bigger please", [{ src: "src/A.tsx:1:1", comp: "Budget" }])).toBe("Budget");
    expect(askTitle("make the budget bigger please", [{ src: "src/A.tsx:1:1", tag: "h1" }])).toBe("h1");
    expect(askTitle("  make   the budget bigger please", [])).toBe("make the budget");
    expect(askTitle("", undefined)).toBe("Ask");
    expect(askTitle("x", [], "  A\nvery long title that goes on and on and on  ")).toBe(
      "A very long title that goes on…",
    );
    expect(askTitle("x", [], "A very long title that goes on and on").length).toBeLessThanOrEqual(32);

    const dir = app();
    const core = await open(dir, new FakeAgent(titles("T")));
    const { run } = await core.ask({ message: "Hi", title: "My card", context: pageContext({ selection: [] }) });
    await idle(core);
    expect(core.state().asks[0]!.title).toBe("My card");
    await expect(core.ask({ message: "x", ask: "nope", context: pageContext() })).rejects.toMatchObject({
      code: "not_found",
    });
    await expect(core.ask({ message: "x", ask: 3 as never, context: pageContext() })).rejects.toMatchObject({
      code: "bad_request",
    });
    // A run's id names its ask too.
    const next = await core.ask({ message: "Again", ask: run, context: pageContext() });
    await idle(core);
    expect(core.state().asks.map((a) => a.runs)).toEqual([[run, next.run]]);
  });

  it("tells each ask's state and the seq of its newest news", async () => {
    const dir = app();
    prefs(dir, 1);
    const agent = new FakeAgent((ask) => ({ steps: [{ gate: ask.message }, ...titles(ask.message).steps] }));
    const core = await open(dir, agent);
    const a = await core.ask({ message: "a", context: pageContext() });
    const b = await core.ask({ message: "b", context: pageContext() });
    let s = core.state();
    expect(s.asks.map((x) => x.state)).toEqual(["working", "waiting"]);
    agent.open("a");
    s = await until(core, (x) => x.asks[1]?.state === "working");
    expect(s.asks[0]!.state).toBe("ready");
    const seqA = s.asks[0]!.seq;
    agent.open("b");
    s = await idle(core);
    // Ask b's news came later; ask a's seq did not move.
    expect(s.asks[0]!.seq).toBe(seqA);
    expect(s.asks[1]!.seq).toBe(s.seq);
    await core.keep(`${a.run}-1`);
    await core.skip(`${b.run}-1`);
    s = core.state();
    expect(s.asks.map((x) => x.state)).toEqual(["done", "done"]);
    expect(s.asks.map((x) => x.shown)).toEqual(["", ""]);
  });
});

describe("keep and skip in an ask", () => {
  /** An ask with takes 1 and 2, and versions 2 and 3 of take 2. */
  async function versions() {
    const dir = app();
    const agent = new FakeAgent((ask) => (ask.count > 1 ? titles("A", "B") : titles(ask.message)));
    const core = await open(dir, agent);
    const first = await core.ask({ message: "Two", count: 2, context: pageContext() });
    await idle(core);
    await core.show(`${first.run}-2`);
    const v2 = await core.ask({ message: "B2", ask: first.run, context: pageContext() });
    await idle(core);
    const v3 = await core.ask({ message: "B3", ask: first.run, context: pageContext() });
    await idle(core);
    return { dir, core, first: first.run, v2: `${v2.run}-1`, v3: `${v3.run}-1` };
  }

  it("skips the take's whole line, and an undo opens every version again", async () => {
    const { core, first, v2, v3 } = await versions();
    expect(core.state().asks[0]!.shown).toBe(v3);
    const out = await core.skip(v2);
    let s = core.state();
    expect(rows(core, s).map(([no, v, , st]) => [no, v, st])).toEqual([
      [1, 1, "open"],
      [2, 1, "skipped"],
      [2, 2, "skipped"],
      [2, 3, "skipped"],
    ]);
    // The ask showed a version of the line: it shows the original now.
    expect(s.asks[0]!.shown).toBe("");
    expect(s.asks[0]!.state).toBe("ready");
    await core.undo(out.change);
    s = core.state();
    expect(s.takes.map((t) => t.state)).toEqual(["open", "open", "open", "open"]);
    // A skip of take 1 leaves take 2's line alone.
    await core.skip(`${first}-1`);
    expect(core.state().takes.map((t) => t.state)).toEqual(["skipped", "open", "open", "open"]);
  });

  it("keeps the shown version and sets the ask's other takes aside, of every line and version", async () => {
    const { dir, core, v2, v3 } = await versions();
    await core.show(v2);
    expect(core.state().asks[0]!.shown).toBe(v2);
    await core.keep(v2);
    const s = core.state();
    expect(readApp(dir, "src/App.tsx")).toBe(app1("B2"));
    expect(rows(core, s).map(([no, v, , st]) => [no, v, st])).toEqual([
      [1, 1, "aside"],
      [2, 1, "aside"],
      [2, 2, "kept"],
      [2, 3, "aside"],
    ]);
    expect(s.asks[0]).toMatchObject({ shown: "", state: "done" });
    expect(s.takes.find((t) => t.id === v3)?.state).toBe("aside");
  });

  it("names a version in the export", async () => {
    const { core, v3 } = await versions();
    const { markdown } = await core.export({ takes: [v3] });
    expect(markdown).toContain("### Take 2 v3");
    expect(markdown).toContain("It starts from Take 2 v2, and holds its changes too.");
    // The ask's runs are its messages, in order.
    expect(markdown).toContain("### Ask 1");
    expect(markdown).not.toContain("### Ask 2");
  });
});

describe("runs at once", () => {
  /** A script per message: each run waits at a gate named by its message, then writes. */
  const gated = () => new FakeAgent((ask) => ({ steps: [{ gate: ask.message }, ...titles(ask.message).steps] }));

  it("works two runs at once by default and starts the next ask in the queue when one ends", async () => {
    const dir = app();
    const agent = gated();
    const core = await open(dir, agent);
    const a = await core.ask({ message: "a", context: pageContext() });
    const b = await core.ask({ message: "b", context: pageContext() });
    const c = await core.ask({ message: "c", context: pageContext() });
    expect([a.queued, b.queued, c.queued]).toEqual([undefined, undefined, 1]);
    let s = core.state();
    expect(s.running).toEqual([a.run, b.run]);
    expect(s.queue).toEqual([c.run]);
    expect(s.live?.map((l) => l.run)).toEqual([a.run, b.run]);
    // b ends first: c takes its place while a still works.
    agent.open("b");
    s = await until(core, (x) => x.running.includes(c.run));
    expect(s.running).toEqual([a.run, c.run]);
    expect(s.queue).toBeUndefined();
    // Stop stops one run; the other goes on.
    await core.stop(a.run);
    agent.open("c");
    s = await idle(core);
    expect(s.entries.find((e) => e.id === a.run && e.who === "agent")).toMatchObject({ stopped: true });
    // Each ask shows its own take.
    expect(s.showing).toEqual([`${b.run}-1`, `${c.run}-1`]);
    expect(s.asks.map((x) => x.id)).toEqual([a.run, b.run, c.run]);
  });

  it("lets a message to an ask whose run works wait, while a free run takes a later ask", async () => {
    const dir = app();
    // Each run writes its take first, then waits at its gate.
    const agent = new FakeAgent((ask) => ({ steps: [...titles(ask.message).steps, { gate: ask.message }] }));
    const core = await open(dir, agent);
    const a = await core.ask({ message: "a", context: pageContext() });
    await atGate(agent, "a");
    expect(core.state().asks[0]!.shown).toBe(`${a.run}-1`);
    // A second message to ask a waits, though a run is free.
    const a2 = await core.ask({ message: "a2", ask: a.run, context: pageContext() });
    expect(a2.queued).toBe(1);
    // A new ask takes the free run.
    const b = await core.ask({ message: "b", context: pageContext() });
    expect(b.queued).toBeUndefined();
    let s = core.state();
    expect(s.running).toEqual([a.run, b.run]);
    expect(s.asks.map((x) => x.state)).toEqual(["working", "working"]);
    agent.open("a");
    // a2 starts once a ends, and refines a's take: version 2.
    s = await until(core, (x) => x.running.includes(a2.run));
    agent.open("a2");
    agent.open("b");
    s = await idle(core);
    expect(s.takes.find((t) => t.of === a2.run)).toMatchObject({ no: 1, version: 2, line: `${a.run}-1` });
    expect(core.take(`${a2.run}-1`)!.base).toBe(`${a.run}-1`);
  });

  it("refuses a keep of a take that a waiting message of its ask builds on", async () => {
    const dir = app();
    const agent = new FakeAgent((ask) =>
      ask.message === "a"
        ? {
            steps: [
              ...titles("a").steps,
              {
                tool: "take_note",
                input: { title: "A", why: "Because.", points: ["One point", "Two points"] },
              },
              { gate: "a" },
            ],
          }
        : titles(ask.message),
    );
    const core = await open(dir, agent);
    const a = await core.ask({ message: "a", context: pageContext() });
    await atGate(agent, "a");
    await core.ask({ message: "a2", ask: a.run, context: pageContext() });
    // The take is ready, but a message in the queue builds on it: no stop, no keep.
    await expect(core.keep(`${a.run}-1`)).rejects.toMatchObject({ code: "busy" });
    await expect(core.skip(`${a.run}-1`)).rejects.toMatchObject({ code: "busy" });
    expect(core.state().running).toEqual([a.run]);
    agent.open("a");
    await idle(core);
  });

  it("waits only for the files that some working run uses before a keep", async () => {
    const dir = app();
    writeApp(dir, "src/Other.tsx", "export const Other = 1;\n");
    const agent = new FakeAgent((ask) =>
      ask.message === "title"
        ? titles("Title")
        : ask.message === "reader"
          ? { steps: [{ tool: "src_read", input: { path: "src/App.tsx" } }, { gate: "reader" }] }
          : { steps: [{ tool: "src_read", input: { path: "src/Other.tsx" } }, { gate: "other" }] },
    );
    const core = await open(dir, agent);
    const title = await core.ask({ message: "title", context: pageContext() });
    await idle(core);
    await core.show("");
    await core.ask({ message: "other", context: pageContext() });
    await core.ask({ message: "reader", context: pageContext() });
    await atGate(agent, "other");
    await atGate(agent, "reader");
    // The second working run read App.tsx: the keep waits for it.
    await expect(core.keep(`${title.run}-1`)).rejects.toMatchObject({ code: "busy" });
    expect(readApp(dir, "src/App.tsx")).toBe(ORIG);
    agent.open("reader");
    await until(core, (s) => s.running.length === 1);
    await core.keep(`${title.run}-1`);
    expect(readApp(dir, "src/App.tsx")).toBe(app1("Title"));
    agent.open("other");
    await idle(core);
  });

  it("with one run at once, works like a single queue, and more runs start the asks that wait", async () => {
    const dir = app();
    prefs(dir, 1);
    const agent = gated();
    const core = await open(dir, agent);
    const a = await core.ask({ message: "a", context: pageContext() });
    const b = await core.ask({ message: "b", context: pageContext() });
    const c = await core.ask({ message: "c", context: pageContext() });
    expect([b.queued, c.queued]).toEqual([1, 2]);
    expect(core.state().running).toEqual([a.run]);
    // Two at once: b starts now.
    await core.setPrefs({ scheme: "auto", runsAtOnce: 2 });
    expect(core.state().running).toEqual([a.run, b.run]);
    expect(core.state().queue).toEqual([c.run]);
    // Back to one: no run stops, and c waits until both end.
    await core.setPrefs({ scheme: "auto", runsAtOnce: 1 });
    agent.open("a");
    await until(core, (s) => s.running.length === 1);
    expect(core.state().queue).toEqual([c.run]);
    agent.open("b");
    await until(core, (s) => s.running.includes(c.run));
    agent.open("c");
    await idle(core);
    await expect(core.setPrefs({ scheme: "auto", runsAtOnce: 4 })).rejects.toMatchObject({ code: "bad_request" });
  });
});

describe("the fold of an older log", () => {
  class TLog {
    events: LogEvent[] = [];
    add<T extends LogType>(type: T, payload: LogPayloads[T]): this {
      this.events.push({ seq: this.events.length + 1, at: "2026-11-28T12:00:00.000Z", type, payload } as LogEvent);
      return this;
    }
  }
  const ctx = pageContext();
  const wrote = (run: string, n: number, content: string) => ({
    run,
    take: `${run}-${n}`,
    n,
    path: "src/App.tsx",
    before: ORIG,
    content,
    from: 1,
    to: 1,
  });

  it("makes each run its own ask, numbers takes per run, and reads shown by run", () => {
    const l = new TLog()
      .add("asked", { id: "q1", kind: "takes", message: "Make it pop", count: 2, context: ctx })
      .add("wrote", wrote("q1", 1, "a"))
      .add("wrote", wrote("q1", 2, "b"))
      .add("took", { id: "q1", reply: "", takeIds: ["q1-1", "q1-2"] })
      .add("shown", { take: "q1-2", run: "q1" })
      .add("asked", { id: "q2", kind: "ask", message: "Refine", count: 1, base: "q1-2", context: ctx })
      .add("wrote", wrote("q2", 1, "c"))
      .add("took", { id: "q2", reply: "", takeIds: ["q2-1"] })
      .add("shown", { take: "q2-1", run: "q2" })
      .add("shown", { take: "", run: "q1" });
    const s = new Fold(l.events).state();
    expect(s.asks.map((a) => [a.id, a.title, a.runs, a.shown, a.state])).toEqual([
      ["q1", "App", ["q1"], "", "ready"],
      ["q2", "App", ["q2"], "q2-1", "ready"],
    ]);
    // A refine of another ask's take is version 1 of a new ask, numbered from 1.
    expect(s.takes.map((t) => [t.id, t.no, t.version, t.line])).toEqual([
      ["q1-1", 1, 1, "q1-1"],
      ["q1-2", 2, 1, "q1-2"],
      ["q2-1", 1, 1, "q2-1"],
    ]);
    expect(s.showing).toEqual(["q2-1"]);
    expect(s.running).toEqual([]);
    expect(s.live).toBeUndefined();
  });
});
