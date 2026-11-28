// An in-memory stand-in for the core (contracts.ts, OnsiteCore), until the
// real core (T-001, `createCore`) merges. It follows the contract exactly
// and takes the same options (CoreOptions), so the switch is one line in
// core.ts. It keeps no log: a restart forgets every take. Keep and Undo
// write the files to disk (a temporary file, then a rename), as the real
// core does, so the plugin's Keep path can be tested.
//
// Use it in tests and in the example app only.

import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, statSync } from "node:fs";
import { mkdir, readdir, rename, unlink, writeFile } from "node:fs/promises";
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import {
  type AgentAsk,
  type AskRequest,
  type AskResponse,
  type ChangedFile,
  type ChangeId,
  type ChangeResponse,
  type ChangesView,
  type CommentRequest,
  type CommentResponse,
  type CommentView,
  type CoreEvent,
  type CoreOptions,
  type DiffQuery,
  type DiffResponse,
  type Entry,
  type ExportRequest,
  type ExportResponse,
  type FileChange,
  type FileKind,
  type FileStat,
  fence,
  MAX_FILE,
  MAX_TAKES,
  type OnsiteCore,
  OnsiteError,
  type Prefs,
  type ResolveRequest,
  type RunId,
  type Scope,
  type Take,
  type TakeId,
  type TakeState,
  type TakeView,
  type ThreadState,
  TMP_MARK,
  type Tool,
  type ToolResult,
  type Workspace,
  type Write,
} from "@onsite/core";
import { diff } from "./marks.ts";

/** The file types the agent may read and write. */
const SOURCE = /\.(tsx?|jsx?|mjs|cjs|css|scss|sass|less|json|html|svg|md|mdx|vue|svelte)$/;

/** A path scope over the source folders. A small version of the real core's scope. */
export function standinScope(root: string, src: readonly string[]): Scope {
  const folders = src.map((s) => resolve(root, s));
  const check = (rel: string, write: boolean): string => {
    if (typeof rel !== "string" || rel === "" || isAbsolute(rel) || rel.includes("\\"))
      throw new OnsiteError("out_of_scope", `Not a relative path: ${rel}`);
    const parts = rel.split("/");
    if (parts.includes("..") || parts.some((p) => p.startsWith(".")))
      throw new OnsiteError("out_of_scope", `Not allowed: ${rel}`);
    const abs = resolve(root, rel);
    const inSrc = folders.some((f) => abs.startsWith(f + sep));
    const doc = !write && parts.length === 1 && /\.md$/.test(rel);
    if (!inSrc && !doc) throw new OnsiteError("out_of_scope", `Outside the source folders: ${rel}`);
    if (!SOURCE.test(rel)) throw new OnsiteError("out_of_scope", `Not a source or style file: ${rel}`);
    if (existsSync(abs) && statSync(abs).size > MAX_FILE) throw new OnsiteError("too_large", `Too large: ${rel}`);
    return abs;
  };
  const toRel = (abs: string) => relative(root, abs).split(sep).join("/");
  return {
    root,
    src,
    writable: (rel) => check(rel, true),
    readable: (rel) => check(rel, false),
    async list(dir) {
      const base = check(`${dir.replace(/\/$/, "")}/x.ts`, false);
      const out: string[] = [];
      const walk = async (d: string) => {
        for (const e of await readdir(d, { withFileTypes: true }).catch(() => [])) {
          if (e.name.startsWith(".") || e.name === "node_modules") continue;
          const p = join(d, e.name);
          if (e.isDirectory()) await walk(p);
          else if (SOURCE.test(e.name)) out.push(toRel(p));
        }
      };
      await walk(dirname(base));
      return out.sort();
    },
    rel(abs) {
      return folders.some((f) => abs.startsWith(f + sep)) ? toRel(abs) : null;
    },
    async rulesFor() {
      return [];
    },
  };
}

