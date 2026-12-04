// The overlay's copy: how it names takes, stamps, steps and runs. Plain
// functions, so tests can check the words.

import type { Entry, FileKind, LiveReply, Stamp, StepView, TakeView } from "@onsite/core";

/** "1 file", "2 files". */
export const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** The file name of a path. */
export const baseName = (path: string) => path.split("/").pop() ?? path;

/** The folder of a path, with a slash at the end, or "". */
export const dirName = (path: string) => {
  const i = path.lastIndexOf("/");
  return i < 0 ? "" : path.slice(0, i + 1);
};

/** The file of a stamp `"<file>:<line>:<col>"`. */
export const fileOf = (src: string) => src.replace(/:\d+(:\d+)?$/, "");

/** The line of a stamp, or "". */
export const lineOf = (src: string) => /:(\d+)(?::\d+)?$/.exec(src)?.[1] ?? "";

/** A stamp as a chip: "ProjectCard.tsx:21". */
export function stampChip(src: string): string {
  const line = lineOf(src);
  return `${baseName(fileOf(src))}${line ? `:${line}` : ""}`;
}

/** Where a stamp points: "ProjectCard · src/components/ProjectCard.tsx:21". */
export function stampWhere(s: Stamp): string {
  const line = lineOf(s.src);
  const at = `${fileOf(s.src)}${line ? `:${line}` : ""}`;
  return s.comp ? `${s.comp} · ${at}` : at;
}

export const takeName = (no: number) => `Take ${no}`;

/** The tag of an ask that waits in the queue, by its place from 0: "Queued · next", "Queued · 2nd". */
export function queuedTag(place: number): string {
  return `Queued · ${["next", "2nd", "3rd"][place] ?? `${place + 1}th`}`;
}

/** "Take 3", "Takes 3 and 4", "Takes 3, 4 and 5". */
export function takesName(nos: number[]): string {
  if (nos.length === 0) return "";
  if (nos.length === 1) return takeName(nos[0]!);
  return `Takes ${nos.slice(0, -1).join(", ")} and ${nos.at(-1)}`;
}

/** A take's label in menus: "Take 2", or "Take 2 · a progress ring". */
export function takeLabel(t: TakeView, withConcept = false): string {
  return withConcept && t.label ? `${takeName(t.no)} · ${t.label}` : takeName(t.no);
}

/**
 * A take's name in a list that can hold takes of more than one ask. Each
 * ask numbers its takes from 1, so the name says the ask's title when the
 * list holds more than one ask: "Take 2", or "Take 2 · Budget". A
 * version after the first says so: "Take 2 v3". `titleOf` names the ask
 * of a run.
 */
export function takeRef(t: TakeView, list: TakeView[], titleOf: (run: string) => string): string {
  const ask = (x: TakeView) => titleOf(x.of);
  const many = new Set(list.map(ask)).size > 1;
  const name = `${takeName(t.no)}${t.version > 1 ? ` v${t.version}` : ""}`;
  return many ? `${name} · ${ask(t)}` : name;
}

/** The tooltip word of a stale take: its files changed on disk after it was made. */
export const STALE_TIP = "Older code";

// ─── The take bar ────────────────────────────────────────────────

/**
 * The first line of a take tag's tooltip, also its aria-label. Ready:
 * "Take 2 · a ring". Being written: the step, such as "Writing take 2 ·
 * Card.tsx", or "Take 2 · Reading Card.tsx". Waiting: "Take 3 · a bigger
 * title · waits its turn". Gone: "Take 2 · skipped".
 */
export function tagTip(
  no: number,
  state: "wait" | "writing" | "ready" | "gone",
  opts: { label?: string; step?: string; why?: string; stopped?: boolean; stale?: boolean } = {},
): string {
  const name = takeName(no);
  const label = opts.label ? ` · ${opts.label}` : "";
  if (state === "writing" && opts.step) {
    const named = opts.step.startsWith(`Writing take ${no} `) || opts.step.startsWith(`Editing take ${no} `);
    return named ? opts.step : `${name} · ${opts.step}`;
  }
  if (state === "gone") return `${name} · ${opts.why ?? "stopped"}`;
  if (state === "wait") return `${name}${label} · waits its turn`;
  if (state === "writing") return `${name}${label} · being written`;
  return [`${name}${label}`, opts.stopped ? "stopped" : "", opts.stale ? STALE_TIP : ""].filter(Boolean).join(" · ");
}

/** Why ✕ or ✓ is off: the page shows the original, or the shown take is not ready yet. */
const offTip = (verb: string, no: number, original: boolean) =>
  original || no === 0 ? `Show a ready take to ${verb} it` : `Take ${no} is not ready yet`;

/** What ✓ in the take bar says: what it keeps, and that it stops the run while the run works. */
export function keepTip(no: number, on: boolean, running: boolean, original: boolean): string {
  if (!on) return offTip("keep", no, original);
  return running ? `Keep take ${no} and stop the rest` : `Keep take ${no}: write it to your files`;
}

