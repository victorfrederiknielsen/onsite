// Starts Claude Code for each run from a small helper process.
//
// A big dev server can hold over 10,000 open files: a type checker's watch
// mode, such as vite-plugin-checker, keeps one open for each source file.
// Past about 10,000 open files, macOS cannot start a child process from
// Node, and the run fails with "spawn EBADF". So the helper starts with the
// first agent, while the dev server still has few files open, and starts
// each run's Claude Code from there. The run's input and output pass over
// the helper's IPC channel.
//
// There is one helper for each process. A dev server restart makes its new
// server in the same process, when many files may be open already, so the
// helper stays for the life of the process. It never keeps the process
// alive, and it ends when the process ends.

import { type ChildProcess, spawn } from "node:child_process";
import { EventEmitter } from "node:events";
import { PassThrough, Writable } from "node:stream";
import type { SpawnedProcess, SpawnOptions } from "@anthropic-ai/claude-agent-sdk";

/** The helper's code. It runs with `node -e`, so it is CommonJS and needs no file of its own. */
const HELPER = `
const { spawn } = require("node:child_process");
const kids = new Map();
const send = (m) => { if (process.connected) process.send(m); };
const fail = (id, e) => send({ t: "error", id, code: e && e.code, message: String((e && e.message) || e) });
process.on("message", (m) => {
  if (m.t === "spawn") {
    let c;
    try {
      c = spawn(m.command, m.args, { cwd: m.cwd, env: m.env, stdio: ["pipe", "pipe", "pipe"], windowsHide: true });
    } catch (e) {
      fail(m.id, e);
      return;
    }
    kids.set(m.id, c);
    c.on("error", (e) => fail(m.id, e));
    c.stdin.on("error", () => {});
    c.stdout.on("data", (d) => send({ t: "out", id: m.id, d }));
    c.stderr.on("data", (d) => send({ t: "err", id: m.id, d }));
    c.on("close", (code, signal) => {
      kids.delete(m.id);
      send({ t: "exit", id: m.id, code, signal });
    });
    return;
  }
  const c = kids.get(m.id);
  if (!c) return;
  if (m.t === "in") c.stdin.write(Buffer.from(m.d));
  else if (m.t === "end") c.stdin.end();
  else if (m.t === "kill") c.kill(m.signal);
});
process.on("disconnect", () => {
  for (const c of kids.values()) c.kill("SIGTERM");
  process.exit(0);
});
`;

/** A message from the helper. */
type FromHelper =
  | { t: "out"; id: number; d: Uint8Array }
  | { t: "err"; id: number; d: Uint8Array }
  | { t: "exit"; id: number; code: number | null; signal: NodeJS.Signals | null }
  | { t: "error"; id: number; code?: string; message: string };

/**
 * Sends a message to the helper. It returns false when the helper is gone.
 * `done` runs once the message is sent, with an error when it cannot be.
 */
type Send = (m: object, done?: (e: Error | null) => void) => boolean;

/** The most stderr that a process keeps, for the error of a failed run. */
const STDERR_TAIL = 4000;

/** One Claude Code process that the helper started, as the SDK sees it. */
class HelperProcess extends EventEmitter implements SpawnedProcess {
  readonly stdin: Writable;
  readonly stdout = new PassThrough();
  /** The end of what the process wrote to stderr. */
  stderrTail = "";
  killed = false;
  exitCode: number | null = null;
  signalCode: NodeJS.Signals | null = null;
  private done = false;
  private readonly id: number;
  private readonly send: Send;

  constructor(id: number, send: Send) {
    super();
    this.id = id;
    this.send = send;
    this.stdin = new Writable({
      // The write ends when the message is sent, not when it is queued. A big
      // message, such as a prompt with the page's screenshots, fills the IPC
      // channel: the next writes then wait, and nothing is lost.
      write: (chunk: Buffer, _enc, cb) => {
        this.send({ t: "in", id, d: chunk }, (e) => cb(e ? new Error("The Onsite helper process is gone.") : null));
      },
      final: (cb) => {
        this.send({ t: "end", id });
        cb();
      },
    });
  }

  kill(signal: NodeJS.Signals): boolean {
    if (this.done) return false;
    this.killed = true;
    return this.send({ t: "kill", id: this.id, signal });
  }

