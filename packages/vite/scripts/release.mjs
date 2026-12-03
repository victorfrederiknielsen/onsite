// Publishes @useonsite/vite in one step: `npm run release:publish`.
// Run it in a real terminal: npm asks you to confirm in the browser.
//
// `npm run release -- <bump>` (scripts/release-all.mjs) runs the full check,
// sets the version, commits and pushes, then runs this script.
//
// 1. Refuses when the release cannot go (src/release.ts, releaseProblems):
//    the version is on npm or tagged already, the package's files have
//    uncommitted changes, or HEAD is not pushed. Then makes sure npm has a
//    login, and starts `npm login` when it has none.
// 2. Runs the smoke test (scripts/smoke.mjs): the packed plugin in a fresh app.
// 3. Packs without `private` and publishes (scripts/pack.mjs --publish).
// 4. Tags v<version> and pushes the tag.
//
// With --dry-run, step 1 only warns, step 3 runs `npm publish --dry-run`,
// and step 4 does nothing. --otp=<code> goes on to `npm publish`.

import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { releaseProblems } from "../src/release.ts";
import { ensureLogin } from "./npm-login.mjs";

const pkgDir = fileURLToPath(new URL("..", import.meta.url));
const repo = path.resolve(pkgDir, "../..");
const npm = process.platform === "win32" ? "npm.cmd" : "npm";
// npm keeps the flags before a `--` (`npm run release:publish --dry-run`) and
// sets them as npm_config_* variables, so read both forms. Then take them out
// of the environment: the steps below get them as explicit flags.
const env = process.env;
const dry = process.argv.includes("--dry-run") || env.npm_config_dry_run === "true";
const otp =
  process.argv.find((a) => a.startsWith("--otp=")) ?? (env.npm_config_otp ? `--otp=${env.npm_config_otp}` : undefined);
for (const k of ["npm_config_dry_run", "npm_config_otp"]) delete env[k];
const pkg = JSON.parse(readFileSync(path.join(pkgDir, "package.json"), "utf8"));

/** A command's output, untrimmed (git status lines start with a space), or null when it fails. */
const raw = (cmd, args) => {
  try {
    return execFileSync(cmd, args, { cwd: repo, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
  } catch {
    return null;
  }
};
const read = (cmd, args) => raw(cmd, args)?.trim() ?? null;
const step = (cmd, args) => execFileSync(cmd, args, { cwd: repo, stdio: "inherit" });

// 1. The checks.
const versions = read(npm, ["view", pkg.name, "versions", "--json", "--prefer-online"]);
const parsed = versions ? JSON.parse(versions) : [];
const ahead = read("git", ["rev-list", "--count", "@{u}..HEAD"]);
const problems = releaseProblems({
  version: pkg.version,
  published: Array.isArray(parsed) ? parsed : [parsed],
  dirty: (raw("git", ["status", "--porcelain", "--", "packages", "package.json", "package-lock.json"]) ?? "")
    .split("\n")
    .filter(Boolean)
    .map((l) => l.slice(3)),
  tagged: Boolean(read("git", ["tag", "-l", `v${pkg.version}`])),
  unpushed: ahead === null || ahead !== "0",
});
if (problems.length) {
  console.error(`Onsite: ${dry ? "a real release would stop here" : "not publishing"} ${pkg.name}@${pkg.version}:`);
  for (const p of problems) console.error(`- ${p}`);
  if (!dry) process.exit(1);
}

// Without a login, npm refuses the publish with a 404 that hides the cause.
if (!dry) ensureLogin(repo);

try {
  // 2. The smoke test.
  console.log(`\nOnsite: checking the packed ${pkg.name}@${pkg.version} in a fresh app…`);
  step(process.execPath, [path.join(pkgDir, "scripts/smoke.mjs")]);
  // 3. Pack and publish.
  console.log(`\nOnsite: publishing ${pkg.name}@${pkg.version}${dry ? " (dry run)" : ""}…`);
  step(process.execPath, [
    path.join(pkgDir, "scripts/pack.mjs"),
    "--publish",
    ...(dry ? ["--dry-run"] : []),
    ...(otp ? [otp] : []),
  ]);
} catch {
  // The step printed its own error.
  if (!dry)
    console.error(
      `Onsite: nothing is tagged. If you publish by hand, tag it after: git tag -a v${pkg.version} -m "${pkg.name} ${pkg.version}" && git push origin v${pkg.version}`,
    );
  process.exit(1);
}

// 4. The tag.
if (dry) {
  console.log(`\nOnsite: dry run done. A real run tags v${pkg.version} and pushes the tag.`);
} else {
  step("git", ["tag", "-a", `v${pkg.version}`, "-m", `${pkg.name} ${pkg.version}`]);
  step("git", ["push", "origin", `v${pkg.version}`]);
  console.log(`\nOnsite: published ${pkg.name}@${pkg.version} and pushed the tag v${pkg.version}.`);
}
