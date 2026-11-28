// Claude skills: folders with a SKILL.md, in the project's .claude/skills
// and in the developer's ~/.claude/skills. Onsite lists them, and the agent
// reads a turned-on skill's files with the skill_read tool. Onsite never
// runs a skill's scripts: it has no shell.
//
// Discovery never follows a symbolic link out of a skills folder, and the
// reader never follows one out of a skill's folder.

import { existsSync } from "node:fs";
import { lstat, readdir, readFile, realpath, stat } from "node:fs/promises";
import path from "node:path";
import { MAX_FILE, type Prefs, type SkillInfo } from "./contracts.ts";
import { OnsiteError } from "./errors.ts";

/** The form of a skill's name, from its front matter. */
const NAME = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;
/** The longest description that Onsite keeps, in characters. */
const MAX_DESCRIPTION = 1024;
/** The most skills that one skills folder gives. */
const MAX_PER_FOLDER = 100;
/** The most files that a skill's file list names. */
const MAX_FILES = 50;

/** A skill that discovery found: what the menu shows, and its real folder. */
export interface FoundSkill {
  info: SkillInfo;
  /** The skill's folder, absolute, with links resolved. */
  dir: string;
}

/**
 * Reads the turned-on skills of one run. Core makes it; the agent
 * package's skill_read tool calls it. Each method throws an OnsiteError on
 * a refusal.
 */
export interface SkillReader {
  /** The turned-on skills. */
  readonly skills: readonly SkillInfo[];
  /** A text file of a turned-on skill, by ID (or by name, when one skill has it). Without file: its SKILL.md. */
  read(skill: string, file?: string): Promise<string>;
  /** The other files in a turned-on skill's folder, relative to it, sorted. */
  files(skill: string): Promise<string[]>;
}

/**
 * The fields of the YAML front matter at the top of a SKILL.md: simple
 * `key: value` lines between two `---` lines. A value may be quoted, or a
 * folded (`>`) or literal (`|`) block of indented lines. Nested values are
 * left out. Returns null when the text has no front matter.
 */
