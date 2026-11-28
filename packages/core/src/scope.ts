// The path scope of one app: what the agent may read and write. Port of
// Loupe's internal/inapp/scope.go, for several source folders and with
// read-only rule files and Markdown docs.

import { existsSync, lstatSync, readdirSync, realpathSync, statSync } from "node:fs";
import { readdir, stat } from "node:fs/promises";
import path from "node:path";
import { MAX_FILE, type Scope } from "./contracts.ts";
import { OnsiteError } from "./errors.ts";

/** The file types the agent may read and write: source and style. */
const SOURCE = new Set([
  ".tsx",
  ".ts",
  ".jsx",
  ".js",
  ".mjs",
  ".cjs",
  ".mts",
  ".cts",
  ".css",
  ".scss",
  ".sass",
  ".less",
  ".json",
  ".svg",
]);

/** The rule files that rulesFor looks for in each folder. */
const RULES = ["AGENTS.md", "CLAUDE.md"];

/** The most files one list returns. */
const MAX_LIST = 300;

function refuse(rel: string, why: string): never {
  throw new OnsiteError("out_of_scope", `${JSON.stringify(rel)} is outside what Onsite may touch: ${why}`);
}

/**
 * Checks a path as the agent or the page names it, such as
 * "src/components/Card.tsx", and returns it cleaned. It refuses an empty
 * path, an absolute path, "..", a backslash, a hidden name and
 * node_modules.
 */
export function cleanPath(rel: string): string {
  if (typeof rel !== "string" || rel === "" || rel.includes("\0") || rel.includes("\\")) refuse(rel, "not a path");
  if (path.posix.isAbsolute(rel) || path.win32.isAbsolute(rel) || /^[a-zA-Z]:/.test(rel)) {
    refuse(rel, "it is absolute; name it from the app folder, such as src/App.tsx");
  }
  if (rel.split("/").includes("..")) refuse(rel, "it has ..");
  const c = path.posix.normalize(rel).replace(/\/+$/, "");
  if (c === "." || c === "") return ".";
  for (const el of c.split("/")) {
    if (el.startsWith(".") || el === "node_modules") refuse(rel, "it names a hidden file or node_modules");
  }
  return c;
}

const within = (root: string, p: string) => p === root || p.startsWith(root + path.sep);

function realOrSelf(p: string): string {
  try {
    return realpathSync(p);
  } catch {
    return p;
  }
}

/**
 * Makes the scope of the app at root, with source folders src (relative to
 * root; default ["src"]). A source folder that does not exist yet is
 * allowed; one that leaves root through a link is refused.
 */
