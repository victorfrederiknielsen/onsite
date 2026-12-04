import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { io, writeAtomic } from "./atomic.ts";
import { TMP_MARK } from "./contracts.ts";
import { Log } from "./log.ts";
import { makeApp, ORIG, readApp } from "./testkit.ts";

let done: () => void = () => {};
afterEach(() => done());

function app() {
  const a = makeApp();
  done = a.done;
  return a.dir;
}

describe("log", () => {
  it("appends one event per line and reads them back", () => {
    const dir = app();
    const file = path.join(dir, ".onsite", "log.jsonl");
    const now = () => new Date("2026-11-28T12:00:00Z");
    const a = Log.open(file, now);
    expect(a.fresh).toBe(true);
    expect(a.log.append("shown", { take: "" }).seq).toBe(1);
    expect(a.log.append("resolved", { id: "m1", resolved: true }).seq).toBe(2);
    a.log.close();
    const lines = readFileSync(file, "utf8").split("\n");
    expect(lines).toHaveLength(3);
    expect(JSON.parse(lines[0]!)).toEqual({
      seq: 1,
      at: "2026-11-28T12:00:00.000Z",
      type: "shown",
      payload: { take: "" },
    });
    const b = Log.open(file, now);
    expect(b.fresh).toBe(false);
    expect(b.events.map((e) => e.seq)).toEqual([1, 2]);
    expect(b.log.append("shown", { take: "x" }).seq).toBe(3);
    b.log.close();
  });

  it("reads back an option move after a restart, also as the last line", () => {
    const dir = app();
    const file = path.join(dir, ".onsite", "log.jsonl");
    const a = Log.open(file);
    a.log.append("shown", { take: "" });
    a.log.append("tuned", { take: "t1", option: "speed", value: 320, path: "src/App.tsx", content: "x" });
    a.log.close();
    const b = Log.open(file);
    expect(b.events.map((e) => e.type)).toEqual(["shown", "tuned"]);
    b.log.close();
    expect(readFileSync(file, "utf8").trim().split("\n")).toHaveLength(2);
  });

  it("drops a torn last line, cuts it from the file, and appends after it", () => {
    const dir = app();
    const file = path.join(dir, ".onsite", "log.jsonl");
    const a = Log.open(file);
    a.log.append("shown", { take: "" });
    a.log.close();
    const good = readFileSync(file, "utf8");
    writeFileSync(file, `${good}{"seq":2,"at":"2026-11-28T12:00:00.000Z","type":"sho`);
    const b = Log.open(file);
    expect(b.events).toHaveLength(1);
    expect(readFileSync(file, "utf8")).toBe(good);
    b.log.append("shown", { take: "y" });
    b.log.close();
    const c = Log.open(file);
    expect(c.events.map((e) => [e.seq, e.type])).toEqual([
      [1, "shown"],
      [2, "shown"],
    ]);
    c.log.close();
  });

  it("drops a bad last line that has a newline, and skips a bad line in the middle", () => {
    const dir = app();
    const file = path.join(dir, ".onsite", "log.jsonl");
    const ev = (seq: number) => JSON.stringify({ seq, at: "x", type: "shown", payload: { take: "" } });
    mkdirSync(path.dirname(file), { recursive: true });
    const warn = console.warn;
    const warned: string[] = [];
    console.warn = (m: string) => warned.push(m);
    try {
      writeFileSync(file, `${ev(1)}\nnot json\n${ev(2)}\n{"seq":3\n`);
      const a = Log.open(file);
      expect(a.events.map((e) => e.seq)).toEqual([1, 2]);
      expect(warned).toHaveLength(1);
      expect(readFileSync(file, "utf8")).toBe(`${ev(1)}\nnot json\n${ev(2)}\n`);
      a.log.close();
    } finally {
      console.warn = warn;
    }
  });
});

describe("writeAtomic", () => {
  it("keeps the old file whole when the rename never happens, and leaves no temporary file", async () => {
    const dir = app();
    const abs = path.join(dir, "src", "App.tsx");
    const rename = io.rename;
    io.rename = async () => {
      throw new Error("crash before the rename");
    };
    try {
      await expect(writeAtomic(abs, "new")).rejects.toThrow("crash before the rename");
    } finally {
      io.rename = rename;
    }
    expect(readApp(dir, "src/App.tsx")).toBe(ORIG);
    expect(readdirSync(path.join(dir, "src")).filter((n) => n.includes(TMP_MARK))).toEqual([]);
  });

  it("writes a new file in a new folder, replaces a file, and deletes for null", async () => {
    const dir = app();
    await writeAtomic(path.join(dir, "src", "new", "N.tsx"), "n");
    expect(readApp(dir, "src/new/N.tsx")).toBe("n");
    await writeAtomic(path.join(dir, "src", "App.tsx"), "x");
    expect(readApp(dir, "src/App.tsx")).toBe("x");
    await writeAtomic(path.join(dir, "src", "App.tsx"), null);
    expect(readApp(dir, "src/App.tsx")).toBe("<none>");
    expect(readdirSync(path.join(dir, "src")).filter((n) => n.includes(TMP_MARK))).toEqual([]);
  });
});