/** Reads a file from disk, or null when it does not exist. */
function readOrNull(abs: string): string | null {
  try {
    return readFileSync(abs, "utf8");
  } catch {
    return null;
  }
}

/** Writes a file atomically: a temporary file in the same folder, then a rename. Null removes the file. */
async function writeAtomic(abs: string, content: string | null): Promise<void> {
  if (content === null) {
    await unlink(abs).catch(() => undefined);
    return;
  }
  await mkdir(dirname(abs), { recursive: true });
  const tmp = join(dirname(abs), `.${basename(abs)}${TMP_MARK}${randomBytes(4).toString("hex")}`);
  await writeFile(tmp, content);
  await rename(tmp, abs);
}

/** The lines of `after` that differ from `before`, as one range. */
function linesChanged(before: string, after: string): { from: number; to: number } {
  const hunks = diff(before, after);
  if (hunks.length === 0) return { from: 1, to: 0 };
  return { from: hunks[0]!.bFrom, to: hunks.at(-1)!.bTo };
}

function statOf(f: FileChange): FileStat {
  let added = 0;
  let removed = 0;
  for (const h of diff(f.before ?? "", f.after ?? "")) {
    added += Math.max(0, h.bTo - h.bFrom + 1);
    removed += Math.max(0, h.aTo - h.aFrom + 1);
  }
  const status = f.before === null ? "added" : f.after === null ? "deleted" : "changed";
  return { path: f.path, status, added, removed };
}

const kindOf = (path: string): FileKind =>
  /\.(css|scss|sass|less)$/.test(path)
    ? "styles"
    : /(^|\/)pages?\//.test(path)
      ? "pages"
      : /(^|\/)components?\//.test(path)
        ? "components"
        : "other";

/** A unified diff of two versions of a file. */
function unified(path: string, a: string, b: string): string {
  const x = a.split("\n");
  const y = b.split("\n");
  const out = [`--- a/${path}`, `+++ b/${path}`];
  for (const h of diff(a, b)) {
    out.push(`@@ -${h.aFrom},${h.aTo - h.aFrom + 1} +${h.bFrom},${h.bTo - h.bFrom + 1} @@`);
    for (let i = h.aFrom; i <= h.aTo; i++) out.push(`-${x[i - 1]}`);
    for (let i = h.bFrom; i <= h.bTo; i++) out.push(`+${y[i - 1]}`);
  }
  return out.join("\n");
}

interface TakeRec {
  take: Take;
  view: TakeView;
}

interface ChangeRec {
  id: ChangeId;
  kind: "keep" | "skip";
  takeId: TakeId;
  files: FileChange[];
  states: Map<TakeId, TakeState>;
  undone: boolean;
}