/** What ✕ in the take bar says: what it skips, and that the run goes on while it works. */
export function skipTip(no: number, on: boolean, running: boolean, original: boolean): string {
  if (!on) return offTip("skip", no, original);
  return running ? `Skip take ${no}. The run goes on.` : `Skip take ${no}. No file changes.`;
}

/** The question before the overlay shows a stale take: "Take 2 was made on an older version of styles.css. Showing it may break the page." */
export function staleQuestion(t: TakeView): string {
  return `${takeName(t.no)} was made on an older version of ${fileNames(t.stale ?? [])}. Showing it may break the page.`;
}

/** "a.tsx", "a.tsx and b.css", "a.tsx, b.css and c.ts": the file names of paths. */
export function fileNames(paths: readonly string[]): string {
  const names = paths.map(baseName);
  return names.length < 2 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
}

/**
 * The note on a shown take whose files a newer ask's shown take also
 * changes: "Chart holds styles.css". The page shows the newer ask's
 * version of those files. `titleOf` names the ask of a run. Null when no
 * file is covered.
 */
export function coverNote(
  t: TakeView,
  all: readonly TakeView[],
  titleOf: (run: string) => string,
): { text: string; title: string } | null {
  if (!t.covered?.length) return null;
  const byAsk = new Map<string, { take: TakeView | undefined; paths: string[] }>();
  for (const c of t.covered) {
    const by = all.find((x) => x.id === c.by);
    const name = by ? titleOf(by.of) : "";
    const g = byAsk.get(name) ?? { take: by, paths: [] };
    g.paths.push(c.path);
    byAsk.set(name, g);
  }
  const named = (n: string) => n || "a newer ask";
  const files = fileNames(t.covered.map((c) => c.path));
  const first = [...byAsk.keys()][0]!;
  const text = byAsk.size === 1 ? `${capital(named(first))} holds ${files}` : `Newer asks hold ${files}`;
  const why = [...byAsk].map(
    ([n, g]) =>
      `${fileNames(g.paths)} shows ${g.take && n ? `${takeName(g.take.no)} of ${n}` : named(n)}, which is newer.`,
  );
  const fix =
    byAsk.size === 1
      ? `Show the original for ${named(first)} to see ${takeName(t.no)}'s version.`
      : `Show the original for those asks to see ${takeName(t.no)}'s version.`;
  return { text, title: [...why, fix].join(" ") };
}

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** The toast when a shown take went stale: "Take 8 was made on an older version of Invoices.tsx, so Onsite shows the original." */
export function staleToast(t: TakeView): string {
  return `${takeName(t.no)} was made on an older version of ${fileNames(t.stale ?? [])}, so Onsite shows the original.`;
}

/** One step line: "Read ProjectCard.tsx", "ProjectCard.tsx · lines 21–27", "Looked at the page". */
export function stepText(s: StepView, manyTakes: boolean): string {
  if (s.tool === "page_look") return lookText(s);
  if (s.tool === "src_read") return `Read ${baseName(s.path)}`;
  if (s.tool === "src_list") return `Listed ${s.path || "the source folder"}`;
  let lines = "";
  if (s.from !== undefined && s.to !== undefined) {
    if (s.from > s.to) lines = ` · removed lines at ${s.from}`;
    else if (s.from === s.to) lines = ` · line ${s.from}`;
    else lines = ` · lines ${s.from}–${s.to}`;
  }
  const take = manyTakes && s.take ? ` · ${takeName(s.take)}` : "";
  return `${baseName(s.path)}${lines}${take}`;
}

/** After this long with no data from Claude, the step line says that the run waits for Claude. */
export const QUIET_SHOW_MS = 30_000;

