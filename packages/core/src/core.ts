// The core: the Onsite server's brain in the dev server's process. It
// holds the log and its fold, runs the agent, and keeps, skips and undoes
// takes.

import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { writeAtomic } from "./atomic.ts";
import type {
  AgentAsk,
  AgentEvent,
  AgentLook,
  AgentResult,
  AskRequest,
  AskResponse,
  ChangeResponse,
  CommentResponse,
  CommentView,
  CoreEvent,
  CoreOptions,
  DesignBase,
  DiffQuery,
  DiffResponse,
  ExportRequest,
  ExportResponse,
  FileChange,
  InfoResponse,
  LiveStep,
  LogPayloads,
  LogType,
  LookId,
  OnsiteCore,
  OptionResponse,
  PageContext,
  ResolveRequest,
  RunId,
  ShowChanges,
  Take,
  TakeId,
  Tool,
  Workspace,
} from "./contracts.ts";
import {
  DEFAULT_RUNS_AT_ONCE,
  LOOK_WAIT_MS,
  MAX_QUEUE,
  MAX_RUNNING,
  MAX_TAKES,
  TIME_PER_TAKE_MS,
} from "./contracts.ts";
import { OnsiteError } from "./errors.ts";
import { buildChanges, buildDiff } from "./export/changes.ts";
import { changedLines, fileStat } from "./export/diff.ts";
import { buildExport } from "./export/export.ts";
import { askTitle, Fold, parseStamp, STOPPED_REASON, takeReady } from "./fold.ts";
import { Log } from "./log.ts";
import {
  type CheckedLook,
  checkLook,
  HIDDEN,
  LOOK_FILE,
  LOOK_STOPPED,
  type Looker,
  lookImages,
  lookText,
  missedLook,
  NO_ANSWER,
  NO_PAGE,
  type Showing,
  saveLook,
} from "./looks.ts";
import { checkValue, stripMarks, writeOption } from "./options.ts";
import { readPrefs, writePrefs } from "./prefs.ts";
import { deletePreset, listPresets, savePreset } from "./presets.ts";
import { createScope } from "./scope.ts";
import { discoverSkills, type FoundSkill, type SkillReader, skillReader } from "./skills.ts";
import { readOpt, TakeWorkspace, takeId } from "./workspace.ts";

/** createCore's options: the contract's, plus the plugin's facts and some for tests. */
export interface CreateCoreOptions extends CoreOptions {
  /**
   * Builds the agent's tools over one run's workspace. The core also passes
   * the reader of the run's turned-on skills, for the skill_read tool, and
   * the run's looker, for the page_look tool.
   */
  makeTools: (ws: Workspace, skills?: SkillReader, looker?: Looker) => Tool[];
  /**
   * How many pages can answer a look now: the plugin counts the dev
   * server's WebSocket clients. With none, a look misses at once, and the
   * run starts without a look. Unset: the core takes no look and the agent
   * gets no page_look tool.
   */
  pages?: () => number;
  /** For tests: how long a look waits for a page, in milliseconds. Default LOOK_WAIT_MS. */
  lookWaitMs?: number;
  /** The @useonsite/vite version, for info(). Default "0.0.0". */
  version?: string;
  /** The plugin's `model` option, for info(). The plugin also gives it to the agent itself. */
  model?: string;
  /**
   * The packages of a design base that the app's package.json lists
   *. The plugin reads package.json; the core asks once per run
   * with a base. Unset: no package counts as installed.
   */
  designPackages?: (base: DesignBase) => Promise<string[]> | string[];
  /** For tests: the developer's home folder, where ~/.claude/skills is. Default os.homedir(). */
  home?: string;
  /** For tests: the longest a run takes, in milliseconds. Default: TIME_PER_TAKE_MS for each take of the ask. */
  runTimeoutMs?: number;
  /** For tests: how long an agent may take to end after a stop or a timeout before the core ends the run. Default 5000. */
  stopGraceMs?: number;
}

/** The longest message of an ask, in characters. */
const MAX_MESSAGE = 4000;
/** The most selected elements of an ask. */
const MAX_SELECTION = 12;
/** The longest comment, in characters. */
const MAX_COMMENT = 4000;
/** The shortest time between two text events of a run, in milliseconds. */
const TEXT_EVERY_MS = 50;

type ShownReason = Extract<CoreEvent, { type: "shown" }>["reason"];

/** The reason of an ask that the person canceled while it waited in the queue. */
export const CANCELED_REASON = "You canceled this ask before it started.";
/** The reason of an ask that waited in the queue when Onsite closed. */
export const CLOSED_REASON = "Onsite closed before this ask started.";

/** An ask that waits in the queue for a free run. It is in the log already. */
interface Waiting {
  run: RunId;
  /** The ask of the run. A run of an ask whose run works waits until that run ends. */
  ask: RunId;
  req: AskRequest;
  count: number;
  comments: CommentView[];
  /**
   * The take that the ask builds on: a take of a run that has ended, or a
   * take of the run's own ask. It stays open until the ask starts, and the
   * run reads its files when it starts.
   */
  baseId?: TakeId;
}

/** A look that waits for a page to answer. */
interface PendingLook {
  run: RunId;
  /** The stamps that the look asked the page to draw close up. */
  stamps: string[];
  /** The pages that could answer when the look went out. */
  pages: number;
  /** The tabs that answered that they are hidden. */
  skips: number;
  /** Ends the wait: with the checked pictures, or with why there are none. */
  end(r: { look?: CheckedLook; missed?: string }): void;
}

/** A run that works now. */
interface Active {
  run: RunId;
  /** The ask of the run. */
  ask: RunId;
  ctrl: AbortController;
  ws?: TakeWorkspace;
  /** The person pressed Stop. */
  stopped: boolean;
  /** The run reached its time limit, after this many milliseconds. 0 while it has not. */
  timedOut: number;
  /** The person showed a take of this run's ask, or the original for it, since the ask. */
  personShowed: boolean;
  /** The core showed this run's take 1 after its first write. */
  autoShown: boolean;
  /** The reply so far. */
  live: string;
  /** What the run does now, between two logged steps (LiveReply.step). */
  step?: LiveStep;
  /** When the agent last sent an event: data came from the model, or a tool call works. */
  dataAt?: number;
  /** When the last text event went out, and the timer of the next one. */
  textAt: number;
  textTimer?: NodeJS.Timeout;
  ended: boolean;
  done: Promise<void>;
}

/** A time limit in words: "30 minutes", "1 minute", or "2 seconds" when it is under a minute (tests). */
export function duration(ms: number): string {
  if (ms < 60_000) {
    const s = Math.max(1, Math.round(ms / 1000));
    return `${s} second${s === 1 ? "" : "s"}`;
  }
  const m = Math.round(ms / 60_000);
  return `${m} minute${m === 1 ? "" : "s"}`;
}

function bad(message: string): never {
  throw new OnsiteError("bad_request", message);
}

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

/** The runs at once from the prefs: 1 to MAX_RUNNING, else the default. */
function runsAtOnceOf(v: unknown): number {
  return typeof v === "number" && Number.isInteger(v) && v >= 1 && v <= MAX_RUNNING ? v : DEFAULT_RUNS_AT_ONCE;
}

