// The fold: the log's events, applied in order, give the thread state and
// the takes with their files. The fold is incremental.

import type {
  ChangeId,
  CommentId,
  CommentView,
  Entry,
  FileChange,
  FileStat,
  LogEvent,
  LogPayloads,
  RunId,
  StepView,
  Take,
  TakeId,
  TakeState,
  TakeView,
  ThreadState,
} from "./contracts.ts";
import { MAX_TAKES } from "./contracts.ts";
import { fileStat } from "./export/diff.ts";

/** The reason of a run that was working when Onsite stopped. */
export const STOPPED_REASON = "Onsite stopped during this run.";

type Changing = LogPayloads["changing"];

/** A take as the fold builds it from its writes. */
interface Building {
  id: TakeId;
  n: number;
  base?: TakeId;
  run: RunId;
  order: string[];
  files: Map<string, FileChange>;
  writes: Take["writes"];
  /** The file stats, or undefined when a write made them stale. */
  stats?: FileStat[];
}

/**
 * Reads "Take N: <concept>" lines of a takes reply. The line may start with
 * a list mark or a heading mark, and "Take N" may be bold.
 */
const LABEL = /^[ \t]*(?:[-*+>][ \t]+|#{1,6}[ \t]+|\d+[.)][ \t]+)?[*_]*take[ \t]+(\d+)[*_]*[ \t]*[:.—–-](.*)$/gim;
/** Reads "<file>:<line>:<col>". */
const STAMP = /^(.+):(\d+):(\d+)$/;

/** The longest label, in characters. */
export const MAX_LABEL = 80;

/**
 * A short label from the rest of a "Take N:" line: no Markdown marks, and
 * it ends at " — ", at a period or at MAX_LABEL characters.
 */
function concept(rest: string): string {
  let s = rest
    .replace(/\*\*|__|~~|[*`]/g, "")
    .split(/\s[—–]\s|\s--\s/)[0]!
    .split(/\.(?:\s|$)/)[0]!
    .replace(/^[\s:—–-]+|[\s:;,—–-]+$/g, "")
    .replace(/\s+/g, " ");
  if (s.length > MAX_LABEL) {
    const cut = s.slice(0, MAX_LABEL - 1);
    const space = cut.lastIndexOf(" ");
    s = `${(space > MAX_LABEL / 2 ? cut.slice(0, space) : cut).trimEnd()}…`;
  }
  return s;
}

/** The concept of each take in a takes reply. The first "Take N:" line with a concept wins. */
export function labels(reply: string): Map<number, string> {
  const out = new Map<number, string>();
  for (const m of reply.matchAll(LABEL)) {
    const n = Number(m[1]);
    if (out.has(n)) continue;
    const label = concept(m[2]!);
    if (label) out.set(n, label);
  }
  return out;
}

/** The file and line of a stamp; file "" when the stamp does not parse. */
export function parseStamp(src: string): { file: string; line: number } {
  const m = STAMP.exec(src);
  return m ? { file: m[1]!, line: Number(m[2]) } : { file: "", line: 0 };
}

/**
 * True when a take is ready: the person can look at it, keep it or skip it
 *. While its run works, a take is ready once the agent
 * noted it with take_note. After the run, every take with a write is
 * ready, so a missed note never hides a take. `running` is the run that
 * works now, or "".
 */
export const takeReady = (t: Pick<TakeView, "of" | "note">, running: RunId | ""): boolean =>
  t.of !== running || t.note !== undefined;

/**
 * Puts a note on a take's view: the plain text, and the card
 * and the options, each at its default. A later note replaces all three.
 */
function putNote(view: TakeView, p: LogPayloads["noted"]): void {
  view.note = p.text;
  if (p.card) view.card = p.card;
  else delete view.card;
  if (p.options?.length) view.options = p.options.map((o) => ({ ...o, value: o.default }));
  else delete view.options;
}

const same = (a: string | null, b: string | null) => a === b;

function result(b: Building): Take {
  const files: FileChange[] = [];
  for (const p of b.order) {
    const f = b.files.get(p)!;
    if (!same(f.before, f.after)) files.push({ ...f });
  }
  const t: Take = { id: b.id, n: b.n, files, writes: b.writes.map((w) => ({ ...w })) };
  if (b.base) t.base = b.base;
  return t;
}

function stats(b: Building): FileStat[] {
  b.stats ??= result(b).files.map(fileStat);
  return b.stats;
}

/** The folded log. Apply each event in order; read the state at any time. */
export class Fold {
  seq = 0;
  private entries: Entry[] = [];
  private takes: TakeView[] = [];
  private comments: CommentView[] = [];
  private tv = new Map<TakeId, number>();
  private builds = new Map<TakeId, Building>();
  private askedAt = new Map<RunId, number>();
  private asks = new Map<RunId, LogPayloads["asked"]>();
  private tooks = new Map<RunId, LogPayloads["took"]>();
  /** The newest note of each take, also of a take that has no write yet. */
  private notes = new Map<TakeId, LogPayloads["noted"]>();
  private openRuns = new Set<RunId>();
  private started = new Map<ChangeId, Changing>();
  private done = new Map<ChangeId, Changing>();
  private doneOrder: ChangeId[] = [];
  private undone = new Set<ChangeId>();
  private prior = new Map<ChangeId, Map<TakeId, TakeState>>();
  private changeAt = new Map<ChangeId, number>();
  private commentAt = new Map<CommentId, number>();
  private commentPayloads = new Map<CommentId, LogPayloads["comment"]>();
  /**
   * The take that each run shows, as the log set it; a run that shows the
   * original has no entry. The order is the order of the switches: the
   * last entry is the newest. A take that is no longer open counts as the
   * original (see showing()).
   */
  private rawShown = new Map<RunId, TakeId>();
  /** The IDs of the looks in the log. */
  private looks = new Set<string>();

  constructor(events: readonly LogEvent[] = []) {
    for (const e of events) this.apply(e);
  }

  apply(e: LogEvent): void {
    this.seq = e.seq;
    switch (e.type) {
      case "asked":
        this.asked(e.at, e.payload);
        break;
      case "wrote":
        this.wrote(e.payload);
        break;
      case "step":
        this.step(e.payload.run, { tool: e.payload.tool, path: e.payload.path });
        break;
      case "noted": {
        if (typeof e.payload.text !== "string") break;
        // A note may come before the take's first write: wrote() puts it on the take.
        this.notes.set(e.payload.take, e.payload);
        const i = this.tv.get(e.payload.take);
        if (i !== undefined) putNote(this.takes[i]!, e.payload);
        break;
      }
      case "tuned":
        this.tuned(e.payload);
        break;
      case "took":
        this.took(e.at, e.payload);
        break;
      case "failed":
        this.openRuns.delete(e.payload.id);
        this.entries.push({ id: e.payload.id, at: e.at, who: "error", text: e.payload.reason });
        break;
      case "changing":
        this.started.set(e.payload.id, e.payload);
        break;
      case "changed":
        this.changed(e.at, e.payload);
        break;
      case "shown":
        this.shownEvent(e.payload);
        break;
      case "comment":
        this.comment(e.at, e.payload);
        break;
      case "resolved": {
        const i = this.commentAt.get(e.payload.id);
        if (i !== undefined) this.comments[i]!.resolved = e.payload.resolved;
        break;
      }
      case "looked":
        this.looked(e.payload);
        break;
    }
  }

  /** A look of a run: a step with its pictures. It changes no take. */
  private looked(p: LogPayloads["looked"]): void {
    if (typeof p.look !== "string") return;
    this.looks.add(p.look);
    const s: StepView = { tool: "page_look", path: "", look: p.look, shots: (p.shots ?? []).map((x) => ({ ...x })) };
    if (p.missed) s.missed = p.missed;
    this.step(p.run, s);
  }

  /** True when the log has a look with this ID. */
  look(id: string): boolean {
    return this.looks.has(id);
  }

  /** The run of a take: from its writes, else from its ID, which is `${run}-${n}`. */
  runOf(take: TakeId): RunId {
    return this.builds.get(take)?.run ?? take.replace(/-\d+$/, "");
  }

  /**
   * A `shown` event (contracts.ts, LogPayloads). With `run`, it switches
   * that run only. Without `run`, it is the older shape: one take
   * for the whole app, so every other run shows the original. Old logs
   * fold to what they showed then.
   */
  private shownEvent(p: LogPayloads["shown"]): void {
    if (p.run === undefined) this.rawShown.clear();
    if (p.take === "") {
      if (p.run !== undefined) this.rawShown.delete(p.run);
      return;
    }
    const run = this.runOf(p.take);
    // Delete first, so the run's entry moves to the end: the newest switch.
    this.rawShown.delete(run);
    this.rawShown.set(run, p.take);
  }

  /** The run shows the original from now on, if it showed the take. */
  private unshow(run: RunId, take?: TakeId): void {
    if (take === undefined || this.rawShown.get(run) === take) this.rawShown.delete(run);
  }

  private asked(at: string, p: LogPayloads["asked"]): void {
    this.askedAt.set(p.id, this.entries.length);
    this.asks.set(p.id, p);
    const en: Entry = { id: p.id, at, who: "person", kind: p.kind, text: p.message };
    if (p.count > 1) en.count = p.count;
    if (p.context?.selection?.length) en.selection = p.context.selection;
    if (p.comments?.length) en.comments = [...p.comments];
    this.entries.push(en);
    this.openRuns.add(p.id);
  }

  private step(run: RunId, s: StepView): void {
    const i = this.askedAt.get(run);
    if (i === undefined) return;
    const en = this.entries[i]!;
    en.steps ??= [];
    en.steps.push(s);
  }

  private wrote(p: LogPayloads["wrote"]): void {
    let b = this.builds.get(p.take);
    if (!b) {
      const base = this.asks.get(p.run)?.base;
      b = { id: p.take, n: p.n, run: p.run, order: [], files: new Map(), writes: [] };
      if (base) b.base = base;
      // A take starts from its run's base take, as it was then.
      const bb = base ? this.builds.get(base) : undefined;
      if (bb) {
        for (const path of bb.order) {
          b.order.push(path);
          b.files.set(path, { ...bb.files.get(path)! });
        }
      }
      this.builds.set(p.take, b);
      this.tv.set(p.take, this.takes.length);
      // Each run numbers its takes from 1: the run's frame and bar name them 1, 2, 3.
      const view: TakeView = { id: p.take, no: b.n, of: p.run, state: "open", files: [] };
      const note = this.notes.get(p.take);
      if (note !== undefined) putNote(view, note);
      this.takes.push(view);
    }
    const old = b.files.get(p.path);
    if (!old) b.order.push(p.path);
    b.files.set(p.path, { path: p.path, before: old ? old.before : p.before, after: p.content });
    b.writes.push({ path: p.path, from: p.from, to: p.to });
    b.stats = undefined;
    const no = this.takes[this.tv.get(p.take)!]!.no;
    this.step(p.run, { tool: "src_write", path: p.path, take: no, from: p.from, to: p.to });
  }

  /**
   * The person moved an option: the take's file holds the new
   * value. It is no write of the agent: no step, and no write range.
   */
  private tuned(p: LogPayloads["tuned"]): void {
    const b = this.builds.get(p.take);
    const i = this.tv.get(p.take);
    if (!b || i === undefined) return;
    const old = b.files.get(p.path);
    if (!old) return;
    b.files.set(p.path, { ...old, after: p.content });
    b.stats = undefined;
    // A new list, so a state read before stays as it was.
    const view = this.takes[i]!;
    if (view.options) view.options = view.options.map((o) => (o.id === p.option ? { ...o, value: p.value } : o));
  }

  private took(at: string, p: LogPayloads["took"]): void {
    this.openRuns.delete(p.id);
    this.tooks.set(p.id, p);
    const kind = this.asks.get(p.id)?.kind ?? "ask";
    const en: Entry = { id: p.id, at, who: "agent", kind, text: p.reply };
    if (p.usage) en.costUSD = p.usage.costUSD;
    if (p.stopped) en.stopped = true;
    const many = p.takeIds.length > 1;
    const names = many ? labels(p.reply) : new Map<number, string>();
    // The reply and the switcher both number the run's takes from 1.
    const nos: number[] = [];
    for (const id of p.takeIds) {
      const i = this.tv.get(id);
      const b = this.builds.get(id);
      if (i === undefined || !b) continue;
      const view = this.takes[i]!;
      const label = names.get(b.n);
      if (label) view.label = label;
      if (p.stopped) view.stopped = true;
      nos.push(view.no);
    }
    if (nos.length > 0) en.takes = nos;
    if (p.takeIds.length === 1) {
      const b = this.builds.get(p.takeIds[0]!);
      if (b) en.files = stats(b).map((f) => ({ ...f }));
    }
    if (p.stopped && en.text === "") {
      en.text =
        nos.length === 0
          ? "Stopped before any change."
          : nos.length === 1
            ? "Stopped. The take keeps what was written."
            : "Stopped. The takes keep what was written.";
    }
    this.entries.push(en);
  }

  /** Sets a take's state, and notes its state before the change, for an undo. */
  private set(change: ChangeId, id: TakeId | undefined, state: TakeState): void {
    const i = id === undefined ? undefined : this.tv.get(id);
    if (i === undefined || id === undefined) return;
    let m = this.prior.get(change);
    if (!m) {
      m = new Map();
      this.prior.set(change, m);
    }
    m.set(id, this.takes[i]!.state);
    this.takes[i]!.state = state;
  }

  private changed(at: string, d: LogPayloads["changed"]): void {
    const p = this.started.get(d.id);
    if (!p) return;
    this.started.delete(d.id);
    this.done.set(p.id, p);
    this.doneOrder.push(p.id);
    const en: Entry = { id: p.id, at, who: "agent", kind: p.kind, text: d.note ?? "" };
    if (p.files.length > 0) en.files = p.files.map(fileStat);
    if (p.undoes) en.undoes = p.undoes;
    const ti = p.takeId === undefined ? undefined : this.tv.get(p.takeId);
    if (ti !== undefined) en.take = this.takes[ti]!.no;
    // After a keep, the kept take's run and the runs of the takes it sets
    // aside show the code on disk; an undo of the keep leaves it so: the
    // takes come back to the switcher, and the page shows the code as the
    // undo left it. Other runs keep what they show.
    switch (p.kind) {
      case "keep":
        this.set(p.id, p.takeId, "kept");
        for (const id of p.aside ?? []) this.set(p.id, id, "aside");
        for (const id of [...(p.takeId ? [p.takeId] : []), ...(p.aside ?? [])]) this.unshow(this.runOf(id));
        break;
      case "skip":
        if (p.takeId) this.unshow(this.runOf(p.takeId), p.takeId);
        this.set(p.id, p.takeId, "skipped");
        break;
      case "undo":
        if (p.undoes) {
          for (const [id, st] of this.prior.get(p.undoes) ?? []) {
            const i = this.tv.get(id);
            if (i !== undefined) this.takes[i]!.state = st;
          }
          this.undone.add(p.undoes);
          const i = this.changeAt.get(p.undoes);
          if (i !== undefined) this.entries[i]!.undone = true;
        }
        break;
    }
    this.changeAt.set(p.id, this.entries.length);
    this.entries.push(en);
  }

  private comment(at: string, p: LogPayloads["comment"]): void {
    const { file, line } = parseStamp(p.stamp.src);
    const view: CommentView = {
      id: p.id,
      at,
      text: p.text,
      stamp: { ...p.stamp },
      file,
      line,
      take: p.take,
      resolved: false,
    };
    const ti = p.take === "" ? undefined : this.tv.get(p.take);
    if (ti !== undefined) view.takeNo = this.takes[ti]!.no;
    this.commentAt.set(p.id, this.comments.length);
    this.commentPayloads.set(p.id, p);
    this.comments.push(view);
  }

  // ─── Reads ──────────────────────────────────────────────────────────

  private isOpen(take: TakeId): boolean {
    const i = this.tv.get(take);
    return i !== undefined && this.takes[i]!.state === "open";
  }

  /** The open take that was shown last, or "" when every run shows the original. */
  shown(): TakeId | "" {
    for (const take of [...this.rawShown.values()].reverse()) if (this.isOpen(take)) return take;
    return "";
  }

  /** The open takes that the app shows, one per run at most, in run order. */
  showing(): TakeId[] {
    const out: TakeId[] = [];
    for (const run of this.asks.keys()) {
      const take = this.rawShown.get(run);
      if (take !== undefined && this.isOpen(take)) out.push(take);
    }
    return out;
  }

  /** The open take that a run shows, or "" for the original. */
  shownOf(run: RunId): TakeId | "" {
    const take = this.rawShown.get(run);
    return take !== undefined && this.isOpen(take) ? take : "";
  }

  /**
   * The files of the shown takes that a newer run's shown take also
   * holds, by take: each path with the newest take that holds it. The app
   * serves that take's version.
   */
  covered(): Map<TakeId, Array<{ path: string; by: TakeId }>> {
    const out = new Map<TakeId, Array<{ path: string; by: TakeId }>>();
    const showing = this.showing();
    const paths = showing.map((id) => new Set(result(this.builds.get(id)!).files.map((f) => f.path)));
    for (const [i, id] of showing.entries()) {
      const list: Array<{ path: string; by: TakeId }> = [];
      for (const path of paths[i]!) {
        let by = -1;
        for (let j = showing.length - 1; j > i; j--) {
          if (paths[j]!.has(path)) {
            by = j;
            break;
          }
        }
        if (by >= 0) list.push({ path, by: showing[by]! });
      }
      if (list.length > 0) out.set(id, list);
    }
    return out;
  }

  /** The runs with no outcome, in log order. */
  open(): RunId[] {
    return [...this.openRuns];
  }

  /** The run that works now, by the log: the last run with no outcome, or "". */
  running(): RunId | "" {
    const all = this.open();
    return all.length > 0 ? all[all.length - 1]! : "";
  }

  /** The changes that started and did not end, in log order. */
  unfinished(): Changing[] {
    return [...this.started.values()];
  }

  /** A take with its files, and its state. */
  take(id: TakeId): { take: Take; state: TakeState; view: TakeView } | undefined {
    const b = this.builds.get(id);
    const i = this.tv.get(id);
    if (!b || i === undefined) return undefined;
    const view = this.takes[i]!;
    return { take: result(b), state: view.state, view: { ...view, files: stats(b).map((f) => ({ ...f })) } };
  }

  /**
   * The take views, in thread order. stale holds the paths of each take
   * whose disk version moved; the core reads the disk for it.
   */
  takeViews(stale?: ReadonlyMap<TakeId, readonly string[]>): TakeView[] {
    const covered = this.covered();
    return this.takes.map((t) => {
      const v: TakeView = { ...t, files: stats(this.builds.get(t.id)!).map((f) => ({ ...f })) };
      const s = t.state === "open" ? stale?.get(t.id) : undefined;
      if (s && s.length > 0) v.stale = [...s];
      const c = covered.get(t.id);
      if (c) v.covered = c.map((x) => ({ ...x }));
      return v;
    });
  }

  /** A done change, and whether a later undo undid it. */
  change(id: ChangeId): { change: Changing; undone: boolean } | undefined {
    const c = this.done.get(id);
    return c ? { change: c, undone: this.undone.has(id) } : undefined;
  }

  /** The newest keep or skip that no undo undid, if any. */
  newestUndoable(): ChangeId | undefined {
    for (let i = this.doneOrder.length - 1; i >= 0; i--) {
      const id = this.doneOrder[i]!;
      const c = this.done.get(id)!;
      if (c.kind !== "undo" && !this.undone.has(id)) return id;
    }
    return undefined;
  }

  ask(run: RunId): LogPayloads["asked"] | undefined {
    return this.asks.get(run);
  }

  reply(run: RunId): LogPayloads["took"] | undefined {
    return this.tooks.get(run);
  }

  /** Every run, in log order. */
  runs(): RunId[] {
    return [...this.asks.keys()];
  }

  commentViews(): CommentView[] {
    return this.comments.map((c) => ({ ...c, stamp: { ...c.stamp } }));
  }

  commentView(id: CommentId): CommentView | undefined {
    const i = this.commentAt.get(id);
    return i === undefined ? undefined : { ...this.comments[i]!, stamp: { ...this.comments[i]!.stamp } };
  }

  /** The comment as logged, with its page context. */
  commentPayload(id: CommentId): LogPayloads["comment"] | undefined {
    return this.commentPayloads.get(id);
  }

  /**
   * The thread state, a copy. live is the running run's reply so far, held
   * by the core. queue holds the asks that wait: they have no outcome in
   * the log either, but they do not work. stale holds the paths of each
   * open take that moved on disk.
   */
  state(
    live?: { run: RunId; text: string },
    queue: RunId[] = [],
    stale?: ReadonlyMap<TakeId, readonly string[]>,
  ): ThreadState {
    const working = this.open().filter((r) => !queue.includes(r));
    const s: ThreadState = {
      entries: structuredClone(this.entries),
      takes: this.takeViews(stale),
      comments: this.commentViews(),
      shown: this.shown(),
      showing: this.showing(),
      running: working.at(-1) ?? "",
      seq: this.seq,
    };
    if (live && live.run === s.running) {
      s.live = { ...live };
      // The take names so far, for the bar's tags while the run works.
      const names = labels(live.text);
      const most = Math.max(0, ...[...names.keys()].filter((n) => n <= MAX_TAKES));
      if (most > 0) s.live.labels = Array.from({ length: most }, (_, i) => names.get(i + 1) ?? "");
    }
    if (queue.length > 0) s.queue = [...queue];
    return s;
  }
}