/** A time as a clock: "0:45", "4:15". */
export function clock(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  if (!Number.isFinite(s)) return "";
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/** The size of a call's input: "0.4 kB", "2.1 kB", "12 kB". */
/** A token count in short: "800", "4.2k", "12k". */
export function tokenCount(n: number): string {
  if (n < 1000) return String(Math.round(n));
  const k = n / 1000;
  return `${k < 10 ? k.toFixed(1).replace(/\.0$/, "") : Math.round(k)}k`;
}

export function size(chars: number): string {
  const kb = chars / 1000;
  return `${kb < 10 ? kb.toFixed(1) : Math.round(kb)} kB`;
}

/** True when no data came from Claude for QUIET_SHOW_MS: the step line says that the run waits for Claude. */
export function isQuiet(live: LiveReply | undefined, now = Date.now()): boolean {
  const at = Date.parse(live?.dataAt ?? "");
  return Number.isFinite(at) && now - at >= QUIET_SHOW_MS;
}

/**
 * What a working run does now that the log does not show yet, or "":
 * "Waiting for Claude · 0:45" when no data came for QUIET_SHOW_MS;
 * "Writing ActionBar.tsx · 12 kB", "Editing ActionBar.tsx · 3 kB" or
 * "Writing a file · 2 kB" while the model writes a file tool's input;
 * "Thinking…". With more than one take, a write names its take:
 * "Writing take 2 · ActionBar.tsx · 12 kB".
 */
export function liveStepText(live: LiveReply | undefined, manyTakes: boolean, now = Date.now()): string {
  const at = Date.parse(live?.dataAt ?? "");
  if (isQuiet(live, now)) return `Waiting for Claude · ${clock(now - at)}`;
  const s = live?.step;
  if (s?.type === "thinking") return s.tokens ? `Thinking · ${tokenCount(s.tokens)} tokens` : "Thinking…";
  if (s?.type === "retrying") return `Claude is busy · trying again, ${s.attempt} of ${s.max}`;
  if (s?.type === "tool") {
    const file = s.path ? baseName(s.path) : "";
    const what =
      s.tool === "src_read"
        ? `Reading ${file || "a file"}`
        : s.tool === "src_list"
          ? `Listing ${s.path || "the source folders"}`
          : s.tool === "src_write" || s.tool === "src_edit"
            ? `Saving ${file || "a file"}`
            : s.tool === "take_note"
              ? "Writing the take's note"
              : s.tool === "skill_read"
                ? "Reading a skill"
                : "Looking at the page";
    const ms = now - Date.parse(s.since);
    return Number.isFinite(ms) && ms >= 5000 ? `${what} · ${clock(ms)}` : what;
  }
  if (s?.type !== "writing") return "";
  const verb = s.tool === "src_edit" ? "Editing" : "Writing";
  const file = s.path ? baseName(s.path) : "a file";
  const what = manyTakes && s.take ? `${verb} take ${s.take} · ${file}` : `${verb} ${file}`;
  return s.chars > 0 ? `${what} · ${size(s.chars)}` : what;
}

/** A look's step line: "Looked at the page", or why it has no picture. */
export function lookText(s: StepView): string {
  if (s.missed) return `Looked at the page: no picture, ${s.missed.charAt(0).toLowerCase()}${s.missed.slice(1)}`;
  return "Looked at the page";
}

/** The name of a look's picture, for its thumbnail and the full view: "The window", "Element 2". */
export function shotName(kind: "page" | "element", file: string): string {
  if (kind === "page") return "The window";
  const n = /-el(\d+)\.jpg$/.exec(file)?.[1];
  return n ? `Element ${n}` : "An element";
}

/** "9.4 s" from two ISO times, or "". */
export function duration(from?: string, to?: string): string {
  const ms = Date.parse(to ?? "") - Date.parse(from ?? "");
  if (!Number.isFinite(ms) || ms < 0) return "";
  return ms < 60_000
    ? `${(ms / 1000).toFixed(1)} s`
    : `${Math.floor(ms / 60_000)} min ${Math.round((ms % 60_000) / 1000)} s`;
}

/** "$0.07". */
export const cost = (usd?: number) =>
  usd === undefined ? "" : `$${usd < 0.01 && usd > 0 ? usd.toFixed(3) : usd.toFixed(2)}`;

/** The files that a set of takes touches, counted once each. */
export function fileCount(takes: TakeView[]): number {
  return new Set(takes.flatMap((t) => t.files.map((f) => f.path))).size;
}

/** The line under a finished run: "Take 1 · 3 files · 9.4 s · $0.07". */
export function doneMeta(reply: Entry, ask: Entry | undefined, takes: TakeView[]): string {
  const nos = reply.takes ?? [];
  // The reply's ID is its run's: each run numbers its takes from 1.
  const made = takes.filter((t) => t.of === reply.id && nos.includes(t.no));
  const files = reply.files?.length ?? fileCount(made);
  // A refine makes one take: the next version of a take.
  const v = made.length === 1 && made[0]!.version > 1 ? ` v${made[0]!.version}` : "";
  const parts = [nos.length ? `${takesName(nos)}${v}` : "No take", files ? plural(files, "file") : ""];
  parts.push(duration(ask?.at, reply.at), cost(reply.costUSD));
  return parts.filter(Boolean).join(" · ");
}

/** The line under a stopped run. */
export function stoppedMeta(reply: Entry, takes: TakeView[]): string {
  const nos = reply.takes ?? [];
  const files = fileCount(takes.filter((t) => t.of === reply.id && nos.includes(t.no)));
  if (!nos.length || !files) return "Stopped before any change";
  const who = nos.length === 1 ? takeName(nos[0]!) : "The takes";
  const keep = nos.length === 1 ? "keeps" : "keep";
  return `Stopped · ${who} ${keep} the ${plural(files, "file")} written so far`;
}

/** The line of a keep, a skip or an undo in the thread. */
export function changeLine(e: Entry): string {
  const take = e.take ? takeName(e.take) : "the take";
  const files = e.files?.length ?? 0;
  if (e.kind === "keep") return `Kept ${take}${files ? ` · ${plural(files, "file")} written` : ""}`;
  if (e.kind === "skip") return `Skipped ${take} · no file changed`;
  return "Undone";
}

export const KIND_TITLE: Record<FileKind, string> = {
  pages: "Pages",
  components: "Components",
  styles: "Styles",
  other: "Other",
};