function checkContext(v: unknown, what: string): PageContext {
  if (!isObject(v) || !Array.isArray(v.selection) || !isObject(v.page)) bad(`${what} needs a page context`);
  if (v.selection.length > MAX_SELECTION) bad(`select at most ${MAX_SELECTION} elements`);
  for (const s of v.selection)
    if (!isObject(s) || typeof s.src !== "string") bad("each selected element needs its src");
  return v as unknown as PageContext;
}

/**
 * Makes the core of one app. It opens and folds the log, and recovers
 * what a crash left: a run with no outcome fails, and a keep or an undo
 * with no end is finished from the log.
 */
export async function createCore(opts: CreateCoreOptions): Promise<OnsiteCore> {
  const now = opts.now ?? (() => new Date());
  const scope = createScope(opts.root, opts.src ?? ["src"]);
  const root = scope.root;
  const onsiteDir = path.join(root, ".onsite");
  const logPath = opts.logPath ?? path.join(onsiteDir, "log.jsonl");
  const grace = opts.stopGraceMs ?? 5000;
  const home = opts.home ?? homedir();

  /** The skills of the project and of the developer, with their toggles from the prefs. */
  async function findSkills(): Promise<FoundSkill[]> {
    return discoverSkills({ root, home, prefs: (await readPrefs(onsiteDir)).skills });
  }

  /** The base's packages that the app lists. A failed read counts as none installed; it never fails the run. */
  async function designPackages(base: DesignBase): Promise<string[]> {
    try {
      const found = await opts.designPackages?.(base);
      return Array.isArray(found) ? found.filter((p) => typeof p === "string") : [];
    } catch {
      return [];
    }
  }

  const opened = Log.open(logPath, now);
  const log = opened.log;
  if (opened.fresh) ensureGitignore(root);
  const fold = new Fold(opened.events);
  const listeners = new Set<(e: CoreEvent) => void>();
  let lastShown = fold.shown();
  let lastShowing = fold.showing();
  /** The runs that work now, by run, in the order they started. */
  const active = new Map<RunId, Active>();
  /** The most runs that work at once, from the prefs. */
  let runsAtOnce = runsAtOnceOf((await readPrefs(onsiteDir)).runsAtOnce);
  /**
   * When a run's take shows (Prefs.showChanges), from the prefs. A run reads
   * it at its first write, so a change applies to the runs that have not
   * shown their take yet.
   */
  let showChanges: ShowChanges = (await readPrefs(onsiteDir)).showChanges ?? "live";
  /** The keeps that stopped a run and are not done yet: the queue waits for them. */
  let holding = 0;
  /** The asks that wait for a free run, first in, first out. */
  const waiting: Waiting[] = [];
  let closed = false;
  let queue: Promise<unknown> = Promise.resolve();
  let shownCache: { seq: number; files: ReadonlyMap<string, string> } | undefined;
  /** The paths of each open take whose disk version is not the take's `before`. */
  let stale = new Map<TakeId, string[]>();
  /** The looks that wait for a page to answer. */
  const looking = new Map<LookId, PendingLook>();
  const looksDir = path.join(onsiteDir, "looks");

  function emit(e: CoreEvent): void {
    for (const l of [...listeners]) {
      try {
        l(e);
      } catch (err) {
        console.error("Onsite: a core listener failed:", err);
      }
    }
  }

  /** The runs that work now and have not ended, in the order they started. */
  const workingRuns = (): Active[] => [...active.values()].filter((a) => !a.ended);
  /** The run, when it works now. */
  const workingRun = (run: RunId | undefined): Active | undefined => {
    const a = run === undefined ? undefined : active.get(run);
    return a && !a.ended ? a : undefined;
  };
  /** The run of an ask that works now, if any. */
  const workingInAsk = (ask: RunId): Active | undefined => workingRuns().find((a) => a.ask === ask);

  /** The reply so far of a working run, with what it does now. */
  function liveOf(a: Active): { run: RunId; text: string; step?: LiveStep; dataAt?: string } {
    return {
      run: a.run,
      text: a.live,
      ...(a.step ? { step: a.step } : {}),
      ...(a.dataAt !== undefined ? { dataAt: new Date(a.dataAt).toISOString() } : {}),
    };
  }

  function state() {
    return fold.state(
      workingRuns().map((a) => liveOf(a)),
      waiting.map((w) => w.run),
      stale,
    );
  }

  /**
   * The shown takes that serve these files, in ask order. A file's take is
   * the newest shown take that holds it; an older take that holds it too is
   * covered and serves nothing. A file that no shown take holds adds
   * none.
   */
  function servers(files: readonly string[]): TakeId[] {
    const showing = fold.showing();
    const holds = (t: TakeId, file: string) => (fold.take(t)?.take.files ?? []).some((f) => f.path === file);
    const found = new Set<TakeId>();
    for (const file of files) {
      const t = file === "" ? undefined : showing.findLast((x) => holds(x, file));
      if (t) found.add(t);
    }
    return showing.filter((t) => found.has(t));
  }

  /** Logs one event, folds it, and tells the listeners: state, then shown when what the app shows changed. */
  function append<T extends LogType>(type: T, payload: LogPayloads[T], reason: ShownReason = "show"): void {
    fold.apply(log.append(type, payload));
    emit({ type: "state", state: state() });
    const shown = fold.shown();
    const showing = fold.showing();
    if (shown !== lastShown || showing.join(" ") !== lastShowing.join(" ")) {
      const prev = lastShown;
      const before = lastShowing;
      lastShown = shown;
      lastShowing = showing;
      emit({ type: "shown", take: shown, prev, showing, before, reason });
    }
  }

  /** Runs fn after every earlier call of serial has ended. */
  function serial<T>(fn: () => Promise<T>): Promise<T> {
    const next = queue.then(() => {
      if (closed) throw new OnsiteError("internal", "Onsite has closed");
      return fn();
    });
    queue = next.catch(() => {});
    return next;
  }

  function newId(prefix: string): string {
    for (;;) {
      const id = prefix + randomBytes(4).toString("hex");
      if (
        !fold.ask(id) &&
        !fold.change(id) &&
        !fold.commentView(id) &&
        !fold.unfinished().some((c) => c.id === id) &&
        !fold.look(id) &&
        !looking.has(id)
      ) {
        return id;
      }
    }
  }

  /**
   * Finishes each keep or undo that started and did not end, from the log:
   * a file that is as before gets its new contents; a file changed by hand
   * meanwhile is left as it is and named in the note. A disk error leaves
   * the change unfinished for the next request.
   */
  async function settle(): Promise<void> {
    const todo = fold.unfinished();
    for (const c of todo) {
      const moved: string[] = [];
      if (c.files.length > 0) emit({ type: "writing", change: c.id, files: c.files.map((f) => f.path) });
      try {
        await finishFiles(c, moved);
      } finally {
        if (c.files.length > 0) emit({ type: "written", change: c.id });
      }
      const done: LogPayloads["changed"] = { id: c.id };
      if (moved.length > 0) {
        done.note = `Onsite finished this ${c.kind} after an interruption, except ${moved.join(", ")}: changed by hand meanwhile, so left as it is.`;
      }
      append("changed", done, c.kind);
    }
    if (todo.length > 0) await checkStale(new Set(todo.flatMap((c) => c.files.map((f) => f.path))));
  }

  /** Writes the files of an unfinished change that are as before; notes the ones changed by hand in moved. */
  async function finishFiles(c: LogPayloads["changing"], moved: string[]): Promise<void> {
    for (const f of c.files) {
      let abs: string;
      let cur: string | null;
      try {
        abs = scope.writable(f.path);
        cur = await readOpt(abs);
      } catch {
        moved.push(f.path);
        continue;
      }
      if (cur === f.after) continue;
      if (cur === f.before) {
        try {
          await writeAtomic(abs, f.after);
        } catch (e) {
          throw new OnsiteError(
            "internal",
            `Onsite could not finish a ${c.kind}: ${f.path}: ${(e as Error).message}. It tries again on the next request.`,
          );
        }
      } else {
        moved.push(f.path);
      }
    }
  }

  /** The files of a take whose disk version is not the take's `before`. A file that cannot be read counts as moved. */
  async function movedFiles(t: Take): Promise<string[]> {
    const out: string[] = [];
    for (const f of t.files) {
      let cur: string | null;
      try {
        cur = await readOpt(scope.writable(f.path));
      } catch {
        out.push(f.path);
        continue;
      }
      if (cur !== f.before) out.push(f.path);
    }
    return out;
  }

  /** The root-relative paths that the open takes hold. */
  function heldFiles(): Set<string> {
    const out = new Set<string>();
    for (const v of fold.takeViews()) {
      if (v.state !== "open") continue;
      for (const f of fold.take(v.id)?.take.files ?? []) out.add(f.path);
    }
    return out;
  }

  /**
   * Reads the disk for every open take and notes the stale ones.
   * When a shown take is stale, its ask shows the original: at start
   * (changed undefined) always, later only when one of the changed paths
   * is the take's. So a person who chose to show a stale take keeps it
   * until a file of it changes again. The other asks keep what they show.
   * The state goes out when it changed.
   */
  async function checkStale(changed?: ReadonlySet<string>): Promise<void> {
    const next = new Map<TakeId, string[]>();
    for (const v of fold.takeViews()) {
      if (v.state !== "open") continue;
      const t = fold.take(v.id)?.take;
      const moved = t ? await movedFiles(t) : [];
      if (moved.length > 0) next.set(v.id, moved);
    }
    const before = JSON.stringify([...stale]);
    stale = next;
    const hits = fold
      .showing()
      .filter(
        (id) =>
          next.has(id) && (changed === undefined || (fold.take(id)?.take.files ?? []).some((f) => changed.has(f.path))),
      );
    for (const id of hits) append("shown", { take: "", run: fold.askOf(id) }, "stale");
    if (hits.length === 0 && JSON.stringify([...next]) !== before) emit({ type: "state", state: state() });
  }

  // Recovery at start. No listener exists yet.
  for (const run of fold.open()) append("failed", { id: run, reason: STOPPED_REASON });
  await settle();
  // Before the plugin serves anything: a shown take whose files moved on
  // disk while Onsite was off is never served, also not for one frame.
  await checkStale();
  lastShown = fold.shown();
  lastShowing = fold.showing();

  function openTake(id: unknown): Take {
    if (typeof id !== "string" || id === "") bad("name a take");
    const t = fold.take(id);
    if (!t) throw new OnsiteError("not_found", `no take with the id ${id}`);
    if (t.state !== "open") throw new OnsiteError("not_open", `this take is ${t.state}`);
    return t.take;
  }

  /**
   * The files that the working runs have read or written so far. A keep, a
   * skip or an undo waits for them: a run reads the disk, and must see
   * one version of each file. Other files stay free while the runs work.
   */
  function inUse(): Set<string> {
    const out = new Set<string>();
    for (const a of workingRuns()) {
      for (const st of fold.stepsOf(a.run)) if (st.tool !== "src_list" && st.path) out.add(st.path);
      for (const t of a.ws?.takes() ?? []) for (const f of t.files) out.add(f.path);
    }
    return out;
  }

  /** Refuses a change of a take that an ask in the queue builds on. */
  function notQueuedOn(what: string, take: TakeId): void {
    if (waiting.some((w) => w.baseId === take)) {
      throw new OnsiteError("busy", `an ask in the queue builds on this take; ${what} after it starts, or cancel it`);
    }
  }

  /**
   * Refuses a change of a take of a working run, or of a file that a
   * working run uses. A keep or a skip of a ready take of a working run
   * does not come here.
   */
  function notInUse(what: string, paths: string[], take?: Take): void {
    if (take && workingRun(fold.take(take.id)?.view.of)) {
      throw new OnsiteError("busy", "the agent still writes this take; wait until it is done, or stop the run");
    }
    // A take that a run or a waiting ask builds on stays open until that run ends.
    if (take && workingRuns().some((a) => fold.ask(a.run)?.base === take.id)) {
      throw new OnsiteError("busy", `the run that works builds on this take; ${what} after it ends`);
    }
    if (take) notQueuedOn(what, take.id);
    const used = inUse();
    const hit = paths.find((p) => used.has(p));
    if (hit) throw new OnsiteError("busy", `the run that works uses ${hit}; ${what} after it ends`);
  }

  /** The working run of a take, when the take is a ready take of it. */
  function readyIn(id: unknown): Active | undefined {
    const v = typeof id === "string" ? fold.take(id)?.view : undefined;
    const a = workingRun(v?.of);
    return a && v && v.state === "open" && takeReady(v, [a.run]) ? a : undefined;
  }

  /**
   * A keep of a ready take of a working run stops that run first, and
   * waits for its end. The next ask in the queue waits
   * until the caller calls release, so it reads the kept files. Returns
   * false when the take is not a ready take of a working run.
   */
  async function stopFor(id: unknown): Promise<boolean> {
    const a = readyIn(id);
    if (!a) return false;
    holding++;
    a.stopped = true;
    a.ctrl.abort();
    await a.done;
    return true;
  }

  /** Lets the next ask in the queue start after a keep that stopped a run. */
  function release(): void {
    holding--;
    queueMicrotask(startNext);
  }

  /**
   * The ready take that a run's ask shows after the person skipped `after`
   * while the run works: the run's next one by number, else its first one. A
   * stale take never. Undefined when none is ready.
   */
  function nextReady(run: RunId, after: number): TakeId | undefined {
    const ready = fold
      .takeViews()
      .filter((v) => v.of === run && v.state === "open" && takeReady(v, [run]) && !stale.has(v.id))
      .sort((x, y) => x.no - y.no);
    return (ready.find((v) => v.no > after) ?? ready[0])?.id;
  }

  /** Writes a planned change, write-ahead: changing, then each file, then changed. */
  async function apply(p: LogPayloads["changing"], beforeWrites?: () => void): Promise<ChangeResponse> {
    append("changing", p);
    // The plugin sends the files that land in one HMR round.
    const writes = p.files.length > 0;
    if (writes) emit({ type: "writing", change: p.id, files: p.files.map((f) => f.path) });
    try {
      beforeWrites?.();
      for (const f of p.files) {
        try {
          await writeAtomic(scope.writable(f.path), f.after);
        } catch (e) {
          throw new OnsiteError(
            "internal",
            `Onsite could not write ${f.path}: ${(e as Error).message}. It finishes the ${p.kind} on the next request.`,
          );
        }
      }
      append("changed", { id: p.id }, p.kind);
      // The files on disk changed: an open take made on the old code is stale now.
      await checkStale(new Set(p.files.map((f) => f.path)));
    } finally {
      if (writes) emit({ type: "written", change: p.id });
    }
    return { change: p.id, files: p.files.map(fileStat) };
  }

  // ─── Looks ──────────────────────────────────────────────────────────

  /** Which take of a run's ask the page shows now. Each ask shows one of its takes. */
  function showingOf(a: Active): Showing {
    const t = fold.shownOf(a.ask);
    const v = t ? fold.take(t)?.view : undefined;
    return v ? { take: v.no, version: v.version } : { original: true };
  }

  /**
   * Asks the page for a look and waits for the first tab that answers, at
   * most LOOK_WAIT_MS. It saves the pictures and logs `looked`. A look of
   * the run's start with no page open gives undefined and logs nothing;
   * every other look that gets no picture logs why and gives the agent a
   * text that says so. It never fails the run.
   */
  async function takeLook(a: Active, by: "start" | "tool", signal: AbortSignal): Promise<AgentLook | undefined> {
    const id = newId("l");
    const pages = Math.max(0, Math.floor(opts.pages?.() ?? 0));
    const logMissed = (missed: string) => {
      if (!a.ended && !closed)
        append("looked", { run: a.run, look: id, by, shots: [], take: fold.shownOf(a.ask), missed });
    };
    if (pages === 0) {
      if (by === "start") return undefined;
      logMissed(NO_PAGE);
      return missedLook(id, NO_PAGE, showingOf(a));
    }
    const stamps = (fold.ask(a.run)?.context.selection ?? [])
      .map((s) => s.src)
      .filter((s): s is string => typeof s === "string" && s !== "");
    const got = await new Promise<{ look?: CheckedLook; missed?: string }>((resolve) => {
      let timer: NodeJS.Timeout | undefined;
      const onAbort = () => end({ missed: LOOK_STOPPED });
      const end = (r: { look?: CheckedLook; missed?: string }) => {
        if (!looking.has(id)) return;
        looking.delete(id);
        clearTimeout(timer);
        signal.removeEventListener("abort", onAbort);
        resolve(r);
      };
      looking.set(id, { run: a.run, stamps, pages, skips: 0, end });
      timer = setTimeout(() => end({ missed: NO_ANSWER }), opts.lookWaitMs ?? LOOK_WAIT_MS);
      if (signal.aborted) onAbort();
      else signal.addEventListener("abort", onAbort, { once: true });
      if (looking.has(id)) emit({ type: "look", id, run: a.run, stamps });
    });
    const showing = showingOf(a);
    if (!got.look) {
      const why = got.missed ?? NO_ANSWER;
      if (why !== LOOK_STOPPED) logMissed(why);
      return missedLook(id, why, showing);
    }
    let shots: LogPayloads["looked"]["shots"];
    try {
      shots = await saveLook(looksDir, id, got.look);
    } catch (e) {
      const why = `Onsite could not save the pictures: ${(e as Error).message}.`;
      logMissed(why);
      return missedLook(id, why, showing);
    }
    if (a.ended || closed) return missedLook(id, LOOK_STOPPED, showing);
    const p: LogPayloads["looked"] = { run: a.run, look: id, by, shots, take: fold.shownOf(a.ask) };
    if (got.look.viewport) p.viewport = got.look.viewport;
    if (got.look.notDrawn.length > 0) p.notDrawn = got.look.notDrawn;
    append("looked", p);
    return { id, text: lookText(got.look, showing), images: lookImages(got.look) };
  }

  /** The looker of a run, for the page_look tool: one look per call, while the run works. */
  function lookerOf(a: Active): Looker {
    return {
      async look(signal) {
        if (a.ended) return { text: "This run has ended.", isError: true };
        const l = (await takeLook(a, "tool", signal))!;
        return l.images.length > 0 ? { text: l.text, images: l.images } : { text: l.text };
      },
    };
  }

  // ─── Runs ───────────────────────────────────────────────────────────

  function startRun(
    run: RunId,
    ask: RunId,
    req: AskRequest,
    count: number,
    baseId: TakeId | undefined,
    comments: CommentView[],
  ): Active {
    // The base take as it is when the run starts: a waiting ask reads it now.
    const base = baseId ? fold.take(baseId)?.take : undefined;
    const a: Active = {
      run,
      ask,
      ctrl: new AbortController(),
      stopped: false,
      timedOut: 0,
      personShowed: false,
      autoShown: false,
      live: "",
      textAt: 0,
      ended: false,
      done: Promise.resolve(),
    };
    active.set(run, a);
    a.done = work(a, req, count, base, comments).catch((err) => {
      console.error("Onsite: a run failed in the core:", err);
    });
    return a;
  }

  async function work(a: Active, req: AskRequest, count: number, base: Take | undefined, comments: CommentView[]) {
    const ws = new TakeWorkspace({
      scope,
      run: a.run,
      count,
      ...(base ? { base } : {}),
      record: (p) => {
        if (a.ended) throw new OnsiteError("not_running", "this run has ended");
        // The call landed: the step that the log shows now replaces the live one.
        a.step = undefined;
        append("wrote", p);
        emit({ type: "wrote", take: p.take, path: p.path, from: p.from, to: p.to });
        // The first write into take 1 shows it, so each next write lands in
        // the page as it happens; not when the person showed a take of this
        // run's ask, or its original, meanwhile. Other asks keep what they show.
        // With Show changes "end", the run's end shows it (showFirstTake).
        if (p.n === 1 && !a.autoShown && !a.personShowed && showChanges === "live") {
          a.autoShown = true;
          append("shown", { take: p.take, run: a.ask }, "run");
        }
      },
      step: (p) => {
        if (a.ended) return;
        a.step = undefined;
        append("step", p);
      },
      note: (p) => {
        if (a.ended) throw new OnsiteError("not_running", "this run has ended");
        append("noted", p);
      },
      // The person skipped a ready take while the run works. An undo
      // of the skip opens it again, so the log decides, not a flag.
      skipped: (n) => fold.take(takeId(a.run, n))?.state === "skipped",
    });
    a.ws = ws;

    let outcome: { res?: AgentResult; err?: unknown; late?: boolean };
    let timer: NodeJS.Timeout | undefined;
    let graceTimer: NodeJS.Timeout | undefined;
    try {
      const files = req.context.selection.map((s) => parseStamp(s.src).file).filter((f) => f !== "");
      const prefs = await readPrefs(onsiteDir);
      // A skills folder that cannot be read leaves the run without skills; it never fails the run.
      const skills = (await findSkills().catch(() => [])).filter((s) => s.info.enabled);
      const ask: AgentAsk = {
        run: a.run,
        message: req.message.trim() === "" ? "Show me different takes on what I selected." : req.message,
        count,
        comments,
        rules: await scope.rulesFor(files),
        src: scope.src,
        skills: skills.map((s) => s.info),
      };
      if (prefs.model) ask.model = prefs.model;
      // The design base as the ask logged it, so a queued ask runs with the
      // base it was sent with. Off leaves the ask as before.
      const design = fold.ask(a.run)?.designBase;
      if (design) {
        ask.designBase = design;
        ask.designPackages = await designPackages(design);
      }
      const baseView = base ? fold.take(base.id)?.view : undefined;
      if (baseView) {
        ask.baseNo = baseView.no;
        // A refine in the take's own ask makes the line's next version.
        if (fold.askOf(baseView.id) === a.ask) {
          const line = fold.takeViews().filter((t) => t.line === baseView.line);
          ask.version = Math.max(...line.map((t) => t.version)) + 1;
        }
        if (baseView.note) ask.baseNote = baseView.note;
        if (baseView.card) ask.baseCard = baseView.card;
        if (baseView.options?.length) ask.baseOptions = baseView.options.map((o) => ({ ...o }));
      }
      // page_look only when the core can reach pages: the plugin tells it how many listen.
      const tools: Tool[] = opts.makeTools(ws, skillReader(skills), opts.pages ? lookerOf(a) : undefined);
      // Each take the ask wants adds TIME_PER_TAKE_MS to the run's limit.
      const limit = opts.runTimeoutMs ?? count * TIME_PER_TAKE_MS;
      timer = setTimeout(() => {
        a.timedOut = limit;
        a.ctrl.abort();
      }, limit);
      // The agent sees the page before its first step. With no page open,
      // the run starts at once, without a look.
      const look = await takeLook(a, "start", a.ctrl.signal);
      if (look) ask.look = look;
      // The agent sends the reply so far on every token, and what the run
      // does now. The core holds the newest of each and sends them at most
      // once per TEXT_EVERY_MS.
      const sendText = () => {
        a.textTimer = undefined;
        if (a.ended) return;
        a.textAt = Date.now();
        emit({ type: "text", ...liveOf(a) });
      };
      const onEvent = (e: AgentEvent) => {
        if (a.ended) return;
        a.dataAt = Date.now();
        if (e.type === "text") a.live = e.text;
        else if (e.type === "thinking")
          a.step = e.tokens ? { type: "thinking", tokens: e.tokens } : { type: "thinking" };
        else if (e.type === "tool")
          a.step = { type: "tool", tool: e.tool, ...(e.path ? { path: e.path } : {}), since: new Date().toISOString() };
        else if (e.type === "retrying")
          a.step = { type: "retrying", attempt: e.attempt, max: e.max, ...(e.status ? { status: e.status } : {}) };
        else if (e.type === "idle") a.step = undefined;
        else if (e.type === "writing") {
          // A call in a run of one take names no take: it is take 1.
          const n = e.take ?? (count === 1 ? 1 : undefined);
          a.step = {
            type: "writing",
            tool: e.tool,
            ...(e.path !== undefined ? { path: e.path } : {}),
            ...(n !== undefined ? { take: fold.takeNo(a.run, n) } : {}),
            chars: e.chars,
          };
        }
        const wait = a.textAt + TEXT_EVERY_MS - Date.now();
        if (wait <= 0) sendText();
        else a.textTimer ??= setTimeout(sendText, wait);
      };
      // After a stop or a timeout, the agent gets a short time to end; then
      // the core ends the run itself.
      const late = new Promise<{ late: true }>((resolve) => {
        const arm = () => {
          graceTimer = setTimeout(() => resolve({ late: true }), grace);
        };
        if (a.ctrl.signal.aborted) arm();
        else a.ctrl.signal.addEventListener("abort", arm, { once: true });
      });
      outcome = await Promise.race([
        opts.agent.run(ask, req.context, tools, onEvent, a.ctrl.signal).then(
          (res) => ({ res }),
          (err: unknown) => ({ err }),
        ),
        late,
      ]);
    } catch (err) {
      outcome = { err };
    } finally {
      clearTimeout(timer);
      clearTimeout(graceTimer);
    }
    finish(a, outcome);
  }

  function finish(a: Active, o: { res?: AgentResult; err?: unknown; late?: boolean }): void {
    a.ended = true;
    clearTimeout(a.textTimer);
    // A look of the run that still waits ends with the run.
    for (const l of [...looking.values()]) if (l.run === a.run) l.end({ missed: LOOK_STOPPED });
    a.ws?.close();
    const takes = a.ws?.takes() ?? [];
    const ids = takes.map((t) => t.id);
    if (active.get(a.run) === a) active.delete(a.run);
    if (closed) return;
    // The next ask in the queue starts once this run's outcome is in the log.
    queueMicrotask(startNext);
    // A take that refines a stale take carries its moved files: note them.
    serial(() => checkStale(new Set())).catch(() => {});
    const usage = o.res?.usage;
    // The agent's line on its last data, for a run that stopped: it helps to debug a stall.
    const last = o.res?.stopped && o.res.last ? o.res.last : "";
    if (a.timedOut) {
      const reason = `The run took longer than ${duration(a.timedOut)}.`;
      append("failed", { id: a.run, reason: last ? `${reason} ${last}` : reason });
      showBackAfterFailure(a);
    } else if (a.stopped || o.res?.stopped) {
      const reply = [(o.res?.reply ?? "").trim(), last].filter(Boolean).join("\n\n");
      const p: LogPayloads["took"] = { id: a.run, reply, takeIds: ids, stopped: true };
      if (usage) p.usage = usage;
      append("took", p);
      showFirstTake(a, ids);
    } else if (o.err !== undefined || !o.res) {
      const reason = o.err instanceof Error ? o.err.message : String(o.err ?? "the agent ended without a reply");
      append("failed", { id: a.run, reason: reason || "the agent failed" });
      showBackAfterFailure(a);
    } else {
      const p: LogPayloads["took"] = { id: a.run, reply: o.res.reply.trim(), takeIds: ids };
      if (usage) p.usage = usage;
      append("took", p);
      showFirstTake(a, ids);
    }
  }

  /** True when a new run may start: a run is free and no keep holds the queue. */
  const free = () => !closed && holding === 0 && workingRuns().length < runsAtOnce;

  /**
   * Starts the asks that wait, first in, first out, while runs are free
   * and no keep holds the queue. An ask whose run works waits until that
   * run ends; the asks after it may start before it.
   */
  function startNext(): void {
    let started = false;
    while (free()) {
      const i = waiting.findIndex((w) => !workingInAsk(w.ask));
      if (i < 0) break;
      const [next] = waiting.splice(i, 1);
      startRun(next!.run, next!.ask, next!.req, next!.count, next!.baseId, next!.comments);
      started = true;
    }
    if (started) emit({ type: "state", state: state() });
  }

  /**
   * When the run did not show take 1 at its first write (no write landed
   * in it, or Show changes is "end"), the run's end shows its first take;
   * never a stale one.
   */
  function showFirstTake(a: Active, ids: TakeId[]): void {
    if (a.autoShown || a.personShowed || ids.length === 0) return;
    if (fold.take(ids[0]!)?.state !== "open" || stale.has(ids[0]!)) return;
    append("shown", { take: ids[0]!, run: a.ask }, "run");
  }

  /**
   * A run that fails after its first write stops showing its take; its
   * takes stay open. A refine shows the version it started from again;
   * any other run shows the original. When the ask shows a take of an
   * earlier run, nothing changes.
   */
  function showBackAfterFailure(a: Active): void {
    const shown = fold.shownOf(a.ask);
    if (shown === "" || fold.take(shown)?.view.of !== a.run) return;
    const base = fold.ask(a.run)?.base;
    const back =
      base && fold.askOf(base) === a.ask && fold.take(base)?.state === "open" && !stale.has(base) ? base : "";
    append("shown", back ? { take: back, run: a.ask } : { take: "", run: a.ask }, "run");
  }

  /**
   * Logs an ask and starts its run, or puts it in the queue. Runs inside
   * serial. fromDisk starts from the files on disk, not from the shown take.
   */
  function submit(
    req: AskRequest & { context: PageContext },
    count: number,
    fromDisk: boolean,
    designBase: DesignBase | undefined,
  ): AskResponse {
    // The ask that the run continues; the person's ask() checked that the log has it.
    const parent = req.ask === undefined ? undefined : fold.askOfRun(req.ask);
    const run = newId("r");
    const ask = parent ?? run;
    // The ask waits when no run is free, when a run of its ask works or
    // waits, or when an ask that waits could start before it.
    const queued = !free() || Boolean(workingInAsk(ask)) || waiting.some((w) => w.ask === ask || !workingInAsk(w.ask));
    if (queued && waiting.length >= MAX_QUEUE) {
      throw new OnsiteError("busy", `${MAX_QUEUE} asks wait already; wait for one to start, or cancel one`);
    }
    // A run builds only on a take of a run that has ended: the working
    // runs' takes and those of waiting asks are not done yet. A run of an
    // ask may build on a take of its own ask: it waits until the ask's run ends.
    const unfinished = new Set([...workingRuns().map((a) => a.run), ...waiting.map((w) => w.run)]);
    const finished = (id: TakeId) => {
      const t = fold.take(id);
      return Boolean(t) && (!unfinished.has(t!.view.of) || fold.askOf(id) === parent);
    };
    const usable = (id: TakeId) => finished(id) && fold.take(id)?.state === "open";
    // In an ask that shows a take, the run refines that take: it makes one
    // take, the next version of it. Else an ask builds on the take it
    // names. Else, for a new ask, on the shown take that serves the
    // selected elements' files, the newest when they show takes of more
    // than one ask; when only unfinished runs serve them, it starts from
    // the disk. When no shown take serves them, on the take shown last.
    // The overlay picks by the same rule (overlay/src/base.ts).
    let wanted: TakeId | undefined;
    const showsInAsk = parent === undefined ? "" : fold.shownOf(parent);
    if (showsInAsk) {
      wanted = showsInAsk;
    } else if (!fromDisk) {
      const serving =
        req.base || parent !== undefined ? [] : servers(req.context.selection.map((s) => parseStamp(s.src).file));
      wanted =
        req.base ||
        (parent !== undefined ? undefined : serving.length > 0 ? serving.findLast(usable) : fold.shown() || undefined);
    }
    if (wanted && !fold.take(wanted)) throw new OnsiteError("not_found", `no take with the id ${wanted}`);
    // An ask that waits builds only on an open take: it must stay open until the ask starts.
    const baseId = wanted && (queued ? usable(wanted) : finished(wanted)) ? wanted : undefined;
    // A version is one take.
    const n = baseId && fold.askOf(baseId) === parent ? 1 : count;
    const comments: CommentView[] = [];
    for (const id of req.comments ?? []) {
      const c = fold.commentView(id);
      if (!c) throw new OnsiteError("not_found", `no comment with the id ${id}`);
      comments.push(c);
    }
    const p: LogPayloads["asked"] = {
      id: run,
      kind: n > 1 ? "takes" : "ask",
      message: req.message,
      count: n,
      context: req.context,
    };
    if (parent !== undefined) p.ask = parent;
    else p.title = askTitle(req.message, req.context.selection, req.title);
    if (baseId) p.base = baseId;
    if (comments.length > 0) p.comments = comments.map((c) => c.id);
    if (designBase) p.designBase = designBase;
    if (queued) {
      // In the queue before the log has it, so no state shows it working.
      waiting.push({ run, ask, req, count: n, comments, ...(baseId ? { baseId } : {}) });
      append("asked", p);
      queueMicrotask(startNext);
      return { run, queued: waiting.findIndex((w) => w.run === run) + 1 };
    }
    append("asked", p);
    startRun(run, ask, req, n, baseId, comments);
    return { run };
  }

  /** Writes an open take's files to disk. Runs inside serial. */
  async function keepTake(take: unknown): Promise<ChangeResponse> {
    const t = openTake(take);
    notInUse(
      "keep it",
      t.files.map((f) => f.path),
      t,
    );
    const plan: FileChange[] = [];
    for (const f of t.files) {
      const cur = await readOpt(scope.writable(f.path));
      if (cur !== f.before) {
        throw new OnsiteError("moved", `${f.path} changed on disk after this take was made`);
      }
      // The disk gets the chosen values without the options' markers.
      const after = f.after === null ? null : stripMarks(f.after);
      if (cur !== after) plan.push({ path: f.path, before: cur, after });
    }
    // The keep answers the ask of the kept take, and the asks of the
    // takes it refined: their other takes, of every line and version, go
    // aside. Other asks keep their takes; a take that holds a kept file
    // goes stale once the files land. The working runs' takes stay
    // open: the runs still write them.
    const asks = new Set<RunId>();
    const seen = new Set<TakeId>();
    for (let id: TakeId | undefined = t.id; id && !seen.has(id); id = fold.take(id)?.take.base) {
      seen.add(id);
      asks.add(fold.askOf(id));
    }
    const aside = fold
      .takeViews()
      .filter((v) => v.state === "open" && v.id !== t.id && asks.has(fold.askOf(v.id)) && !workingRun(v.of))
      .map((v) => v.id);
    const p: LogPayloads["changing"] = { id: newId("c"), kind: "keep", files: plan, takeId: t.id };
    if (aside.length > 0) p.aside = aside;
    const kept = fold.askOf(t.id);
    return apply(p, () => {
      // Stop serving the takes that the keep ends before any file
      // lands. The asks it refined first, as a plain switch to the
      // original; the kept take's ask last, with no HMR round when it
      // shows the kept take, since its files land on disk now.
      for (const r of [...asks].filter((r) => r !== kept)) {
        if (fold.shownOf(r) !== "") append("shown", { take: "", run: r }, "show");
      }
      const shown = fold.shownOf(kept);
      if (shown !== "") append("shown", { take: "", run: kept }, shown === t.id ? "keep" : "show");
    });
  }

  // ─── The core ───────────────────────────────────────────────────────

  const core: OnsiteCore = {
    scope,

    state,

    async ask(req) {
      if (!isObject(req)) bad("an ask needs a body");
      const count = req.count ?? 1;
      if (!Number.isInteger(count) || count < 1 || count > MAX_TAKES) bad(`count must be 1 to ${MAX_TAKES}`);
      if (typeof req.message !== "string" || req.message.length > MAX_MESSAGE) {
        bad(`a message of at most ${MAX_MESSAGE} characters`);
      }
      if (count === 1 && req.message.trim() === "") bad("an ask of one take needs a message");
      const context = checkContext(req.context, "an ask");
      if (
        req.comments !== undefined &&
        (!Array.isArray(req.comments) || req.comments.some((c) => typeof c !== "string"))
      ) {
        bad("comments must be a list of comment IDs");
      }
      if (req.base !== undefined && typeof req.base !== "string") bad("base must be a take ID");
      if (req.ask !== undefined && (typeof req.ask !== "string" || req.ask === "")) bad("ask must be an ask ID");
      if (req.title !== undefined && typeof req.title !== "string") bad("title must be text");
      return serial(async (): Promise<AskResponse> => {
        await settle();
        if (req.ask !== undefined && !fold.ask(req.ask))
          throw new OnsiteError("not_found", `no ask with the id ${req.ask}`);
        const prefs = await readPrefs(onsiteDir);
        runsAtOnce = runsAtOnceOf(prefs.runsAtOnce);
        return submit({ ...req, context }, count, false, prefs.designBase);
      });
    },

    async again(take) {
      return serial(async (): Promise<AskResponse> => {
        await settle();
        const t = openTake(take);
        // The asks that made the take, oldest first: its run's, and those of
        // the takes it refined.
        const runs: RunId[] = [];
        const seen = new Set<TakeId>();
        for (let id: TakeId | undefined = t.id; id && !seen.has(id); id = fold.take(id)?.take.base) {
          seen.add(id);
          const of = fold.take(id)?.view.of;
          if (of && !runs.includes(of)) runs.unshift(of);
        }
        const asks = runs.map((r) => fold.ask(r)?.message.trim() ?? "").filter((m) => m !== "");
        let message =
          asks.length === 0
            ? "Show me a different take on what I selected."
            : asks.length === 1
              ? asks[0]!
              : `Do these asks, in order:\n\n${asks.map((m, i) => `${i + 1}. ${m}`).join("\n\n")}`;
        if (message.length > MAX_MESSAGE) message = message.slice(0, MAX_MESSAGE);
        const context = fold.ask(fold.take(t.id)!.view.of)!.context;
        const prefs = await readPrefs(onsiteDir);
        runsAtOnce = runsAtOnceOf(prefs.runsAtOnce);
        return submit({ message, count: 1, context }, 1, true, prefs.designBase);
      });
    },

    async diskChanged(paths) {
      if (!Array.isArray(paths) || paths.some((p) => typeof p !== "string")) bad("paths must be a list of paths");
      // Most changes touch no take: those need no read and no wait.
      const held = heldFiles();
      if (!paths.some((p) => held.has(p))) return;
      return serial(() => checkStale(new Set(paths)));
    },

    async stop(run) {
      const a = typeof run === "string" ? workingRun(run) : undefined;
      if (!a) throw new OnsiteError("not_running", "this run is not working");
      a.stopped = true;
      a.ctrl.abort();
    },

    async cancel(run) {
      return serial(async () => {
        const i = waiting.findIndex((w) => w.run === run);
        if (i < 0) throw new OnsiteError("not_queued", "this ask does not wait in the queue");
        waiting.splice(i, 1);
        append("failed", { id: run, reason: CANCELED_REASON });
      });
    },

    async show(take, run) {
      if (typeof take !== "string") bad('name a take, or "" for the original');
      if (run !== undefined && (typeof run !== "string" || run === "")) bad("run must be a run ID");
      return serial(async () => {
        await settle();
        if (take !== "") {
          openTake(take);
          // A take shows for its own ask; the other asks keep what they show.
          const ask = fold.askOf(take);
          const a = workingInAsk(ask);
          if (a) a.personShowed = true;
          if (fold.shown() === take) return;
          append("shown", { take, run: ask }, "show");
          return;
        }
        if (run !== undefined) {
          if (!fold.ask(run)) throw new OnsiteError("not_found", `no run with the id ${run}`);
          const ask = fold.askOfRun(run);
          const a = workingInAsk(ask);
          if (a) a.personShowed = true;
          if (fold.shownOf(ask) === "") return;
          append("shown", { take: "", run: ask }, "show");
          return;
        }
        // The original for every ask.
        for (const a of workingRuns()) a.personShowed = true;
        if (fold.showing().length === 0) return;
        append("shown", { take: "" }, "show");
      });
    },

    async keep(take) {
      return serial(async () => {
        await settle();
        // A take that an ask in the queue builds on stays open: refuse before a stop.
        if (typeof take === "string") notQueuedOn("keep it", take);
        // A ready take of a run that works: the keep stops that run first,
        // and the rest of its takes stay as they are.
        const stopped = await stopFor(take);
        try {
          return await keepTake(take);
        } finally {
          if (stopped) release();
        }
      });
    },

    async skip(take) {
      return serial(async () => {
        await settle();
        const t = openTake(take);
        const view = fold.take(t.id)!.view;
        // A ready take of a run that works: the skip drops it, and the
        // run goes on with the next take.
        const a = readyIn(t.id);
        if (!a) notInUse("skip it", [], t);
        else notQueuedOn("skip it", t.id);
        // The skip drops the take's whole line: each other open version must be free too.
        for (const v of fold.takeViews()) {
          if (v.line === view.line && v.id !== t.id && v.state === "open") {
            notInUse("skip it", [], fold.take(v.id)!.take);
          }
        }
        const shown = Boolean(a && fold.shownOf(a.ask) === t.id);
        const out = await apply({ id: newId("c"), kind: "skip", files: [], takeId: t.id });
        // The page moves to the run's next ready take, else it shows the original.
        if (a && shown && !a.ended && fold.shownOf(a.ask) === "") {
          const next = nextReady(a.run, view.no);
          if (next) append("shown", { take: next, run: a.ask }, "show");
        }
        return out;
      });
    },

    async undo(change) {
      return serial(async () => {
        await settle();
        if (typeof change !== "string" || change === "") bad("name a change");
        const c = fold.change(change);
        if (!c) throw new OnsiteError("not_found", `no change with the id ${change}`);
        notInUse(
          "undo it",
          c.change.files.map((f) => f.path),
        );
        if (c.change.kind === "undo") bad("an undo cannot be undone; keep the take again");
        if (c.undone || fold.newestUndoable() !== change) {
          throw new OnsiteError("not_newest", "only the newest keep or skip can be undone");
        }
        const plan: FileChange[] = [];
        for (const f of c.change.files) {
          const cur = await readOpt(scope.writable(f.path));
          if (cur !== f.after) throw new OnsiteError("moved", `${f.path} changed on disk after this ${c.change.kind}`);
          plan.push({ path: f.path, before: cur, after: f.before });
        }
        const p: LogPayloads["changing"] = { id: newId("c"), kind: "undo", files: plan, undoes: change };
        if (c.change.takeId) p.takeId = c.change.takeId;
        return apply(p);
      });
    },

    async comment(req) {
      if (!isObject(req) || typeof req.text !== "string" || req.text.trim() === "" || req.text.length > MAX_COMMENT) {
        bad(`a comment needs a text of 1 to ${MAX_COMMENT} characters`);
      }
      if (!isObject(req.stamp) || typeof req.stamp.src !== "string") bad("a comment needs the element's stamp");
      const context = req.context === undefined ? undefined : checkContext(req.context, "a comment");
      return serial(async (): Promise<CommentResponse> => {
        await settle();
        const id = newId("m");
        const stamp = { src: req.stamp.src, ...(typeof req.stamp.comp === "string" ? { comp: req.stamp.comp } : {}) };
        // The take that serves the element's file, when one shows it; else
        // the take shown last, as older versions did.
        const serving = servers([parseStamp(stamp.src).file])[0];
        const p: LogPayloads["comment"] = { id, text: req.text, stamp, take: serving ?? fold.shown() };
        if (context) p.context = context;
        append("comment", p);
        return { id };
      });
    },

    async resolve(req: ResolveRequest) {
      if (!isObject(req) || typeof req.id !== "string" || typeof req.resolved !== "boolean") {
        bad("resolve needs a comment ID and resolved");
      }
      return serial(async () => {
        await settle();
        if (!fold.commentView(req.id)) throw new OnsiteError("not_found", `no comment with the id ${req.id}`);
        append("resolved", { id: req.id, resolved: req.resolved });
      });
    },

    take(id) {
      return fold.take(id)?.take;
    },

    shownFiles() {
      if (shownCache?.seq === fold.seq) return shownCache.files;
      // The shown takes in run order: a newer run's version of a file wins,
      // also when it deletes the file (the disk serves it then).
      const files = new Map<string, string>();
      for (const id of fold.showing()) {
        for (const f of fold.take(id)?.take.files ?? []) {
          if (f.after === null) files.delete(f.path);
          else files.set(f.path, f.after);
        }
      }
      shownCache = { seq: fold.seq, files };
      return files;
    },

    changes() {
      return serial(async () => {
        await settle();
        return buildChanges(fold, scope);
      });
    },

    diff(q: DiffQuery): Promise<DiffResponse> {
      return serial(async () => {
        await settle();
        return buildDiff(fold, scope, q);
      });
    },

    export(req: ExportRequest): Promise<ExportResponse> {
      return serial(async () => {
        await settle();
        return buildExport(fold, scope, req, now());
      });
    },

    prefs() {
      return readPrefs(onsiteDir);
    },

    setPrefs(p) {
      // writePrefs merges p into the saved prefs: a field that p leaves out
      // keeps its saved value. A toggle of a skill that does not exist drops.
      return serial(async () => {
        const found = await findSkills().catch(() => null);
        const saved = await writePrefs(onsiteDir, p, found ? { skills: new Set(found.map((s) => s.info.id)) } : {});
        // More runs at once may start the asks that wait now. Fewer stop none.
        runsAtOnce = runsAtOnceOf(saved.runsAtOnce);
        showChanges = saved.showChanges ?? "live";
        startNext();
        return saved;
      });
    },

    async info(): Promise<InfoResponse> {
      const pluginModel = opts.model ?? "";
      const prefs = await readPrefs(onsiteDir);
      return { version: opts.version ?? "0.0.0", src: [...scope.src], model: prefs.model || pluginModel, pluginModel };
    },

    async skills() {
      return (await findSkills()).map((s) => s.info);
    },

    presets() {
      return listPresets(onsiteDir);
    },

    savePreset(req) {
      return serial(() => savePreset(onsiteDir, req));
    },

    deletePreset(id) {
      return serial(() => deletePreset(onsiteDir, id));
    },

    on(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },

    async setOption(req) {
      if (!isObject(req) || typeof req.take !== "string" || typeof req.option !== "string") {
        bad("an option needs a take and an option id");
      }
      return serial(async (): Promise<OptionResponse> => {
        await settle();
        const t = openTake(req.take);
        const view = fold.take(t.id)!.view;
        const o = view.options?.find((x) => x.id === req.option);
        if (!o) throw new OnsiteError("not_found", `take ${view.no} has no option ${req.option}`);
        const value = checkValue(o, req.value);
        // The person's write: the take's file with the new value, logged as
        // tuned, not as the agent's write. A take of a run that works
        // takes it between two tool calls, so the agent's next write keeps it.
        const write = () => {
          const f = fold.take(t.id)?.take.files.find((x) => x.path === o.path);
          if (!f || f.after === null) throw new OnsiteError("not_found", `the take no longer holds ${o.path}`);
          const content = writeOption(f.after, o, value);
          const lines = changedLines(f.after, content);
          append("tuned", { take: t.id, option: o.id, value, path: o.path, content });
          emit({ type: "wrote", take: t.id, path: o.path, from: lines.from, to: lines.to, by: "person" });
          return { path: o.path, content };
        };
        const a = workingRun(view.of);
        if (a?.ws) await a.ws.adopt(t.n, write);
        else write();
        return { value, path: o.path };
      });
    },

    async look(req) {
      if (!isObject(req) || typeof req.id !== "string") bad("a look needs its id");
      const l = looking.get(req.id);
      if (!l) throw new OnsiteError("not_found", "no look waits with this id; another tab may have answered first");
      if (req.skipped !== undefined) {
        // A hidden tab draws nothing. When every page is hidden, the look ends now.
        l.skips++;
        if (l.skips >= l.pages) l.end({ missed: HIDDEN });
        return;
      }
      // A bad answer throws to its tab; the look waits on for another one.
      l.end({ look: checkLook(req, l.stamps) });
    },

    lookFile(file) {
      if (typeof file !== "string" || !LOOK_FILE.test(file) || !fold.look(file.slice(0, 9))) return null;
      return path.join(looksDir, file);
    },

    async close() {
      if (closed) return;
      for (const l of [...looking.values()]) l.end({ missed: LOOK_STOPPED });
      // The asks that wait never start: the log says why.
      for (const w of waiting.splice(0)) append("failed", { id: w.run, reason: CLOSED_REASON });
      const runs = workingRuns();
      for (const a of runs) {
        a.stopped = true;
        a.ctrl.abort();
      }
      await Promise.all(runs.map((a) => a.done));
      await queue;
      closed = true;
      listeners.clear();
      log.close();
    },
  };
  return core;
}

/** The lines of a .gitignore that already ignore the .onsite folder. */
const IGNORES = new Set([".onsite", ".onsite/", "/.onsite", "/.onsite/", ".onsite/*", "**/.onsite", "**/.onsite/"]);

/**
 * On first run: adds .onsite/ to the root's .gitignore when it has one
 * that lacks the line; else tells the person in one console line.
 */
export function ensureGitignore(root: string): void {
  const file = path.join(root, ".gitignore");
  if (!existsSync(file)) {
    console.info("Onsite: add .onsite/ to your .gitignore. It holds Onsite's log and exports.");
    return;
  }
  try {
    const text = readFileSync(file, "utf8");
    if (text.split(/\r?\n/).some((l) => IGNORES.has(l.trim()))) return;
    const sep = text === "" || text.endsWith("\n") ? "" : "\n";
    writeFileSync(file, `${text}${sep}.onsite/\n`);
  } catch {
    console.info("Onsite: add .onsite/ to your .gitignore. It holds Onsite's log and exports.");
  }
}