/** The stand-in core. Same options and same interface as the real `createCore`. */
export function createStandin(opts: CoreOptions): OnsiteCore {
  const root = opts.root;
  const src = opts.src ?? ["src"];
  const scope = standinScope(root, src);
  const now = opts.now ?? (() => new Date());
  const listeners = new Set<(e: CoreEvent) => void>();
  const takes = new Map<TakeId, TakeRec>();
  const changes: ChangeRec[] = [];
  const st: ThreadState = { entries: [], takes: [], comments: [], shown: "", running: "", seq: 0 };
  let prefs: Prefs = { scheme: "auto" };
  let ids = 0;
  let abort: AbortController | null = null;
  let closed = false;

  const at = () => now().toISOString();
  const id = (prefix: string) => `${prefix}${++ids}`;
  const emit = (e: CoreEvent) => {
    for (const l of [...listeners]) {
      try {
        l(e);
      } catch {
        // A listener's error must not break the core.
      }
    }
  };
  const bump = () => {
    st.seq += 1;
    st.takes = [...takes.values()].map((t) => t.view);
    emit({ type: "state", state: structuredClone(st) });
  };
  const setShown = (take: TakeId | "", reason: Extract<CoreEvent, { type: "shown" }>["reason"]) => {
    if (st.shown === take) return;
    const prev = st.shown;
    st.shown = take;
    emit({ type: "shown", take, prev, reason });
  };
  const open = (take: TakeId) => {
    const t = takes.get(take);
    if (t?.view.state !== "open") throw new OnsiteError("not_open", `Take ${take} is not open.`);
    return t;
  };
  const refreshView = (t: TakeRec) => {
    t.view.files = t.take.files.map(statOf);
  };

  const core: OnsiteCore = {
    scope,
    state: () => structuredClone({ ...st, takes: [...takes.values()].map((t) => t.view) }),

    async ask(req: AskRequest): Promise<AskResponse> {
      if (closed) throw new OnsiteError("internal", "The core is closed.");
      if (st.running) throw new OnsiteError("busy", "Another change is running. Wait for it.");
      if (typeof req?.message !== "string" || !req.message.trim())
        throw new OnsiteError("bad_request", "The message is empty.");
      const count = Math.max(1, Math.min(Math.trunc(req.count ?? 1), MAX_TAKES));
      const baseId = req.base ?? (st.shown || undefined);
      const base = baseId ? open(baseId).take : undefined;
      const run: RunId = id("r");
      const person: Entry = {
        id: run,
        at: at(),
        who: "person",
        kind: count > 1 ? "takes" : "ask",
        text: req.message,
        selection: req.context?.selection ?? [],
        steps: [],
      };
      if (req.comments?.length) person.comments = req.comments;
      st.entries.push(person);
      st.running = run;
      bump();

      const made = new Map<number, TakeRec>();
      const ensure = (n: number): TakeRec => {
        if (!Number.isInteger(n) || n < 1 || n > count)
          throw new OnsiteError("bad_request", `Take ${n} is not in this run.`);
        let t = made.get(n);
        if (!t) {
          const tid = `${run}-${n}`;
          const take: Take = { id: tid, n, files: structuredClone(base?.files ?? []), writes: [] };
          if (base) take.base = base.id;
          t = { take, view: { id: tid, no: takes.size + 1, of: run, state: "open", files: [] } };
          made.set(n, t);
          takes.set(tid, t);
        }
        return t;
      };
      const current = (path: string, n?: number): string | null => {
        const t = n === undefined ? undefined : made.get(n);
        const f = t?.take.files.find((x) => x.path === path) ?? base?.files.find((x) => x.path === path);
        if (f) return f.after;
        return readOrNull(scope.readable(path));
      };
      const ws: Workspace = {
        run,
        count,
        async list(dir) {
          const files = new Set(await scope.list(dir));
          const prefix = `${dir.replace(/\/$/, "")}/`;
          for (const t of made.values())
            for (const f of t.take.files) if (f.after !== null && f.path.startsWith(prefix)) files.add(f.path);
          person.steps?.push({ tool: "src_list", path: dir });
          bump();
          return [...files].sort();
        },
        async read(path, n) {
          const c = current(path, n);
          if (c === null) throw new OnsiteError("not_found", `No file ${path}.`);
          person.steps?.push({ tool: "src_read", path });
          bump();
          return c;
        },
        async write(path, content, n) {
          scope.writable(path);
          if (Buffer.byteLength(content) > MAX_FILE) throw new OnsiteError("too_large", `Too large: ${path}`);
          const t = ensure(n);
          const prev = current(path, n) ?? "";
          let f = t.take.files.find((x) => x.path === path);
          if (!f) {
            f = { path, before: readOrNull(resolve(root, path)), after: content };
            t.take.files.push(f);
          } else {
            f.after = content;
          }
          const w: Write = { path, ...linesChanged(prev, content) };
          t.take.writes.push(w);
          refreshView(t);
          person.steps?.push({ tool: "src_write", path, take: t.view.no, from: w.from, to: w.to });
          emit({ type: "wrote", take: t.take.id, path, from: w.from, to: w.to });
          bump();
          // The first write into take 1 shows it, so the next writes land in the page.
          if (n === 1 && t.take.writes.length === 1) {
            setShown(t.take.id, "run");
            bump();
          }
          return w;
        },
        async edit(path, old, replacement, n) {
          const c = current(path, n);
          if (c === null) throw new OnsiteError("not_found", `No file ${path}.`);
          const i = c.indexOf(old);
          if (old === "" || i < 0 || c.indexOf(old, i + 1) >= 0)
            throw new OnsiteError("bad_request", "The text to replace must occur exactly once.");
          return ws.write(path, c.slice(0, i) + replacement + c.slice(i + old.length), n);
        },
        takes: () => [...made.values()].map((t) => structuredClone(t.take)),
      };

      const comments = st.comments.filter((c) => req.comments?.includes(c.id));
      const ask: AgentAsk = { run, message: req.message, count, comments, rules: [], src };
      const baseNo = base ? takes.get(base.id)?.view.no : undefined;
      if (baseNo !== undefined) ask.baseNo = baseNo;
      abort = new AbortController();
      const signal = abort.signal;
      void (async () => {
        let reply: Entry;
        try {
          const out = await opts.agent.run(
            ask,
            req.context,
            opts.makeTools(ws),
            (e) => {
              st.live = { run, text: e.text };
              emit({ type: "text", run, text: e.text });
            },
            signal,
          );
          const nos = [...made.values()].map((t) => t.view.no);
          reply = { id: run, at: at(), who: "agent", kind: person.kind!, text: out.reply, takes: nos };
          reply.costUSD = out.usage.costUSD;
          if (made.size === 1) reply.files = [...made.values()][0]!.view.files;
          if (out.stopped) {
            reply.stopped = true;
            for (const t of made.values()) t.view.stopped = true;
          }
        } catch (e) {
          reply = { id: run, at: at(), who: "error", text: (e as Error).message || "The run failed." };
        }
        if (closed) return;
        st.entries.push(reply);
        st.running = "";
        delete st.live;
        abort = null;
        // When take 1 got no write, the end of the run shows the run's first take.
        const first = [...made.values()].sort((a, b) => a.take.n - b.take.n)[0];
        if (first && !made.get(1) && st.shown !== first.take.id && reply.who === "agent")
          setShown(first.take.id, "run");
        bump();
      })();
      return { run };
    },

    async stop(run) {
      if (!st.running || st.running !== run) throw new OnsiteError("not_running", "This run is not working.");
      abort?.abort();
    },

    async show(take) {
      if (take !== "") open(take);
      if (st.shown === take) return;
      setShown(take, "show");
      bump();
    },

    async keep(take): Promise<ChangeResponse> {
      const t = open(take);
      for (const f of t.take.files) {
        if (readOrNull(resolve(root, f.path)) !== f.before)
          throw new OnsiteError("moved", `${f.path} changed on disk since the take started.`);
      }
      const change = id("c");
      const states = new Map([...takes].map(([k, v]) => [k, v.view.state]));
      // Stop serving the take before any file is written (the plugin's Keep path).
      if (st.shown !== "") setShown("", "keep");
      for (const f of t.take.files) await writeAtomic(scope.writable(f.path), f.after);
      t.view.state = "kept";
      for (const o of takes.values()) if (o !== t && o.view.state === "open") o.view.state = "aside";
      changes.push({
        id: change,
        kind: "keep",
        takeId: take,
        files: structuredClone(t.take.files),
        states,
        undone: false,
      });
      const files = t.view.files;
      st.entries.push({ id: change, at: at(), who: "agent", kind: "keep", text: "Kept.", files, take: t.view.no });
      bump();
      return { change, files };
    },

    async skip(take): Promise<ChangeResponse> {
      const t = open(take);
      const change = id("c");
      const states = new Map([...takes].map(([k, v]) => [k, v.view.state]));
      t.view.state = "skipped";
      if (st.shown === take) setShown("", "skip");
      changes.push({ id: change, kind: "skip", takeId: take, files: [], states, undone: false });
      st.entries.push({ id: change, at: at(), who: "agent", kind: "skip", text: "Skipped.", take: t.view.no });
      bump();
      return { change, files: [] };
    },

    async undo(change): Promise<ChangeResponse> {
      const last = [...changes].reverse().find((c) => !c.undone);
      if (!last || last.id !== change)
        throw new OnsiteError("not_newest", "Only the newest keep or skip can be undone.");
      let note: string | undefined;
      for (const f of last.files) {
        const abs = scope.writable(f.path);
        if (readOrNull(abs) !== f.after) {
          note = `${f.path} changed on disk after the keep; it was left as it is.`;
          continue;
        }
        await writeAtomic(abs, f.before);
      }
      last.undone = true;
      for (const [k, s] of last.states) {
        const t = takes.get(k);
        if (t) t.view.state = s;
      }
      for (const e of st.entries) if (e.id === last.id) e.undone = true;
      const uid = id("c");
      const files = last.files.map((f) => statOf({ path: f.path, before: f.after, after: f.before }));
      const entry: Entry = { id: uid, at: at(), who: "agent", kind: "undo", text: "Undone.", undoes: last.id, files };
      st.entries.push(entry);
      bump();
      return note ? { change: uid, files, note } : { change: uid, files };
    },

    async comment(req: CommentRequest): Promise<CommentResponse> {
      if (typeof req?.text !== "string" || typeof req.stamp?.src !== "string")
        throw new OnsiteError("bad_request", "A comment needs text and a stamp.");
      const cid = id("m");
      const [file = "", line = "0"] = req.stamp.src.split(":");
      const c: CommentView = {
        id: cid,
        at: at(),
        text: req.text,
        stamp: req.stamp,
        file,
        line: Number(line),
        take: st.shown,
        resolved: false,
      };
      const no = takes.get(st.shown)?.view.no;
      if (no !== undefined) c.takeNo = no;
      st.comments.push(c);
      bump();
      return { id: cid };
    },

    async resolve(req: ResolveRequest) {
      const c = st.comments.find((x) => x.id === req.id);
      if (!c) throw new OnsiteError("not_found", "No such comment.");
      c.resolved = req.resolved === true;
      bump();
    },

    take: (tid) => {
      const t = takes.get(tid);
      return t ? structuredClone(t.take) : undefined;
    },

    shownFiles() {
      const out = new Map<string, string>();
      for (const f of takes.get(st.shown)?.take.files ?? []) if (f.after !== null) out.set(f.path, f.after);
      return out;
    },

    async changes(): Promise<ChangesView> {
      const files = new Map<string, ChangedFile>();
      const openComments = st.comments.filter((c) => !c.resolved);
      for (const t of takes.values()) {
        if (t.view.state !== "open") continue;
        for (const f of t.take.files) {
          const s = statOf(f);
          let cf = files.get(f.path);
          if (!cf) {
            cf = { path: f.path, kind: kindOf(f.path), status: s.status, takes: [], comps: [], comments: [] };
            cf.comments = openComments.filter((c) => c.file === f.path).map((c) => c.id);
            files.set(f.path, cf);
          }
          cf.takes.push({ take: t.take.id, no: t.view.no, added: s.added, removed: s.removed });
        }
      }
      const kinds: FileKind[] = ["pages", "components", "styles", "other"];
      return {
        groups: kinds
          .map((kind) => ({ kind, files: [...files.values()].filter((f) => f.kind === kind) }))
          .filter((g) => g.files.length > 0),
        comments: openComments.filter((c) => !files.has(c.file)).map((c) => c.id),
      };
    },

    async diff(q: DiffQuery): Promise<DiffResponse> {
      const t = takes.get(q.take);
      const f = t?.take.files.find((x) => x.path === q.path);
      if (!f) throw new OnsiteError("not_found", "The take does not change that file.");
      const s = statOf(f);
      const text = unified(q.path, f.before ?? "", f.after ?? "");
      return { take: q.take, path: q.path, diff: text, added: s.added, removed: s.removed };
    },

    async export(req: ExportRequest): Promise<ExportResponse> {
      const parts = ["# Build this change", "", "Onsite stand-in export.", ""];
      for (const tid of req.takes ?? []) {
        const t = takes.get(tid);
        if (!t) throw new OnsiteError("not_found", `No take ${tid}.`);
        parts.push(`## Take ${t.view.no}`, "");
        for (const f of t.take.files) parts.push(fence("diff", f.path, unified(f.path, f.before ?? "", f.after ?? "")));
      }
      for (const cid of req.comments ?? []) {
        const c = st.comments.find((x) => x.id === cid);
        if (c) parts.push(fence("comment", c.id, c.text));
      }
      const markdown = parts.join("\n");
      const filename = `onsite-export-${at().slice(0, 16).replace(/[:T]/g, "-")}.md`;
      if (!req.save) return { markdown, filename };
      const path = `.onsite/exports/${filename}`;
      await writeAtomic(join(root, path), markdown);
      return { markdown, filename, path };
    },

    prefs: async () => ({ ...prefs }),
    async setPrefs(p) {
      if (p?.scheme !== "auto" && p?.scheme !== "dark" && p?.scheme !== "light")
        throw new OnsiteError("bad_request", "The scheme must be auto, dark or light.");
      prefs = { scheme: p.scheme };
      return { ...prefs };
    },

    on(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },

    async close() {
      closed = true;
      abort?.abort();
      listeners.clear();
    },
  };
  return core;
}

