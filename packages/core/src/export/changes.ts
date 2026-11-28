// The changes view: every file that the open takes change, grouped by
// kind, with line counts against disk, the components they changed and
// their open comments. Also the diff of one take's file against disk.

import type { ChangedFile, ChangesView, DiffQuery, DiffResponse, FileKind, Scope } from "../contracts.ts";
import { OnsiteError } from "../errors.ts";
import type { Fold } from "../fold.ts";
import { readOpt } from "../workspace.ts";
import { countLines, diffLines, splitLines, unifiedDiff } from "./diff.ts";

const KINDS: readonly FileKind[] = ["pages", "components", "styles", "other"];
const PAGE_FOLDERS = new Set(["pages", "routes", "app"]);

/** The kind of a file: pages under a pages/, routes/ or app/ folder; other .tsx and .jsx are components; styles; other. */
export function fileKind(path: string): FileKind {
  const parts = path.split("/");
  const ext = (parts[parts.length - 1]!.match(/\.[^.]+$/)?.[0] ?? "").toLowerCase();
  const jsx = ext === ".tsx" || ext === ".jsx";
  if (parts.slice(0, -1).some((p) => PAGE_FOLDERS.has(p)) && (jsx || ext === ".ts" || ext === ".js")) return "pages";
  if (jsx) return "components";
  if ([".css", ".scss", ".sass", ".less"].includes(ext)) return "styles";
  return "other";
}

/** The start of a component declaration on one line: its name, or undefined. */
function declared(line: string): string | undefined {
  let m = /^\s*(?:export\s+(?:default\s+)?)?(?:async\s+)?function\s*\*?\s*([A-Z][\w$]*)\s*[<(]/.exec(line);
  if (m) return m[1];
  m = /^\s*(?:export\s+(?:default\s+)?)?class\s+([A-Z][\w$]*)\s+extends\s/.exec(line);
  if (m) return m[1];
  m = /^\s*(?:export\s+)?(?:const|let|var)\s+([A-Z][\w$]*)\s*(?::[^=]*)?=\s*(.*)$/.exec(line);
  if (m) {
    const rest = m[2]!;
    if (
      /^(?:async\b|function\b|\(|(?:React\.)?(?:memo|forwardRef)\b|[a-z_$][\w$]*\s*=>)/.test(rest) ||
      rest.includes("=>")
    ) {
      return m[1];
    }
  }
  return undefined;
}

/**
 * The components of a JSX file that hold the given lines (from 1): a light
 * scan that maps each line to the last component declared at or before it.
 */
export function componentsAt(content: string, lines: readonly number[]): string[] {
  const starts: Array<{ line: number; name: string }> = [];
  content.split("\n").forEach((text, i) => {
    const name = declared(text);
    if (name) starts.push({ line: i + 1, name });
  });
  const out: string[] = [];
  for (const l of [...lines].sort((a, b) => a - b)) {
    let name: string | undefined;
    for (const s of starts) {
      if (s.line > l) break;
      name = s.name;
    }
    if (name && !out.includes(name)) out.push(name);
  }
  return out;
}

/** The lines of after (from 1) that a diff from before touches: each added line, and the line at each removal. */
export function touchedLines(before: string | null, after: string | null): number[] {
  const out: number[] = [];
  let line = 0;
  for (const e of diffLines(splitLines(before), splitLines(after))) {
    if (e.op === "-") {
      out.push(Math.max(1, line));
      continue;
    }
    line++;
    if (e.op === "+") out.push(line);
  }
  return [...new Set(out)];
}

const JSX = /\.(tsx|jsx|js)$/i;

/** The file on disk now; when the scope refuses the path, null. */
async function disk(scope: Scope, path: string): Promise<string | null | undefined> {
  try {
    return await readOpt(scope.writable(path));
  } catch {
    return undefined;
  }
}

export async function buildChanges(fold: Fold, scope: Scope): Promise<ChangesView> {
  const rows = new Map<string, ChangedFile>();
  for (const view of fold.takeViews()) {
    if (view.state !== "open") continue;
    const take = fold.take(view.id)!.take;
    for (const f of take.files) {
      const d = await disk(scope, f.path);
      const now = d === undefined ? f.before : d;
      if (now === f.after) continue;
      let row = rows.get(f.path);
      if (!row) {
        row = {
          path: f.path,
          kind: fileKind(f.path),
          status: now === null ? "added" : f.after === null ? "deleted" : "changed",
          takes: [],
          comps: [],
          comments: [],
        };
        rows.set(f.path, row);
      }
      row.takes.push({ take: view.id, no: view.no, ...countLines(now, f.after) });
      if (f.after !== null && JSX.test(f.path)) {
        for (const c of componentsAt(f.after, touchedLines(now, f.after)))
          if (!row.comps.includes(c)) row.comps.push(c);
      }
    }
  }
  const loose: string[] = [];
  for (const c of fold.commentViews()) {
    if (c.resolved) continue;
    const row = rows.get(c.file);
    if (row) row.comments.push(c.id);
    else loose.push(c.id);
  }
  const groups = KINDS.map((kind) => ({
    kind,
    files: [...rows.values()].filter((r) => r.kind === kind).sort((a, b) => (a.path < b.path ? -1 : 1)),
  })).filter((g) => g.files.length > 0);
  return { groups, comments: loose };
}

export async function buildDiff(fold: Fold, scope: Scope, q: DiffQuery): Promise<DiffResponse> {
  if (typeof q?.take !== "string" || typeof q.path !== "string") {
    throw new OnsiteError("bad_request", "a diff needs a take and a path");
  }
  const t = fold.take(q.take);
  if (!t) throw new OnsiteError("not_found", `no take with the id ${q.take}`);
  const f = t.take.files.find((x) => x.path === q.path);
  if (!f) throw new OnsiteError("not_found", `take ${q.take} does not change ${q.path}`);
  const d = await disk(scope, f.path);
  const { diff, added, removed } = unifiedDiff(f.path, d === undefined ? f.before : d, f.after);
  return { take: q.take, path: q.path, diff, added, removed };
}
