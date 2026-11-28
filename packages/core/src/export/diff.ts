// A small line diff: Myers' O(ND) algorithm, the line counts, the lines
// that one write changed, and a unified diff. No dependency.

import type { FileChange, FileStat, LineRange } from "../contracts.ts";

/** One line of a diff: kept, removed or added. The line keeps its "\n", if it had one. */
export interface Edit {
  op: "=" | "-" | "+";
  line: string;
}

/** Above this many differences, the middle of the files counts as replaced whole. It caps time and memory. */
const MAX_D = 2000;

/** Splits text into lines. Each line keeps its "\n"; the last line has none when the text does not end with one. */
export function splitLines(text: string | null): string[] {
  if (text === null || text === "") return [];
  return text.split(/(?<=\n)/);
}

/** The edits that turn a into b, in order. */
export function diffLines(a: readonly string[], b: readonly string[]): Edit[] {
  let head = 0;
  while (head < a.length && head < b.length && a[head] === b[head]) head++;
  let tail = 0;
  while (tail < a.length - head && tail < b.length - head && a[a.length - 1 - tail] === b[b.length - 1 - tail]) tail++;
  const out: Edit[] = [];
  for (let i = 0; i < head; i++) out.push({ op: "=", line: a[i]! });
  out.push(...middle(a.slice(head, a.length - tail), b.slice(head, b.length - tail)));
  for (let i = a.length - tail; i < a.length; i++) out.push({ op: "=", line: a[i]! });
  return out;
}

/** Myers' algorithm on the part of the files that differs. */
function middle(a: readonly string[], b: readonly string[]): Edit[] {
  const n = a.length;
  const m = b.length;
  if (n === 0) return b.map((line) => ({ op: "+", line }));
  if (m === 0) return a.map((line) => ({ op: "-", line }));
  const max = n + m;
  const off = max + 1;
  const v = new Int32Array(2 * max + 3);
  // trace[d] holds v[off-d .. off+d] as it was before round d.
  const trace: Int32Array[] = [];
  for (let d = 0; d <= Math.min(max, MAX_D); d++) {
    trace.push(v.slice(off - d, off + d + 1));
    for (let k = -d; k <= d; k += 2) {
      let x = k === -d || (k !== d && v[off + k - 1]! < v[off + k + 1]!) ? v[off + k + 1]! : v[off + k - 1]! + 1;
      let y = x - k;
      while (x < n && y < m && a[x] === b[y]) {
        x++;
        y++;
      }
      v[off + k] = x;
      if (x >= n && y >= m) return backtrack(trace, a, b);
    }
  }
  // Too many differences: count the middle as replaced whole.
  return [...a.map((line): Edit => ({ op: "-", line })), ...b.map((line): Edit => ({ op: "+", line }))];
}

function backtrack(trace: Int32Array[], a: readonly string[], b: readonly string[]): Edit[] {
  const out: Edit[] = [];
  let x = a.length;
  let y = b.length;
  for (let d = trace.length - 1; d >= 0; d--) {
    const row = trace[d]!;
    const at = (k: number) => row[k + d]!;
    const k = x - y;
    const prevK = k === -d || (k !== d && at(k - 1) < at(k + 1)) ? k + 1 : k - 1;
    const prevX = d === 0 ? 0 : at(prevK);
    const prevY = d === 0 ? 0 : prevX - prevK;
    while (x > prevX && y > prevY) {
      out.push({ op: "=", line: a[x - 1]! });
      x--;
      y--;
    }
    if (d > 0) {
      if (x === prevX) out.push({ op: "+", line: b[y - 1]! });
      else out.push({ op: "-", line: a[x - 1]! });
    }
    x = prevX;
    y = prevY;
  }
  return out.reverse();
}

/** Lines added and removed from before to after. */
export function countLines(before: string | null, after: string | null): { added: number; removed: number } {
  let added = 0;
  let removed = 0;
  for (const e of diffLines(splitLines(before), splitLines(after))) {
    if (e.op === "+") added++;
    else if (e.op === "-") removed++;
  }
  return { added, removed };
}

/** The stat of one file as the overlay shows it. */
export function fileStat(f: FileChange): FileStat {
  const status = f.before === null ? "added" : f.after === null ? "deleted" : "changed";
  return { path: f.path, status, ...countLines(f.before, f.after) };
}

/**
 * The lines of after that differ from before: all but the lines they share
 * at the start and at the end. From > to means the write only removed
 * lines, before line `from`. Port of Loupe's changedLines.
 */
export function changedLines(before: string, after: string): LineRange {
  const a = before.split("\n");
  const b = after.split("\n");
  let head = 0;
  while (head < a.length && head < b.length && a[head] === b[head]) head++;
  let tail = 0;
  while (tail < a.length - head && tail < b.length - head && a[a.length - 1 - tail] === b[b.length - 1 - tail]) tail++;
  return { from: head + 1, to: b.length - tail };
}

/** The lines of after (from 1) that the diff from before adds. */
export function addedLines(before: string | null, after: string | null): number[] {
  const out: number[] = [];
  let line = 0;
  for (const e of diffLines(splitLines(before), splitLines(after))) {
    if (e.op === "-") continue;
    line++;
    if (e.op === "+") out.push(line);
  }
  return out;
}

/** A unified diff of one file, with 3 lines of context, and its counts. Empty when the files are the same. */
export function unifiedDiff(
  path: string,
  before: string | null,
  after: string | null,
  context = 3,
): { diff: string; added: number; removed: number } {
  const edits = diffLines(splitLines(before), splitLines(after));
  let added = 0;
  let removed = 0;
  for (const e of edits) {
    if (e.op === "+") added++;
    else if (e.op === "-") removed++;
  }
  if (added === 0 && removed === 0) return { diff: "", added, removed };

  // Each edit's line numbers in the old and the new file.
  const pos: Array<{ a: number; b: number }> = [];
  let ai = 0;
  let bi = 0;
  for (const e of edits) {
    pos.push({ a: ai, b: bi });
    if (e.op !== "+") ai++;
    if (e.op !== "-") bi++;
  }
  const changed = edits.map((e, i) => (e.op === "=" ? -1 : i)).filter((i) => i >= 0);
  const hunks: Array<[number, number]> = [];
  for (const i of changed) {
    const start = Math.max(0, i - context);
    const end = Math.min(edits.length, i + context + 1);
    const last = hunks[hunks.length - 1];
    if (last && start <= last[1]) last[1] = Math.max(last[1], end);
    else hunks.push([start, end]);
  }

  const out: string[] = [
    `--- ${before === null ? "/dev/null" : `a/${path}`}`,
    `+++ ${after === null ? "/dev/null" : `b/${path}`}`,
  ];
  for (const [start, end] of hunks) {
    const part = edits.slice(start, end);
    const oldLen = part.filter((e) => e.op !== "+").length;
    const newLen = part.filter((e) => e.op !== "-").length;
    const p = pos[start]!;
    const oldStart = oldLen === 0 ? p.a : p.a + 1;
    const newStart = newLen === 0 ? p.b : p.b + 1;
    out.push(`@@ -${range(oldStart, oldLen)} +${range(newStart, newLen)} @@`);
    for (const e of part) {
      const mark = e.op === "=" ? " " : e.op;
      if (e.line.endsWith("\n")) out.push(mark + e.line.slice(0, -1));
      else out.push(mark + e.line, "\\ No newline at end of file");
    }
  }
  return { diff: `${out.join("\n")}\n`, added, removed };
}

function range(start: number, len: number): string {
  return len === 1 ? `${start}` : `${start},${len}`;
}
