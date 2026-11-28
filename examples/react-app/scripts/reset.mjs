// Puts the example app back to the version in git (HEAD). It does three
// things, and no more:
//
// 1. restores every tracked file under src/ to HEAD;
// 2. deletes untracked files under src/ (it keeps files that git ignores);
// 3. deletes .onsite/, Onsite's log, takes and comments for this app.
//
// It touches nothing outside those paths. Run it from anywhere:
//
//   npm run reset                          (at the repository root)
//   node examples/react-app/scripts/reset.mjs
//
// The dev server's playground plugin (playground.ts) calls resetPlayground().

import { execFileSync } from "node:child_process";
import { existsSync, realpathSync, rmSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/** The source folder that the reset restores, relative to the app folder. */
const SRC = "src";

/** The error when the app folder is not in a git checkout, or git is missing. */
export class NotGitError extends Error {}

/**
 * Runs git in the app folder with fixed arguments, and returns its output.
 * The git variables of a parent process (such as a git hook) are dropped,
 * so git always finds the checkout that holds the app folder.
 */
function git(appDir, args) {
  const env = { ...process.env };
  for (const k of ["GIT_DIR", "GIT_WORK_TREE", "GIT_INDEX_FILE", "GIT_PREFIX"]) delete env[k];
  return execFileSync("git", args, { cwd: appDir, env, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
}

/** Paths from a NUL-separated git list (-z). */
const paths = (out) => out.split("\0").filter(Boolean);

/**
 * Resets the app folder to HEAD. Returns what it changed:
 * `restored` and `deleted` are paths relative to the app folder.
 */
export function resetPlayground(appDir) {
  const dir = resolve(appDir);
  try {
    if (git(dir, ["rev-parse", "--is-inside-work-tree"]).trim() !== "true") throw new Error("not a work tree");
  } catch (e) {
    if (e?.code === "ENOENT")
      throw new NotGitError("The reset needs git, and git is not installed or not on the PATH.");
    throw new NotGitError(`${dir} is not inside a git checkout, so there is no committed version to reset to.`);
  }
  if (!existsSync(join(dir, SRC))) throw new Error(`${join(dir, SRC)} does not exist.`);

  // What differs from HEAD, as pairs of status and path. --relative keeps
  // paths relative to the app folder. "A" is a staged file that HEAD lacks.
  const diff = paths(git(dir, ["diff", "--name-status", "--relative", "--no-renames", "-z", "HEAD", "--", SRC]));
  const restored = [];
  const deleted = [];
  for (let i = 0; i + 1 < diff.length; i += 2) (diff[i] === "A" ? deleted : restored).push(diff[i + 1]);
  const untracked = paths(git(dir, ["ls-files", "--others", "--exclude-standard", "-z", "--", SRC]));
  deleted.push(...untracked);

  // restore: brings every tracked file back, in the index and on disk, and
  // removes files that are only in the index. clean: removes untracked files.
  if (diff.length) git(dir, ["restore", "--source=HEAD", "--staged", "--worktree", "--", SRC]);
  if (untracked.length) git(dir, ["clean", "--force", "-d", "--quiet", "--", SRC]);

  const onsite = join(dir, ".onsite");
  const hadOnsite = existsSync(onsite);
  if (hadOnsite) rmSync(onsite, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });

  return { restored, deleted, onsite: hadOnsite };
}

/** The lines that say what a reset changed. */
export function describeReset(r) {
  const lines = [];
  for (const p of r.restored) lines.push(`restored ${p}`);
  for (const p of r.deleted) lines.push(`deleted ${p}`);
  if (r.onsite) lines.push("deleted .onsite/ (Onsite's log, takes and comments)");
  if (lines.length === 0) lines.push("Nothing to reset: the playground matches the version in git.");
  return lines;
}

// Run as a script: reset the app folder that holds this file.
/** True when Node runs this file itself, not an import of it. Real paths, so a symlinked folder still matches. */
function isMain() {
  try {
    return realpathSync(resolve(process.argv[1] ?? "")) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
}

if (isMain()) {
  const appDir = join(dirname(fileURLToPath(import.meta.url)), "..");
  try {
    const r = resetPlayground(appDir);
    console.log(`Reset the playground in ${appDir}:`);
    for (const line of describeReset(r)) console.log(`  ${line}`);
    console.log("If the dev server runs, restart it, or use Reset playground in the app.");
  } catch (e) {
    console.error(`Reset refused: ${e instanceof Error ? e.message : e}`);
    process.exit(1);
  }
}
