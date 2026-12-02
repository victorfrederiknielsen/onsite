// The file tools of one run. Port of Loupe's Workspace in
// internal/inapp/tools.go. Writes go into takes in memory, each logged
// before it lands; reads see the take, then the base take, then the disk.

import { readFile } from "node:fs/promises";
import {
  CALLS_PER_TAKE,
  type LogPayloads,
  MAX_FILE,
  MAX_TAKES,
  type NoteCard,
  type NoteInput,
  type RunId,
  type Scope,
  type Take,
  type TakeOption,
  type Workspace,
  type Write,
} from "./contracts.ts";
import { OnsiteError } from "./errors.ts";
import { changedLines } from "./export/diff.ts";
import { cleanCard } from "./note.ts";
import { cleanOptions } from "./options.ts";
import { cleanPath } from "./scope.ts";

export interface WorkspaceOptions {
  scope: Scope;
  run: RunId;
  /** The number of takes, 1 to MAX_TAKES. */
  count: number;
  /** The take that each take starts from: an ask sent while a take shows refines it. */
  base?: Take;
  /** Logs a write before it lands. When it throws, the write does not land. */
  record: (p: LogPayloads["wrote"]) => void;
  /** Logs a read or a list. */
  step: (p: LogPayloads["step"]) => void;
  /** Logs a take's note (T-024). When it throws, the note is not logged. */
  note: (p: LogPayloads["noted"]) => void;
  /**
   * True when the person skipped take n while the run works (T-028). A
   * write or a note into that take is refused. Unset: no take is skipped.
   */
  skipped?: (n: number) => boolean;
}

/** The refusal of a write or a note into a take that the person skipped while the run works (T-028). */
export const skippedTake = (n: number) =>
  `the person skipped take ${n}; do not write into it or note it again. Go on with the other takes.`;

/** The take ID of take n of a run. */
export const takeId = (run: RunId, n: number) => `${run}-${n}`;

/** Reads a file; null when it does not exist. */
export async function readOpt(abs: string): Promise<string | null> {
  try {
    return await readFile(abs, "utf8");
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw e;
  }
}

/** The workspace of one run. It is safe to read the takes while the run works. */
export class TakeWorkspace implements Workspace {
  readonly run: RunId;
  readonly count: number;
  private readonly opts: WorkspaceOptions;
  /** Clean path -> the file on disk when the run (or its base take) first touched it. */
  private readonly disk = new Map<string, string | null>();
  /** Clean path -> the base take's version. */
  private readonly base = new Map<string, string>();
  /** Take n-1: clean path -> the take's version. */
  private readonly files: Array<Map<string, string>>;
  private readonly writes: Write[][];
  private readonly order: string[] = [];
  private calls = 0;
  private closed = false;
  private queue: Promise<unknown> = Promise.resolve();

  constructor(opts: WorkspaceOptions) {
    this.opts = opts;
    this.run = opts.run;
    this.count = Math.max(1, Math.min(opts.count, MAX_TAKES));
    this.files = Array.from({ length: this.count }, () => new Map<string, string>());
    this.writes = Array.from({ length: this.count }, () => []);
    for (const f of opts.base?.files ?? []) {
      if (f.after === null) continue;
      this.disk.set(f.path, f.before);
      this.base.set(f.path, f.after);
      this.order.push(f.path);
      for (const t of this.files) t.set(f.path, f.after);
    }
  }

  /** Ends the workspace: every later call is refused. The core calls it when the run ends. */
  close(): void {
    this.closed = true;
  }

  /** Runs one tool call at a time, and counts it. */
  private call<T>(fn: () => Promise<T>): Promise<T> {
    const next = this.queue.then(() => {
      if (this.closed) throw new OnsiteError("not_running", "this run has ended; stop and reply");
      this.calls++;
      const most = this.count * CALLS_PER_TAKE;
      if (this.calls > most) {
        throw new OnsiteError("bad_request", `this run has used its ${most} tool calls; stop and reply`);
      }
      return fn();
    });
    this.queue = next.catch(() => {});
    return next;
  }

  private takeNo(take: number | undefined, write: boolean): number {
    if (take === undefined) {
      if (write) {
        if (this.count === 1) return 1;
        throw new OnsiteError("bad_request", `name the take to write into: take 1 to ${this.count}`);
      }
      // With one take, a read shows the take's version in any case (Loupe).
      return this.count === 1 ? 1 : 0;
    }
    if (!Number.isInteger(take) || take < 1 || take > this.count) {
      throw new OnsiteError("bad_request", `take must be 1 to ${this.count}`);
    }
    return take;
  }

  /** The file as take n sees it: the take's version, else the base take's, else the disk's; null when it does not exist. n 0 is the file before any take. */
  private async current(clean: string, abs: string, n: number): Promise<string | null> {
    if (n >= 1) {
      const c = this.files[n - 1]!.get(clean);
      if (c !== undefined) return c;
    }
    const b = this.base.get(clean);
    if (b !== undefined) return b;
    return readOpt(abs);
  }

  list(dir: string): Promise<string[]> {
    return this.call(async () => {
      const files = new Set(await this.opts.scope.list(dir));
      const c = dir === "" ? "." : cleanPath(dir);
      // The files that a take adds are part of the app as the takes see it.
      for (const p of this.order) {
        if ((c === "." || p.startsWith(`${c}/`)) && this.opts.scope.src.some((s) => p.startsWith(`${s}/`)))
          files.add(p);
      }
      const name = c === "." && this.opts.scope.src.length === 1 ? this.opts.scope.src[0]! : c;
      this.opts.step({ run: this.run, tool: "src_list", path: name });
      return [...files].sort();
    });
  }