  /** Takes a message from the helper for this process. */
  take(m: FromHelper) {
    if (this.done) return;
    if (m.t === "out") this.stdout.write(Buffer.from(m.d));
    else if (m.t === "err") this.stderrTail = (this.stderrTail + Buffer.from(m.d).toString()).slice(-STDERR_TAIL);
    else if (m.t === "exit") this.end(m.code, m.signal);
    else {
      const e = Object.assign(new Error(m.message), m.code ? { code: m.code } : {});
      this.emit("error", e);
      this.end(null, null);
    }
  }

  /** Ends the process: its output closes, and the SDK hears that it exited. */
  end(code: number | null, signal: NodeJS.Signals | null) {
    if (this.done) return;
    this.done = true;
    this.exitCode = code;
    this.signalCode = signal;
    this.stdout.end();
    this.emit("exit", code, signal);
  }
}

/** Starts Claude Code processes through the helper. */
export interface Spawner {
  /** Starts a process: the SDK's `spawnClaudeCodeProcess`. */
  spawn(options: SpawnOptions): SpawnedProcess;
  /** False once the helper has ended. */
  alive(): boolean;
}

/**
 * Starts the helper. Returns null when it cannot start, for example when
 * the process already has too many files open: the SDK then starts Claude
 * Code itself, as without the helper.
 */
export function startSpawner(): Spawner | null {
  let helper: ChildProcess;
  try {
    helper = spawn(process.execPath, ["-e", HELPER], {
      stdio: ["ignore", "ignore", "inherit", "ipc"],
      serialization: "advanced",
      windowsHide: true,
    });
  } catch {
    return null;
  }
  const procs = new Map<number, HelperProcess>();
  let next = 1;
  let alive = true;
  const gone = () => {
    alive = false;
    for (const p of procs.values()) p.end(null, "SIGTERM");
    procs.clear();
  };
  helper.on("error", gone);
  helper.on("exit", gone);
  helper.on("message", (m: FromHelper) => {
    const p = procs.get(m.id);
    if (!p) return;
    p.take(m);
    if (m.t === "exit" || m.t === "error") procs.delete(m.id);
  });
  // The helper never keeps the dev server running.
  helper.unref();
  (helper.channel as { unref?: () => void } | undefined)?.unref?.();

  // helper.send returns false also when its queue is long, and it still sends
  // the message then. Only a helper that is gone makes a send fail.
  const send: Send = (m, done) => {
    const gone = () => {
      done?.(new Error("The Onsite helper process is gone."));
      return false;
    };
    if (!alive || !helper.connected) return gone();
    try {
      helper.send(m, (e) => done?.(e ?? null));
      return true;
    } catch {
      return gone();
    }
  };

  return {
    alive: () => alive && helper.connected,
    spawn(o: SpawnOptions): SpawnedProcess {
      const id = next++;
      const p = new HelperProcess(id, send);
      procs.set(id, p);
      // The SDK aborts this signal after its own grace period: then the process must end.
      o.signal?.addEventListener("abort", () => p.kill("SIGTERM"), { once: true });
      if (!send({ t: "spawn", id, command: o.command, args: o.args, cwd: o.cwd, env: o.env })) {
        procs.delete(id);
        queueMicrotask(() => p.take({ t: "error", id, message: "The Onsite helper process is gone." }));
      }
      return p;
    },
  };
}

const KEY = Symbol.for("onsite.spawner");

/**
 * The helper of this process, started on the first call. Returns null when
 * the helper cannot start. A helper that has died is started again.
 */
export function processSpawner(): Spawner | null {
  // On globalThis, so two copies of this module share one helper.
  const g = globalThis as { [KEY]?: Spawner | null };
  const held = g[KEY];
  if (held?.alive()) return held;
  const spawner = startSpawner();
  g[KEY] = spawner;
  return spawner;
}

/**
 * The error of a run whose Claude Code process could not start, in words
 * that say what to do. Other errors come back as they are.
 */
export function explainSpawnError(e: Error): Error {
  const code = (e as { code?: unknown }).code;
  if (code === "EBADF" || code === "EMFILE" || /spawn (EBADF|EMFILE)/.test(e.message)) {
    return new Error(
      "Onsite could not start the agent: this dev server has too many files open. " +
        "A type checker in watch mode, such as vite-plugin-checker, often holds one for each source file. " +
        "Turn it off while you use Onsite, then restart the dev server.",
    );
  }
  return e;
}