export function frontMatter(text: string): Record<string, string> | null {
  const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/);
  if (lines[0]?.trim() !== "---") return null;
  const end = lines.findIndex((l, i) => i > 0 && (l.trim() === "---" || l.trim() === "..."));
  if (end < 0) return null;
  const out: Record<string, string> = {};
  for (let i = 1; i < end; i++) {
    const m = /^([A-Za-z_][\w-]*)\s*:(?:\s+(.*))?$/.exec(lines[i]!);
    if (!m) continue;
    const key = m[1]!;
    const raw = (m[2] ?? "").trim();
    if (/^[>|][+-]?$/.test(raw)) {
      const block: string[] = [];
      while (i + 1 < end && (/^\s+\S/.test(lines[i + 1]!) || lines[i + 1]!.trim() === "")) {
        block.push(lines[++i]!.trim());
      }
      out[key] = raw.startsWith(">") ? block.filter((l) => l !== "").join(" ") : block.join("\n").trim();
    } else if (raw.startsWith('"') && raw.endsWith('"') && raw.length >= 2) {
      out[key] = raw.slice(1, -1).replace(/\\(["\\n])/g, (_, c: string) => (c === "n" ? "\n" : c));
    } else if (raw.startsWith("'") && raw.endsWith("'") && raw.length >= 2) {
      out[key] = raw.slice(1, -1).replace(/''/g, "'");
    } else {
      out[key] = raw.replace(/\s+#.*$/, "");
    }
  }
  return out;
}

const within = (base: string, p: string) => p === base || p.startsWith(base + path.sep);

async function realOrNull(p: string): Promise<string | null> {
  try {
    return await realpath(p);
  } catch {
    return null;
  }
}

/**
 * The folders whose .claude/skills hold project skills: the Vite root and
 * each folder above it, up to the folder that holds .git. Without a .git
 * above it, the Vite root only. Nearest first.
 */
export function projectFolders(root: string): string[] {
  const out: string[] = [];
  let dir = path.resolve(root);
  for (;;) {
    out.push(dir);
    if (existsSync(path.join(dir, ".git"))) return out;
    const up = path.dirname(dir);
    if (up === dir) return [path.resolve(root)];
    dir = up;
  }
}

/** Reads the name and description of the skill in dir (real). Null when its SKILL.md is missing or not valid. */
async function readSkillFile(dir: string): Promise<{ name: string; description: string } | null> {
  const file = path.join(dir, "SKILL.md");
  try {
    const st = await lstat(file);
    if (st.isSymbolicLink()) {
      const real = await realOrNull(file);
      if (!real || !within(dir, real)) return null;
    }
    const s = await stat(file);
    if (!s.isFile() || s.size > MAX_FILE) return null;
    const fm = frontMatter(await readFile(file, "utf8"));
    const name = fm?.name?.trim() ?? "";
    const description = (fm?.description ?? "").replace(/\s+/g, " ").trim();
    if (!NAME.test(name) || description === "") return null;
    return {
      name,
      description: description.length > MAX_DESCRIPTION ? `${description.slice(0, MAX_DESCRIPTION - 1)}…` : description,
    };
  } catch {
    return null;
  }
}

/** The skill folders one level deep in a skills folder, as real paths, sorted by name. Links that leave it are left out. */
async function skillFolders(skillsDir: string): Promise<Array<{ name: string; dir: string }>> {
  const base = await realOrNull(skillsDir);
  if (!base) return [];
  let entries: import("node:fs").Dirent[];
  try {
    entries = await readdir(base, { withFileTypes: true });
  } catch {
    return [];
  }
  entries.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  const out: Array<{ name: string; dir: string }> = [];
  for (const e of entries) {
    if (out.length >= MAX_PER_FOLDER) break;
    if (e.name.startsWith(".") || e.name === "node_modules") continue;
    const abs = path.join(base, e.name);
    if (e.isDirectory()) {
      out.push({ name: e.name, dir: abs });
    } else if (e.isSymbolicLink()) {
      const real = await realOrNull(abs);
      if (!real || real === base || !within(base, real)) continue;
      if ((await stat(real).catch(() => null))?.isDirectory()) out.push({ name: e.name, dir: real });
    }
  }
  return out;
}

/** Options of discoverSkills. */
export interface DiscoverOptions {
  /** The Vite root, absolute. */
  root: string;
  /** The developer's home folder. */
  home: string;
  /** The toggles from the prefs. */
  prefs?: Prefs["skills"];
}

/**
 * Finds the skills of the project and of the developer. A skill's ID is
 * `project:<name>` or `user:<name>`; when two folders of one source give
 * the same name, the first wins (the nearest project folder, then by
 * folder name). A skill is on by its toggle in the prefs, else by its
 * default: project skills on, user skills off.
 */
export async function discoverSkills(o: DiscoverOptions): Promise<FoundSkill[]> {
  const root = path.resolve(o.root);
  const userSkills = path.join(o.home, ".claude", "skills");
  const userReal = await realOrNull(userSkills);
  const out: FoundSkill[] = [];
  const ids = new Set<string>();

  const add = async (source: SkillInfo["source"], skillsDir: string, shown: (folder: string) => string) => {
    for (const f of await skillFolders(skillsDir)) {
      const meta = await readSkillFile(f.dir);
      if (!meta) continue;
      const id = `${source}:${meta.name}`;
      if (ids.has(id)) continue;
      ids.add(id);
      out.push({
        info: {
          id,
          name: meta.name,
          description: meta.description,
          source,
          path: shown(f.name),
          enabled: o.prefs?.[id] ?? source === "project",
        },
        dir: f.dir,
      });
    }
  };

  for (const folder of projectFolders(root)) {
    const skillsDir = path.join(folder, ".claude", "skills");
    // A project at the home folder: its skills are the developer's own, so they stay user skills.
    if (userReal !== null && (await realOrNull(skillsDir)) === userReal) continue;
    const rel = path.relative(root, skillsDir).split(path.sep).join("/");
    await add("project", skillsDir, (name) => `${rel}/${name}`);
  }
  await add("user", userSkills, (name) => `~/.claude/skills/${name}`);
  return out;
}

function refuse(file: string, why: string): never {
  throw new OnsiteError("out_of_scope", `${JSON.stringify(file)} is not a file that skill_read may read: ${why}`);
}

/** Checks a file name inside a skill, such as "reference/forms.md", and returns its parts. */
function fileParts(file: string): string[] {
  if (file === "" || file.includes("\0") || file.includes("\\")) refuse(file, "not a path");
  if (path.posix.isAbsolute(file) || path.win32.isAbsolute(file) || /^[a-zA-Z]:/.test(file)) {
    refuse(file, "it is absolute; name it from the skill's folder, such as reference.md");
  }
  const parts = file.split("/").filter((p) => p !== "" && p !== ".");
  if (parts.includes("..")) refuse(file, "it has ..");
  if (parts.some((p) => p.startsWith("."))) refuse(file, "it names a hidden file");
  if (parts.length === 0) refuse(file, "not a path");
  return parts;
}

/** Makes the reader of the given skills: the turned-on skills of one run. */
export function skillReader(found: readonly FoundSkill[]): SkillReader {
  const pick = (skill: string): FoundSkill => {
    const byId = found.find((f) => f.info.id === skill);
    if (byId) return byId;
    const byName = found.filter((f) => f.info.name === skill);
    if (byName.length === 1) return byName[0]!;
    const known = found.map((f) => f.info.id).join(", ") || "none";
    throw new OnsiteError("not_found", `No turned-on skill ${JSON.stringify(skill)}. The turned-on skills: ${known}.`);
  };

  return {
    skills: found.map((f) => f.info),

    async read(skill, file) {
      const s = pick(skill);
      const name = file === undefined || file === "" ? "SKILL.md" : file;
      const abs = path.join(s.dir, ...fileParts(name));
      const real = await realOrNull(abs);
      if (!real) throw new OnsiteError("not_found", `${s.info.id} has no file ${name}.`);
      if (!within(s.dir, real)) refuse(name, "it leaves the skill's folder through a link");
      const st = await stat(real);
      if (!st.isFile()) refuse(name, "it is a folder");
      if (st.size > MAX_FILE) throw new OnsiteError("too_large", `${name} is larger than ${MAX_FILE / 1024} KB`);
      const buf = await readFile(real);
      if (buf.includes(0)) refuse(name, "it is not a text file");
      return buf.toString("utf8");
    },

    async files(skill) {
      const s = pick(skill);
      const out: string[] = [];
      const walk = async (abs: string, rel: string, depth: number): Promise<void> => {
        let entries: import("node:fs").Dirent[];
        try {
          entries = await readdir(abs, { withFileTypes: true });
        } catch {
          return;
        }
        entries.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
        for (const e of entries) {
          if (out.length >= MAX_FILES) return;
          if (e.name.startsWith(".") || e.name === "node_modules" || e.isSymbolicLink()) continue;
          const r = rel === "" ? e.name : `${rel}/${e.name}`;
          if (e.isDirectory() && depth > 0) await walk(path.join(abs, e.name), r, depth - 1);
          else if (e.isFile() && r !== "SKILL.md") out.push(r);
        }
      };
      await walk(s.dir, "", 3);
      return out;
    },
  };
}