  read(path: string, take?: number): Promise<string> {
    return this.call(async () => {
      const n = this.takeNo(take, false);
      const abs = this.opts.scope.readable(path);
      const clean = cleanPath(path);
      const cur = await this.current(clean, abs, n);
      if (cur === null) throw new OnsiteError("not_found", `no such file: ${clean}`);
      this.opts.step({ run: this.run, tool: "src_read", path: clean });
      return cur;
    });
  }

  write(path: string, content: string, take: number): Promise<Write> {
    return this.call(async () => {
      if (typeof content !== "string") throw new OnsiteError("bad_request", "content is missing");
      return this.land(path, this.takeNo(take, true), () => content);
    });
  }

  edit(path: string, old: string, replacement: string, take: number): Promise<Write> {
    return this.call(async () => {
      if (typeof old !== "string" || old === "") throw new OnsiteError("bad_request", "old is empty");
      if (typeof replacement !== "string") throw new OnsiteError("bad_request", "new is missing");
      return this.land(path, this.takeNo(take, true), (cur, clean) => {
        if (cur === null) throw new OnsiteError("not_found", `no such file: ${clean}`);
        const at = cur.indexOf(old);
        if (at < 0) throw new OnsiteError("bad_request", `old does not occur in ${clean}; read the file again`);
        if (cur.indexOf(old, at + 1) >= 0) {
          throw new OnsiteError("bad_request", `old occurs more than once in ${clean}; give more context`);
        }
        return cur.slice(0, at) + replacement + cur.slice(at + old.length);
      });
    });
  }

  /**
   * Notes take n's idea as a card, with its options (T-030). A take with
   * no write yet may get its note: the agent may note a take before or
   * between its writes, and the note applies once the take exists. A take
   * that never gets a write never shows, so its note never shows either.
   * An option needs its marker in the take's files, so a note with options
   * comes after the writes.
   */
  note(take: number, input: NoteInput): Promise<{ card: NoteCard; options: TakeOption[] }> {
    return this.call(async () => {
      const n = this.takeNo(take, true);
      this.open(n);
      const card = cleanCard(input);
      const options = cleanOptions(input.options, this.filesOf(n));
      const p: LogPayloads["noted"] = { run: this.run, take: takeId(this.run, n), n, text: card.why, card };
      if (options.length > 0) p.options = options;
      this.opts.note(p);
      return { card, options };
    });
  }

  /** The files of take n as it sees them now, in the order the run first touched them; none for a deleted file. */
  private filesOf(n: number): Array<{ path: string; content: string }> {
    const out: Array<{ path: string; content: string }> = [];
    for (const p of this.order) {
      const c = this.files[n - 1]!.get(p) ?? this.base.get(p);
      if (c !== undefined) out.push({ path: p, content: c });
    }
    return out;
  }

  /**
   * The person moved an option of take n (T-030): `write` logs the new
   * file and returns it, and the take holds it from now on. It runs
   * between the agent's tool calls, so a later write of the agent starts
   * from the person's value. It counts as no tool call, and it runs after
   * the run's end too.
   */
  adopt(n: number, write: () => { path: string; content: string }): Promise<void> {
    const next = this.queue.then(() => {
      const w = write();
      if (n >= 1 && n <= this.count) this.files[n - 1]!.set(w.path, w.content);
    });
    this.queue = next.catch(() => {});
    return next;
  }

  /** Refuses a call into take n when the person skipped it (T-028). */
  private open(n: number): void {
    if (this.opts.skipped?.(n)) throw new OnsiteError("not_open", skippedTake(n));
  }

  /** Writes one file into take n: logs it first, then lands it. */
  private async land(path: string, n: number, next: (cur: string | null, clean: string) => string): Promise<Write> {
    this.open(n);
    const abs = this.opts.scope.writable(path);
    const clean = cleanPath(path);
    const cur = await this.current(clean, abs, n);
    const out = next(cur, clean);
    if (Buffer.byteLength(out, "utf8") > MAX_FILE) {
      throw new OnsiteError("too_large", `the new file is larger than ${MAX_FILE / 1024} KB`);
    }
    const known = this.disk.has(clean);
    const before = known ? this.disk.get(clean)! : await readOpt(abs);
    const lines = changedLines(cur ?? "", out);
    this.opts.record({
      run: this.run,
      take: takeId(this.run, n),
      n,
      path: clean,
      before,
      content: out,
      from: lines.from,
      to: lines.to,
    });
    if (!known) {
      this.disk.set(clean, before);
      this.order.push(clean);
    }
    this.files[n - 1]!.set(clean, out);
    const w: Write = { path: clean, ...lines };
    this.writes[n - 1]!.push(w);
    return { ...w };
  }

  /**
   * Each take that the agent wrote into, with its files in the order the
   * run first touched them. A file that is the same as on disk is left
   * out. The log folds to the same takes.
   */
  takes(): Take[] {
    const out: Take[] = [];
    for (let i = 0; i < this.count; i++) {
      if (this.writes[i]!.length === 0) continue;
      const t: Take = {
        id: takeId(this.run, i + 1),
        n: i + 1,
        files: [],
        writes: this.writes[i]!.map((w) => ({ ...w })),
      };
      if (this.opts.base) t.base = this.opts.base.id;
      for (const p of this.order) {
        const c = this.files[i]!.get(p);
        if (c === undefined || c === this.disk.get(p)) continue;
        t.files.push({ path: p, before: this.disk.get(p) ?? null, after: c });
      }
      out.push(t);
    }
    return out;
  }
}
