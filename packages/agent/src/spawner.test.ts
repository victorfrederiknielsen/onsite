import { closeSync, openSync } from "node:fs";
import type { SpawnedProcess } from "@anthropic-ai/claude-agent-sdk";
import { afterAll, describe, expect, it } from "vitest";
import { explainSpawnError, processSpawner, type Spawner, startSpawner } from "./spawner.ts";

/** Collects a process's stdout and waits for its exit. */
function finish(p: SpawnedProcess): Promise<{ out: string; code: number | null; signal: NodeJS.Signals | null }> {
  let out = "";
  p.stdout.on("data", (d: Buffer) => {
    out += d.toString();
  });
  return new Promise((resolve) => p.once("exit", (code, signal) => resolve({ out, code, signal })));
}

const node = (code: string) => ({
  command: process.execPath,
  args: ["-e", code],
  env: { ...process.env },
  signal: new AbortController().signal,
});

describe("the helper that starts Claude Code", () => {
  const spawner = startSpawner() as Spawner;

  it("starts a process, passes its input and output, and reports its exit", async () => {
    expect(spawner.alive()).toBe(true);
    const p = spawner.spawn(
      node(
        `let s="";process.stdin.on("data",d=>s+=d);process.stdin.on("end",()=>{process.stdout.write(s.toUpperCase());process.exit(3)})`,
      ),
    );
    const done = finish(p);
    p.stdin.write("hello ");
    p.stdin.end("onsite");
    const r = await done;
    expect(r).toEqual({ out: "HELLO ONSITE", code: 3, signal: null });
    expect(p.exitCode).toBe(3);
  });

  it("passes input that fills the IPC channel, and loses none of it", async () => {
    const p = spawner.spawn(
      node(
        `let n=0;process.stdin.on("data",d=>n+=d.length);process.stdin.on("end",()=>process.stdout.write(String(n)))`,
      ),
    );
    const done = finish(p);
    let failed: Error | undefined;
    p.stdin.on("error", (e) => {
      failed = e;
    });
    const big = "x".repeat(1024 * 1024);
    for (let i = 0; i < 5; i++) p.stdin.write(big);
    p.stdin.end("!");
    const r = await done;
    expect(failed).toBeUndefined();
    expect(r.out).toBe(String(5 * 1024 * 1024 + 1));
  });

  it("stops a process on kill", async () => {
    const p = spawner.spawn(node("setInterval(() => {}, 1000)"));
    const done = finish(p);
    await new Promise((r) => setTimeout(r, 100));
    expect(p.kill("SIGTERM")).toBe(true);
    const r = await done;
    expect(r.signal).toBe("SIGTERM");
    expect(p.killed).toBe(true);
  });

  it("reports a process that cannot start as an error, then an exit", async () => {
    const p = spawner.spawn({ ...node(""), command: "/no/such/onsite-command", args: [] });
    const error = new Promise<Error>((r) => p.once("error", r));
    const done = finish(p);
    expect(((await error) as { code?: string }).code).toBe("ENOENT");
    expect((await done).code).toBeNull();
  });

  it("starts a process while this process has over 10,000 files open", async () => {
    // macOS refuses to start a child process from Node past about 10,000
    // open files (spawn EBADF). The helper started before they opened.
    const fds: number[] = [];
    try {
      for (let i = 0; i < 12_000; i++) fds.push(openSync(process.execPath, "r"));
    } catch {
      // A lower limit on open files: the helper must work with as many as there are.
    }
    try {
      const p = spawner.spawn(node(`process.stdout.write("ok")`));
      expect(await finish(p)).toEqual({ out: "ok", code: 0, signal: null });
    } finally {
      for (const fd of fds) closeSync(fd);
    }
  });

  it("is one helper for the process", () => {
    const a = processSpawner();
    expect(a).not.toBeNull();
    expect(processSpawner()).toBe(a);
  });

  afterAll(() => {
    // The helpers end with this process; nothing to close.
  });
});

describe("the error of a run whose process cannot start", () => {
  it("says what to do for too many open files", () => {
    const ebadf = Object.assign(new Error("spawn EBADF"), { code: "EBADF" });
    expect(explainSpawnError(ebadf).message).toContain("too many files open");
    expect(explainSpawnError(new Error("Error: spawn EBADF")).message).toContain("vite-plugin-checker");
  });

  it("leaves other errors as they are", () => {
    const e = new Error("Not logged in");
    expect(explainSpawnError(e)).toBe(e);
  });
});
