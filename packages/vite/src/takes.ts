// The shown takes. A take is a set of file overlays that the core holds in
// its log; no take file is ever on disk. Each run shows one of its takes
// or the original (T-019). The plugin serves the shown takes' version of
// each file they overlay, so a switch is an HMR update of those modules
// only, not a page reload. Ported from Loupe (T-195).

import { dirname, isAbsolute, join, resolve, sep } from "node:path";

/** The extensions that an import without one may name, in Vite's order. */
const exts = [".tsx", ".ts", ".jsx", ".js", ".mjs", ".json", ".css"];

/** Says whether an absolute path is inside one of the source folders (absolute). */
export function inFolders(abs: string, folders: readonly string[]): boolean {
  return folders.some((f) => abs.startsWith(f + sep));
}

/**
 * Turns the core's files (root-relative path to contents) into absolute
 * paths in the source folders. It drops a path that is absolute, has "..",
 * or is outside the source folders: the core checks these too, and the
 * plugin trusts only its own folders.
 */
export function toFiles(
  root: string,
  folders: readonly string[],
  files: Iterable<readonly [string, string]>,
): Map<string, string> {
  const out = new Map<string, string>();
  for (const [path, content] of files) {
    if (typeof path !== "string" || typeof content !== "string") continue;
    if (isAbsolute(path) || path.split("/").includes("..")) continue;
    const abs = resolve(root, path);
    if (!inFolders(abs, folders)) continue;
    out.set(abs, content);
  }
  return out;
}

/**
 * Holds what the app shows: the IDs of the shown takes, one per run at
 * most (T-019), and the files they serve together, by absolute path.
 */
export class Shown {
  ids: string[] = [];
  private files = new Map<string, string>();

  /**
   * Shows takes `ids` with the files they serve together (none for the
   * original). It returns the files whose served contents change: where
   * the old files and the new files differ. Only their modules need an
   * update, so a switch of one run's take leaves the other runs' files.
   */
  set(ids: string[], files: Map<string, string>): string[] {
    const changed: string[] = [];
    for (const f of new Set([...this.files.keys(), ...files.keys()])) {
      if (this.files.get(f) !== files.get(f)) changed.push(f);
    }
    this.ids = [...ids];
    this.files = files;
    return changed.sort();
  }

  /** Returns the served contents of the file, or undefined for the disk's. */
  get(file: string): string | undefined {
    return this.files.get(file);
  }

  /** Returns the files that the shown takes serve. */
  paths(): string[] {
    return [...this.files.keys()];
  }

  /**
   * Finds a file that the take adds, for a relative import in importer:
   * "./Note" finds Note.tsx or Note/index.tsx. It returns null for a file
   * on disk, which Vite resolves itself.
   */
  resolveNew(source: string, importer: string, exists: (p: string) => boolean): string | null {
    if (!source.startsWith("./") && !source.startsWith("../")) return null;
    const base = resolve(dirname(importer), source.replace(/[?#].*$/, ""));
    const tries = [base, ...exts.map((e) => base + e), ...exts.map((e) => join(base, `index${e}`))];
    for (const p of tries) {
      if (this.files.has(p)) return exists(p) ? null : p;
      if (exists(p)) return null;
    }
    return null;
  }
}