export function createScope(root: string, src: readonly string[] = ["src"]): Scope {
  const given = path.resolve(root);
  const real = realOrSelf(given);
  const folders = [...new Set(src.map((s) => cleanPath(s)))];
  if (folders.length === 0) throw new OnsiteError("bad_request", "Onsite needs at least one source folder");
  const srcs = folders.map((rel) => {
    if (rel === ".") throw new OnsiteError("bad_request", "a source folder cannot be the root itself");
    const abs = realOrSelf(path.join(real, rel));
    if (!within(real, abs)) throw new OnsiteError("bad_request", `the source folder ${rel} leaves the root`);
    return { rel, abs };
  });

  /** The real path of a clean path, when its deepest existing folder (links resolved) is inside base. */
  function resolve(c: string, base: string, rel: string): string {
    const abs = path.join(real, ...c.split("/"));
    let dir = path.dirname(abs);
    for (;;) {
      if (existsSync(dir)) {
        const r = realpathSync(dir);
        if (!within(base, r)) refuse(rel, "it leaves its folder through a link");
        return path.join(r, path.relative(dir, abs));
      }
      const up = path.dirname(dir);
      if (up === dir) refuse(rel, "no such folder");
      dir = up;
    }
  }

  /** Refuses a file that is a link or larger than MAX_FILE. */
  function checkFile(abs: string, rel: string): void {
    let st: ReturnType<typeof lstatSync>;
    try {
      st = lstatSync(abs);
    } catch {
      return; // A new file.
    }
    if (st.isSymbolicLink()) refuse(rel, "it is a symbolic link");
    if (st.isDirectory()) refuse(rel, "it is a folder");
    if (st.size > MAX_FILE) {
      throw new OnsiteError("too_large", `${rel} is larger than ${MAX_FILE / 1024} KB`);
    }
  }

  function folderOf(c: string): { rel: string; abs: string } | undefined {
    return srcs.find((s) => c.startsWith(`${s.rel}/`));
  }

  const scope: Scope = {
    root: real,
    src: folders,

    writable(rel) {
      const c = cleanPath(rel);
      const folder = folderOf(c);
      if (!folder) refuse(rel, `it is not in a source folder (${folders.join(", ")})`);
      if (!SOURCE.has(path.posix.extname(c).toLowerCase())) refuse(rel, "it is not a source or style file");
      const abs = resolve(c, folder.abs, rel);
      checkFile(abs, rel);
      return abs;
    },

    readable(rel) {
      const c = cleanPath(rel);
      if (path.posix.extname(c).toLowerCase() !== ".md") return scope.writable(rel);
      const abs = resolve(c, real, rel);
      checkFile(abs, rel);
      return abs;
    },

    async list(dir) {
      const c = dir === "" ? "." : cleanPath(dir);
      const starts: Array<{ abs: string; rel: string }> = [];
      if (c === ".") {
        starts.push(...srcs);
      } else {
        const folder = srcs.find((s) => s.rel === c) ?? folderOf(c);
        if (!folder) refuse(dir, `it is not in a source folder (${folders.join(", ")})`);
        const abs = path.join(real, ...c.split("/"));
        if (!existsSync(abs)) return [];
        const r = realpathSync(abs);
        if (!within(folder.abs, r)) refuse(dir, "it leaves its folder through a link");
        starts.push({ abs: r, rel: c });
      }
      const out: string[] = [];
      const walk = async (abs: string, rel: string): Promise<void> => {
        let names: import("node:fs").Dirent[];
        try {
          names = await readdir(abs, { withFileTypes: true });
        } catch {
          return;
        }
        names.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
        for (const d of names) {
          if (out.length >= MAX_LIST) return;
          if (d.name.startsWith(".") || d.name === "node_modules" || d.isSymbolicLink()) continue;
          if (d.isDirectory()) await walk(path.join(abs, d.name), `${rel}/${d.name}`);
          else if (d.isFile()) out.push(`${rel}/${d.name}`);
        }
      };
      for (const s of starts) await walk(s.abs, s.rel);
      return out.sort();
    },

    rel(abs) {
      for (const base of new Set([real, given])) {
        if (!within(base, abs)) continue;
        const r = path.relative(base, abs).split(path.sep).join("/");
        if (folderOf(r)) return r;
      }
      const r = realOrSelf(abs);
      if (r !== abs && within(real, r)) {
        const rr = path.relative(real, r).split(path.sep).join("/");
        if (folderOf(rr)) return rr;
      }
      return null;
    },

    async rulesFor(files) {
      const dirs: string[] = ["."];
      for (const f of files) {
        let c: string;
        try {
          c = cleanPath(f);
        } catch {
          continue;
        }
        const parts = c.split("/").slice(0, -1);
        for (let i = 1; i <= parts.length; i++) dirs.push(parts.slice(0, i).join("/"));
      }
      const out: string[] = [];
      for (const d of [...new Set(dirs)]) {
        for (const name of RULES) {
          const rel = d === "." ? name : `${d}/${name}`;
          try {
            const abs = scope.readable(rel);
            if ((await stat(abs)).isFile()) out.push(rel);
          } catch {
            // No rule file here, or not one Onsite may read.
          }
        }
      }
      return out;
    },
  };
  return scope;
}

/** The Markdown docs in root and in root/docs, for the export: names only. At most 20. */
export function docsIn(root: string): string[] {
  const out: string[] = [];
  const add = (dir: string, prefix: string, depth: number) => {
    let names: import("node:fs").Dirent[];
    try {
      names = readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    names.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
    for (const d of names) {
      if (out.length >= 20) return;
      if (d.name.startsWith(".") || d.name === "node_modules") continue;
      if (d.isFile() && d.name.toLowerCase().endsWith(".md")) {
        const p = path.join(dir, d.name);
        if (statSync(p).size <= MAX_FILE) out.push(prefix + d.name);
      } else if (d.isDirectory() && depth > 0) {
        add(path.join(dir, d.name), `${prefix}${d.name}/`, depth - 1);
      }
    }
  };
  add(root, "", 0);
  add(path.join(root, "docs"), "docs/", 2);
  return out;
}