/**
 * The four file tools over one run's workspace, for the stand-in. The real
 * tools are `createTools` in @onsite/agent (T-002).
 */
export function standinTools(ws: Workspace): Tool[] {
  const str = (input: unknown, k: string): string => {
    const v = (input as Record<string, unknown> | null)?.[k];
    if (typeof v !== "string") throw new OnsiteError("bad_request", `${k} must be a string.`);
    return v;
  };
  const take = (input: unknown): number => {
    const v = (input as Record<string, unknown> | null)?.take;
    return typeof v === "number" ? v : 1;
  };
  const wrap =
    (f: (input: unknown) => Promise<string>) =>
    async (input: unknown): Promise<ToolResult> => {
      try {
        return { text: await f(input) };
      } catch (e) {
        return { text: (e as Error).message, isError: true };
      }
    };
  const path = { type: "string" };
  return [
    {
      name: "src_list",
      description: "List the files under a source folder.",
      inputSchema: { type: "object", properties: { dir: path }, required: ["dir"] },
      call: wrap(async (i) => (await ws.list(str(i, "dir"))).join("\n")),
    },
    {
      name: "src_read",
      description: "Read a file.",
      inputSchema: { type: "object", properties: { path, take: { type: "number" } }, required: ["path"] },
      call: wrap(async (i) => ws.read(str(i, "path"), (i as { take?: number }).take)),
    },
    {
      name: "src_write",
      description: "Write a whole file into a take.",
      inputSchema: {
        type: "object",
        properties: { path, content: { type: "string" }, take: { type: "number" } },
        required: ["path", "content"],
      },
      call: wrap(async (i) => JSON.stringify(await ws.write(str(i, "path"), str(i, "content"), take(i)))),
    },
    {
      name: "src_edit",
      description: "Replace one exact piece of a file in a take.",
      inputSchema: {
        type: "object",
        properties: { path, old: { type: "string" }, new: { type: "string" }, take: { type: "number" } },
        required: ["path", "old", "new"],
      },
      call: wrap(async (i) => JSON.stringify(await ws.edit(str(i, "path"), str(i, "old"), str(i, "new"), take(i)))),
    },
  ];
}
