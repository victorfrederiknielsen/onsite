// Releases @useonsite/vite with one command: `npm run release -- <bump>`.
// The bump is `patch`, `minor`, `major` or an exact version such as `0.2.0`.
// Run it in a real terminal: npm may ask you to log in or confirm in the browser.
//
// 1. Checks that the release can go: the package's files have no
//    uncommitted changes, the branch has nothing to pull, the new version
//    is not on npm or tagged, and npm has a login (`npm login` if not).
// 2. Runs `npm run check` in a clean copy of HEAD (a temporary git
//    worktree), so uncommitted files elsewhere, such as the example app,
//    cannot change the result.
// 3. Sets the version in packages/vite/package.json and package-lock.json,
//    commits only those two files, and pushes.
// 4. Runs scripts/release.mjs: the smoke test, the publish and the tag.
//
// With no bump, it publishes the version that package.json has now, when npm
// does not have it yet. Use that to try again after a failed publish.
// --no-check skips step 2. --dry-run runs steps 1 and 2, says what step 3
// would set, and runs step 4 with --dry-run. --otp=<code> goes on to step 4.

import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { nextVersion } from "../src/release.ts";
import { ensureLogin, npmUser } from "./npm-login.mjs";

const pkgDir = fileURLToPath(new URL("..", import.meta.url));
const repo = path.resolve(pkgDir, "../..");
const npm = process.platform === "win32" ? "npm.cmd" : "npm";
const args = process.argv.slice(2);
// npm keeps the flags before a `--` (`npm run release --dry-run`) and sets
// them as npm_config_* variables, so read both forms.
const env = process.env;
const dry = args.includes("--dry-run") || env.npm_config_dry_run === "true";
const check = !args.includes("--no-check") && env.npm_config_check !== "" && env.npm_config_check !== "false";
const otp =
  args.find((a) => a.startsWith("--otp=")) ?? (env.npm_config_otp ? `--otp=${env.npm_config_otp}` : undefined);
const bump = args.find((a) => !a.startsWith("--"));
// The steps below get these as explicit flags. Left in the environment,
// npm_config_dry_run would also make `npm ci` in the clean copy a dry run.
for (const k of ["npm_config_dry_run", "npm_config_check", "npm_config_otp"]) delete env[k];

const pkgFile = path.join(pkgDir, "package.json");
const lockFile = path.join(repo, "package-lock.json");
const pkg = JSON.parse(readFileSync(pkgFile, "utf8"));

/** A command's trimmed output, or null when it fails. */
const read = (cmd, a, cwd = repo) => {
  try {
    return execFileSync(cmd, a, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  } catch {
    return null;
  }
};
const step = (cmd, a, cwd = repo) => execFileSync(cmd, a, { cwd, stdio: "inherit" });
const stop = (lines) => {
  console.error(`Onsite: not releasing ${pkg.name}:`);
  for (const l of lines) console.error(`- ${l}`);
  process.exit(1);
};

// 1. The checks.
const versions = read(npm, ["view", pkg.name, "versions", "--json", "--prefer-online"]);
const published = versions ? [JSON.parse(versions)].flat() : [];
let version = pkg.version;
if (bump) {
  version = nextVersion(pkg.version, bump);
  if (!version) stop([`"${bump}" is not a bump. Use patch, minor, major or a version above ${pkg.version}.`]);
} else if (published.includes(pkg.version)) {
  stop([`${pkg.version} is already on npm. Say which bump: npm run release -- patch (or minor, major).`]);
}

const problems = [];
// The status lines are read untrimmed: each starts with two status letters and a space, which may be a space too.
const status = execFileSync(
  "git",
  ["status", "--porcelain=v1", "-z", "--", "packages", "package.json", "package-lock.json"],
  {
    cwd: repo,
    encoding: "utf8",
  },
);
const dirty = status
  .split("\0")
  .filter(Boolean)
  .map((l) => l.slice(3));
if (dirty.length) problems.push(`Commit or stash these changes first: ${dirty.join(", ")}.`);
if (read("git", ["fetch", "--quiet"]) === null) problems.push("git fetch failed. Check the network and the remote.");
const behind = read("git", ["rev-list", "--count", "HEAD..@{u}"]);
if (behind === null) problems.push("The branch has no remote branch. Push it with `git push -u` first.");
else if (behind !== "0") problems.push(`The remote has ${behind} commit(s) that you do not have. Pull first.`);
if (published.includes(version)) problems.push(`${version} is already on npm.`);
if (read("git", ["tag", "-l", `v${version}`])) problems.push(`The tag v${version} exists already.`);
if (problems.length) stop(problems);

if (dry) {
  const user = npmUser(repo);
  console.log(`Onsite: npm login: ${user ?? "none (a real run starts `npm login`)"}.`);
} else {
  console.log(`Onsite: npm login: ${ensureLogin(repo)}.`);
}

// 2. The full check, in a clean copy of HEAD.
if (check) {
  const tmp = mkdtempSync(path.join(os.tmpdir(), "onsite-release-"));
  console.log(`\nOnsite: running npm run check on HEAD in ${tmp}…`);
  let ok = false;
  try {
    step("git", ["worktree", "add", "--detach", "--quiet", tmp, "HEAD"]);
    try {
      step(npm, ["ci", "--offline", "--no-audit", "--no-fund"], tmp);
    } catch {
      step(npm, ["ci", "--no-audit", "--no-fund"], tmp);
    }
    step(npm, ["run", "check"], tmp);
    ok = true;
  } catch {
    // The step printed its own error.
  } finally {
    read("git", ["worktree", "remove", "--force", tmp]);
    rmSync(tmp, { recursive: true, force: true });
    read("git", ["worktree", "prune"]);
  }
  if (!ok) {
    console.error(
      "Onsite: the check failed, so nothing was bumped or published. Fix it, or run again if it was a timeout under load.",
    );
    process.exit(1);
  }
}

// 3. The bump. A dry run sets the new version only for step 4, so npm's own
// dry run sees it, and then puts both files back as they were.
const before = { pkg: readFileSync(pkgFile, "utf8"), lock: readFileSync(lockFile, "utf8") };
const setVersion = () => {
  writeFileSync(pkgFile, before.pkg.replace(`"version": "${pkg.version}"`, `"version": "${version}"`));
  const lock = JSON.parse(before.lock);
  lock.packages["packages/vite"].version = version;
  writeFileSync(lockFile, `${JSON.stringify(lock, null, 2)}\n`);
};
if (version !== pkg.version) {
  setVersion();
  if (dry) {
    console.log(`\nOnsite: a real run sets ${pkg.version} → ${version}, commits it and pushes.`);
  } else {
    step("git", ["commit", "--quiet", "-m", `Release ${pkg.name} ${version}`, "--", pkgFile, lockFile]);
    step("git", ["push", "--quiet"]);
    console.log(`\nOnsite: set ${pkg.version} → ${version}, committed and pushed.`);
  }
}

// 4. The smoke test, the publish and the tag.
try {
  step(process.execPath, [
    path.join(pkgDir, "scripts/release.mjs"),
    ...(dry ? ["--dry-run"] : []),
    ...(otp ? [otp] : []),
  ]);
} catch {
  if (!dry)
    console.error(
      `Onsite: ${version} is committed and pushed but not published. Run \`npm run release\` to try again.`,
    );
  process.exitCode = 1;
} finally {
  if (dry) {
    writeFileSync(pkgFile, before.pkg);
    writeFileSync(lockFile, before.lock);
  }
}
