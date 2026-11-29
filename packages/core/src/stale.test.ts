// A take whose files changed on disk is stale, and the app shows the
// original in its place (T-014).

import { readFileSync, rmSync } from "node:fs";
import path from "node:path";
import { createTools, FakeAgent, type Script } from "@onsite/agent";
import { afterEach, describe, expect, it } from "vitest";
import type { CoreEvent, LogEvent, OnsiteCore, ThreadState } from "./contracts.ts";
import { type CreateCoreOptions, createCore } from "./core.ts";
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

async function open(dir: string, agent: FakeAgent, more: Partial<CreateCoreOptions> = {}) {
  const core = await createCore({ root: dir, agent, makeTools: createTools, home: path.join(dir, "no-home"), ...more });
  let closed = false;
  const close = async () => {
    if (closed) return;
    closed = true;
    await core.close();
  };
  cleanups.push(close);
  const events: CoreEvent[] = [];
  core.on((e) => events.push(e));
  return { core, events, close };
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

const idle = (core: OnsiteCore) => until(core, (s) => s.running === "");

/** The shown events, as short strings. */
const shownTrail = (events: CoreEvent[]) =>
  events.flatMap((e) => (e.type === "shown" ? [`${e.take || "original"} ${e.reason}`] : []));

function logOf(dir: string): LogEvent[] {
  return readFileSync(path.join(dir, ".onsite", "log.jsonl"), "utf8")
    .split("\n")
    .filter(Boolean)
    .map((l) => JSON.parse(l) as LogEvent);
}

const NOTE = "src/components/Note.tsx";
/** Changes src/App.tsx and adds src/components/Note.tsx. */
const bigScript: Script = {
  steps: [
    { tool: "src_edit", input: { path: "src/App.tsx", old: "<h1>Hi</h1>", new: '<h1 className="big">Hi</h1>' } },
    { tool: "src_write", input: { path: NOTE, content: "export const Note = () => null;\n" } },
  ],
  reply: "Made the title big.",
};

/** A core with one take that shows: it changes src/App.tsx and adds Note.tsx. */
async function withTake(dir: string, agent = new FakeAgent(bigScript)) {
  const o = await open(dir, agent);
  const { run } = await o.core.ask({ message: "Make the title big", context: pageContext() });
  await idle(o.core);
  const take = `${run}-1`;
  expect(o.core.state().shown).toBe(take);
  o.events.length = 0;
  return { ...o, run, take, agent };
}

const staleOf = (core: OnsiteCore, take: string) => core.state().takes.find((t) => t.id === take)?.stale;

describe("a stale take", () => {
  it("is stale when a file it holds changed on disk, and the shown take gives way to the original", async () => {
    const dir = app();
    const { core, events, take } = await withTake(dir);
    expect(staleOf(core, take)).toBeUndefined();

    writeApp(dir, "src/App.tsx", "export const App = () => <h1>Hello</h1>;\n");
    await core.diskChanged(["src/App.tsx"]);

    expect(staleOf(core, take)).toEqual(["src/App.tsx"]);
    expect(core.state().shown).toBe("");
    expect(core.shownFiles().size).toBe(0);
    expect(shownTrail(events)).toEqual(["original stale"]);
    // The log says so, so a restart does not serve the take again.
    expect(logOf(dir).at(-1)).toMatchObject({ type: "shown", payload: { take: "" } });
    // The take stays open: the person can still skip it, or show it anyway.
    expect(core.state().takes[0]?.state).toBe("open");
  });

  it("is stale when a file it changes was deleted, or a file it adds now exists", async () => {
    const dir = app();
    const { core, take } = await withTake(dir);

    rmSync(path.join(dir, "src/App.tsx"));
    await core.diskChanged(["src/App.tsx"]);
    expect(staleOf(core, take)).toEqual(["src/App.tsx"]);

    // Put the file back as it was: the take fits again.
    writeApp(dir, "src/App.tsx", ORIG);
    await core.diskChanged(["src/App.tsx"]);
    expect(staleOf(core, take)).toBeUndefined();

    writeApp(dir, NOTE, "export const Note = () => <p>mine</p>;\n");
    await core.diskChanged([NOTE]);
    expect(staleOf(core, take)).toEqual([NOTE]);
  });

  it("ignores a change to a file that no open take holds", async () => {
    const dir = app();
    const { core, events, take } = await withTake(dir);
    writeApp(dir, "src/Other.tsx", "export const Other = 1;\n");
    await core.diskChanged(["src/Other.tsx"]);
    expect(events).toEqual([]);
    expect(core.state().shown).toBe(take);
  });

  it("is never served at start when its files moved while Onsite was off", async () => {
    const dir = app();
    const first = await withTake(dir);
    await first.close();
    // A git pull while the dev server was off.
    writeApp(dir, "src/App.tsx", "export const App = () => <h1>Pulled</h1>;\n");

    const { core } = await open(dir, new FakeAgent(bigScript));
    // Before any listener and any served module: the original.
    expect(core.state().shown).toBe("");
    expect(core.shownFiles().size).toBe(0);
    expect(staleOf(core, first.take)).toEqual(["src/App.tsx"]);
    expect(logOf(dir).at(-1)).toMatchObject({ type: "shown", payload: { take: "" } });
  });

  it("can be shown anyway, and gives way again when one of its files changes again", async () => {
    const dir = app();
    const { core, events, take } = await withTake(dir);
    writeApp(dir, "src/App.tsx", "export const App = () => <h1>Hello</h1>;\n");
    await core.diskChanged(["src/App.tsx"]);

    // The person said yes to the overlay's question.
    await core.show(take);
    expect(core.state().shown).toBe(take);
    // A check that changes nothing of the take leaves it shown.
    await core.diskChanged(["src/Other.tsx"]);
    expect(core.state().shown).toBe(take);
    // A hand edit to a file of the take shows: the original comes back.
    writeApp(dir, "src/App.tsx", "export const App = () => <h1>Hello again</h1>;\n");
    await core.diskChanged(["src/App.tsx"]);
    expect(core.state().shown).toBe("");
    expect(shownTrail(events)).toEqual(["original stale", `${take} show`, "original stale"]);
  });

  it("cannot be kept, and can be skipped", async () => {
    const dir = app();
    const { core, take } = await withTake(dir);
    writeApp(dir, "src/App.tsx", "export const App = () => <h1>Hello</h1>;\n");
    await core.diskChanged(["src/App.tsx"]);
    await expect(core.keep(take)).rejects.toMatchObject({ code: "moved" });
    expect(readApp(dir, NOTE)).toBe("<none>");
    await core.skip(take);
    expect(core.state().takes[0]).toMatchObject({ state: "skipped" });
    // A take that is not open is not stale: there is nothing to show or keep.
    expect(staleOf(core, take)).toBeUndefined();
  });

  it("is found after an undo moves the files it was made on", async () => {
    const dir = app();
    const scripts: Script[] = [
      bigScript,
      {
        steps: [{ tool: "src_edit", input: { path: "src/App.tsx", old: "Hi", new: "Hi there" } }],
        reply: "Said more.",
      },
    ];
    const agent = new FakeAgent(() => scripts.shift()!);
    const { core, events, take } = await withTake(dir, agent);
    const kept = await core.keep(take);
    // A take made on the kept code shows.
    const { run } = await core.ask({ message: "Say more", context: pageContext() });
    await idle(core);
    const second = `${run}-1`;
    expect(core.state().shown).toBe(second);
    // The undo puts back the code before the keep: the new take no longer fits.
    await core.undo(kept.change);
    expect(staleOf(core, second)).toEqual(["src/App.tsx"]);
    expect(core.state().shown).toBe("");
    expect(shownTrail(events).at(-1)).toBe("original stale");
  });
});

describe("Ask again", () => {
  it("starts a new run with the take's asks, on the files on disk", async () => {
    const dir = app();
    const hello = "export const App = () => <h1>Hello</h1>;\n";
    const scripts: Script[] = [
      bigScript,
      {
        steps: [{ tool: "src_edit", input: { path: "src/App.tsx", old: "Hi", new: "Hi there" } }],
        reply: "Said more.",
      },
      {
        // This edit fits only the new code on disk, not the stale take.
        steps: [{ tool: "src_edit", input: { path: "src/App.tsx", old: "<h1>Hello</h1>", new: "<h1>Hello!</h1>" } }],
        reply: "Again.",
      },
    ];
    const agent = new FakeAgent(() => scripts.shift()!);
    const { core, take } = await withTake(dir, agent);
    // A refinement of the take: its asks are the take's and its base's.
    const { run: run2 } = await core.ask({ message: "Say more", context: pageContext() });
    await idle(core);
    const refined = `${run2}-1`;
    expect(core.take(refined)?.base).toBe(take);

    writeApp(dir, "src/App.tsx", hello);
    await core.diskChanged(["src/App.tsx"]);
    expect(staleOf(core, refined)).toEqual(["src/App.tsx"]);

    const { run: run3 } = await core.again(refined);
    await idle(core);
    const s = core.state();
    const asked = s.entries.find((e) => e.id === run3 && e.who === "person");
    expect(asked?.text).toBe("Do these asks, in order:\n\n1. Make the title big\n\n2. Say more");
    expect(agent.calls[2]?.ask.baseNo).toBeUndefined();
    expect(agent.calls[2]?.context.selection[0]?.src).toBe("src/App.tsx:1:27");
    // The new take starts from the disk: its before is the new code.
    const again = core.take(`${run3}-1`);
    expect(again?.files).toEqual([
      { path: "src/App.tsx", before: hello, after: "export const App = () => <h1>Hello!</h1>;\n" },
    ]);
    expect(staleOf(core, `${run3}-1`)).toBeUndefined();
    // The stale take stays open, as it was.
    expect(s.takes.find((t) => t.id === refined)?.state).toBe("open");
    await expect(core.again("nope")).rejects.toMatchObject({ code: "not_found" });
  });

  it("uses the one ask as it is", async () => {
    const dir = app();
    const scripts: Script[] = [bigScript, { steps: [], reply: "Nothing." }];
    const agent = new FakeAgent(() => scripts.shift()!);
    const { core, take } = await withTake(dir, agent);
    await core.again(take);
    await idle(core);
    expect(agent.calls[1]?.ask.message).toBe("Make the title big");
  });
});

describe("a reset", () => {
  it("leaves nothing to serve after a restart", async () => {
    const dir = app();
    const first = await withTake(dir);
    await first.close();
    // What `npm run reset` does: the source back to git, and .onsite/ gone.
    writeApp(dir, "src/App.tsx", ORIG);
    rmSync(path.join(dir, ".onsite"), { recursive: true, force: true });

    const { core } = await open(dir, new FakeAgent(bigScript));
    expect(core.state()).toMatchObject({ shown: "", takes: [], entries: [] });
    expect(core.shownFiles().size).toBe(0);
  });
});
