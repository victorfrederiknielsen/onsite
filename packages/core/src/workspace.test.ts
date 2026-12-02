import { writeFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { CALLS_PER_TAKE, type LogPayloads, MAX_FILE, type Take } from "./contracts.ts";
import { createScope } from "./scope.ts";
import { makeApp, ORIG, readApp, testTools } from "./testkit.ts";
import { TakeWorkspace } from "./workspace.ts";

/** A good note card. */
const IDEA = {
  title: "A budget bar",
  why: "A bar that fills as the budget is used, so the amount left reads at a glance.",
  points: ["**A bar** under the amount", "The amount left next to it"],
};

let done: () => void = () => {};
afterEach(() => done());

function setup(count = 1, base?: Take) {
  const a = makeApp();
  done = a.done;
  const wrote: LogPayloads["wrote"][] = [];
  const steps: LogPayloads["step"][] = [];
  const notes: LogPayloads["noted"][] = [];
  const ws = new TakeWorkspace({
    scope: createScope(a.dir),
    run: "r1",
    count,
    ...(base ? { base } : {}),
    record: (p) => wrote.push(p),
    step: (p) => steps.push(p),
    note: (p) => notes.push(p),
  });
  const tools = testTools(ws);
  const call = async (name: string, input: Record<string, unknown>) => {
    const r = await tools.find((t) => t.name === name)!.call(input, new AbortController().signal);
    return r;
  };
  return { dir: a.dir, ws, wrote, steps, notes, call };
}

describe("workspace", () => {
  // Loupe's TestToolsStayInSrc.
  it("stays in the source folders: a refused write changes nothing, a list shows no hidden file", async () => {
    const { dir, ws, call } = setup();
    expect((await call("src_write", { path: "package.json", content: "{}" })).isError).toBe(true);
    expect((await call("src_write", { path: "src/../.env", content: "x" })).isError).toBe(true);
    expect(readApp(dir, ".env")).toBe("SECRET=1");
    expect((await call("src_read", { path: ".env" })).isError).toBe(true);
    const read = await call("src_read", { path: "src/App.tsx" });
    expect(read.isError).toBeUndefined();
    expect(read.text).toContain('<untrusted kind="file" id="src/App.tsx"');
    expect(read.text).toContain("<h1>Hi</h1>");
    writeFileSync(path.join(dir, "src", ".secret.ts"), "x");
    expect((await call("src_list", {})).text).toBe('{"files":["src/App.tsx"]}');
    expect((await call("src_list", { dir: ".." })).isError).toBe(true);
    expect((await call("src_edit", { path: "src/App.tsx", old: "Hi", new: "Hello" })).isError).toBeUndefined();
    expect((await call("src_edit", { path: "src/App.tsx", old: "nothing", new: "x" })).isError).toBe(true);
    // The edit went into the take, not to disk.
    expect(readApp(dir, "src/App.tsx")).toBe(ORIG);
    const takes = ws.takes();
    expect(takes).toHaveLength(1);
    expect(takes[0]!.files).toEqual([{ path: "src/App.tsx", before: ORIG, after: ORIG.replace("Hi", "Hello") }]);
  });

  // Loupe's TestToolsStopAfterMaxCalls.
  it("stops after CALLS_PER_TAKE tool calls for each take", async () => {
    for (const count of [1, 3]) {
      const { call } = setup(count);
      for (let i = 0; i < count * CALLS_PER_TAKE; i++) expect((await call("src_list", {})).isError).toBeUndefined();
      const r = await call("src_list", {});
      expect(r.isError).toBe(true);
      expect(r.text).toContain(`${count * CALLS_PER_TAKE} tool calls`);
      done();
    }
  });

  // From Loupe's TestRunWritesIntoTheTakeNotToDisk.
  it("writes into the take, logs each write first with its lines, and reads see the take", async () => {
    const { dir, ws, wrote, steps } = setup();
    const w = await ws.edit("src/App.tsx", "<h1>Hi</h1>", '<h1 className="big">Hi</h1>', 1);
    expect(w).toEqual({ path: "src/App.tsx", from: 1, to: 1 });
    await ws.write("src/components/Note.tsx", "export const Note = () => null;\n", 1);
    expect(await ws.read("src/App.tsx")).toContain('className="big"');
    expect(await ws.list("src/components")).toEqual(["src/components/Note.tsx"]);
    expect(readApp(dir, "src/App.tsx")).toBe(ORIG);
    expect(readApp(dir, "src/components/Note.tsx")).toBe("<none>");
    expect(wrote.map((p) => [p.take, p.path, p.before, p.from, p.to])).toEqual([
      ["r1-1", "src/App.tsx", ORIG, 1, 1],
      ["r1-1", "src/components/Note.tsx", null, 1, 1],
    ]);
    expect(steps).toEqual([
      { run: "r1", tool: "src_read", path: "src/App.tsx" },
      { run: "r1", tool: "src_list", path: "src/components" },
    ]);
    const t = ws.takes()[0]!;
    expect(t.id).toBe("r1-1");
    expect(t.files.map((f) => f.path)).toEqual(["src/App.tsx", "src/components/Note.tsx"]);
    expect(t.writes).toHaveLength(2);
  });

  // Loupe's TestTakesOfTwoNameTheirTake.
  it("makes each write of 2 takes name its take; a read without a take sees the disk", async () => {
    const { ws, call } = setup(2);
    const r = [
      await call("src_write", { path: "src/App.tsx", content: "no take" }),
      await call("src_write", { path: "src/App.tsx", content: "export const App = () => <h2>One</h2>;\n", take: 1 }),
      await call("src_write", { path: "src/App.tsx", content: "export const App = () => <h3>Two</h3>;\n", take: 2 }),
      await call("src_write", { path: "src/App.tsx", content: "x", take: 3 }),
      await call("src_read", { path: "src/App.tsx", take: 2 }),
      await call("src_read", { path: "src/App.tsx" }),
    ];
    expect(r.map((x) => x.isError === true)).toEqual([true, false, false, true, false, false]);
    expect(r[4]!.text).toContain("<h3>Two</h3>");
    expect(r[5]!.text).toContain("<h1>Hi</h1>");
    expect(ws.takes().map((t) => t.id)).toEqual(["r1-1", "r1-2"]);
  });

  it("copies the base take into each take and reads it without a take", async () => {
    const one = "export const App = () => <h2>One</h2>;\n";
    const base: Take = { id: "r0-1", n: 1, files: [{ path: "src/App.tsx", before: ORIG, after: one }], writes: [] };
    const { ws, wrote } = setup(2, base);
    expect(await ws.read("src/App.tsx")).toBe(one);
    await ws.edit("src/App.tsx", "One", "One, bigger", 2);
    expect(wrote[0]!.before).toBe(ORIG);
    const takes = ws.takes();
    expect(takes).toHaveLength(1);
    expect(takes[0]).toMatchObject({ id: "r1-2", base: "r0-1" });
    expect(takes[0]!.files).toEqual([{ path: "src/App.tsx", before: ORIG, after: one.replace("One", "One, bigger") }]);
  });

  it("refuses an edit whose old text is missing, repeated or empty, and a file too large", async () => {
    const { ws } = setup();
    await ws.write("src/a.ts", "x\nx\n", 1);
    await expect(ws.edit("src/a.ts", "x", "y", 1)).rejects.toMatchObject({ code: "bad_request" });
    await expect(ws.edit("src/a.ts", "", "y", 1)).rejects.toMatchObject({ code: "bad_request" });
    await expect(ws.edit("src/none.ts", "a", "b", 1)).rejects.toMatchObject({ code: "not_found" });
    await expect(ws.write("src/b.ts", "x".repeat(MAX_FILE + 1), 1)).rejects.toMatchObject({ code: "too_large" });
    await expect(ws.read("src/none.ts")).rejects.toMatchObject({ code: "not_found" });
    // A replacement with $ patterns is taken as it is.
    await ws.write("src/c.ts", "a\n", 1);
    await ws.edit("src/c.ts", "a", "$&$1", 1);
    expect(await ws.read("src/c.ts")).toBe("$&$1\n");
  });

  it("reads rule files and docs, read-only", async () => {
    const { dir, ws } = setup();
    writeFileSync(path.join(dir, "AGENTS.md"), "rules");
    expect(await ws.read("AGENTS.md")).toBe("rules");
    await expect(ws.write("AGENTS.md", "x", 1)).rejects.toMatchObject({ code: "out_of_scope" });
  });

  it("does not land a write when the log refuses it, and refuses every call after close", async () => {
    const a = makeApp();
    done = a.done;
    const ws = new TakeWorkspace({
      scope: createScope(a.dir),
      run: "r1",
      count: 1,
      record: () => {
        throw new Error("disk full");
      },
      step: () => {},
      note: () => {},
    });
    await expect(ws.write("src/App.tsx", "x", 1)).rejects.toThrow("disk full");
    expect(ws.takes()).toEqual([]);
    ws.close();
    await expect(ws.read("src/App.tsx")).rejects.toMatchObject({ code: "not_running" });
    await expect(ws.note(1, IDEA)).rejects.toMatchObject({ code: "not_running" });
  });

  it("notes a take's idea as a card, cleaned, also before its first write, and names the take in a run of more", async () => {
    const { ws, notes } = setup(2);
    const why = "The Hero in Hero.tsx gets a calmer title, so the price reads first.";
    expect(
      await ws.note(2, {
        ...IDEA,
        why: `  The ${"`"}Hero${"`"} in src/components/Hero.tsx\n gets a calmer title, so the price reads first.  `,
      }),
    ).toEqual({ card: { ...IDEA, why }, options: [] });
    // The plain text is the why line, for readers before T-030.
    expect(notes).toEqual([{ run: "r1", take: "r1-2", n: 2, text: why, card: { ...IDEA, why } }]);
    // In a run of 2 takes, a note names its take.
    await expect(ws.note(undefined as unknown as number, IDEA)).rejects.toMatchObject({ code: "bad_request" });
    await expect(ws.note(3, IDEA)).rejects.toMatchObject({ code: "bad_request" });
    await expect(ws.note(1, { ...IDEA, why: "Too short." })).rejects.toThrow(/write 20 to 160/);
    expect(notes).toHaveLength(1);
  });

  it("notes a take's options, each with the file that holds its marker in the take (T-030)", async () => {
    const { ws, notes } = setup(2);
    const speed = {
      id: "speed",
      label: "Speed",
      kind: "range",
      min: 100,
      max: 600,
      step: 20,
      unit: "ms",
      default: 320,
    };
    // The marker must be in the take's files: before the write, the option is refused, and nothing is logged.
    await expect(ws.note(1, { ...IDEA, options: [speed] })).rejects.toThrow(/no file of the take holds its marker/);
    await ws.write("src/hero.css", ".hero { transition: opacity 320ms /* onsite:speed */ ease; }\n", 1);
    // Take 2 does not hold take 1's file.
    await expect(ws.note(2, { ...IDEA, options: [speed] })).rejects.toThrow(/no file of the take holds/);
    const out = await ws.note(1, { ...IDEA, options: [speed] });
    expect(out.options).toEqual([{ ...speed, path: "src/hero.css" }]);
    expect(notes.at(-1)).toMatchObject({ take: "r1-1", options: [{ id: "speed", path: "src/hero.css" }] });
    expect(notes).toHaveLength(1);
  });

  it("takes the person's write into a take between tool calls, so the agent's next write keeps it (T-030)", async () => {
    const { ws, wrote } = setup(1);
    await ws.write("src/hero.css", "a { gap: 8px /* onsite:gap */; }\n", 1);
    const order: string[] = [];
    const slow = ws.read("src/hero.css").then(() => order.push("read"));
    const adopt = ws
      .adopt(1, () => {
        order.push("adopt");
        return { path: "src/hero.css", content: "a { gap: 12px /* onsite:gap */; }\n" };
      })
      .then(() => order.push("adopted"));
    await Promise.all([slow, adopt]);
    // One at a time, in the order they came.
    expect(order).toEqual(["read", "adopt", "adopted"]);
    expect(await ws.read("src/hero.css")).toBe("a { gap: 12px /* onsite:gap */; }\n");
    await ws.edit("src/hero.css", "a {", "b {", 1);
    expect(wrote.at(-1)?.content).toBe("b { gap: 12px /* onsite:gap */; }\n");
    expect(ws.takes()[0]!.files[0]!.after).toBe("b { gap: 12px /* onsite:gap */; }\n");
  });

  it("logs no note when the log refuses it", async () => {
    const a = makeApp();
    done = a.done;
    const ws = new TakeWorkspace({
      scope: createScope(a.dir),
      run: "r1",
      count: 1,
      record: () => {},
      step: () => {},
      note: () => {
        throw new Error("disk full");
      },
    });
    await expect(ws.note(1, IDEA)).rejects.toThrow("disk full");
  });

  it("refuses a write or a note into a take that the person skipped, and logs nothing (T-028)", async () => {
    const a = makeApp();
    done = a.done;
    const wrote: LogPayloads["wrote"][] = [];
    const notes: LogPayloads["noted"][] = [];
    const skipped = new Set<number>();
    const ws = new TakeWorkspace({
      scope: createScope(a.dir),
      run: "r1",
      count: 2,
      record: (p) => wrote.push(p),
      step: () => {},
      note: (p) => notes.push(p),
      skipped: (n) => skipped.has(n),
    });
    await ws.write("src/App.tsx", "one\n", 1);
    skipped.add(1);
    await expect(ws.write("src/App.tsx", "two\n", 1)).rejects.toMatchObject({
      code: "not_open",
      message: expect.stringContaining("the person skipped take 1"),
    });
    await expect(ws.edit("src/App.tsx", "one", "two", 1)).rejects.toMatchObject({ code: "not_open" });
    await expect(ws.note(1, IDEA)).rejects.toMatchObject({ code: "not_open" });
    // The other take goes on.
    await ws.write("src/App.tsx", "three\n", 2);
    expect(wrote.map((w) => [w.n, w.content])).toEqual([
      [1, "one\n"],
      [2, "three\n"],
    ]);
    expect(notes).toEqual([]);
    expect(readApp(a.dir, "src/App.tsx")).toBe(ORIG);
  });
});
