// Packs @onsite/vite for a release (T-006): `npm run release:pack`.
//
// 1. Builds the overlay and the plugin into packages/vite/dist.
// 2. Writes the published manifest (src/release.ts) and the files to
//    publish into packages/vite/.pack/stage. The workspace's package.json
//    never changes, so a failure leaves nothing to restore.
// 3. Runs `npm pack` in the stage. The tarball lands in packages/vite/.pack.
//
// With --guard, it only refuses: the workspace's `prepack` runs it, so a
// plain `npm pack` in packages/vite, which would pack the source form,
// stops with a pointer to this script.
//
// With --publish (`npm run release:publish`), the staged manifest has no
// `private`, and step 4 runs `npm publish` on the tarball. npm asks for a
// one-time password there when the account needs one. Add --dry-run to see
// what npm would publish without publishing it.

import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { packedFiles, publishedManifest } from "../src/release.ts";

const pkgDir = fileURLToPath(new URL("..", import.meta.url));
const repo = path.resolve(pkgDir, "../..");
const out = path.join(pkgDir, ".pack");
const stage = path.join(out, "stage");

if (process.argv.includes("--guard")) {
  console.error(
    "Onsite: pack the plugin with `npm run release:pack` from the repository root. It packs the built form.",
  );
  process.exit(1);
}

const npm = process.platform === "win32" ? "npm.cmd" : "npm";
const run = (args, cwd) => execFileSync(npm, args, { cwd, stdio: ["ignore", "pipe", "inherit"], encoding: "utf8" });

run(["run", "build"], pkgDir);

const pkg = JSON.parse(readFileSync(path.join(pkgDir, "package.json"), "utf8"));
rmSync(stage, { recursive: true, force: true });
mkdirSync(path.join(stage, "dist"), { recursive: true });
const publish = process.argv.includes("--publish");
writeFileSync(path.join(stage, "package.json"), `${JSON.stringify(publishedManifest(pkg, { publish }), null, 2)}\n`);
for (const f of packedFiles(pkg)) {
  // The README is the repository's: one README for GitHub and for npm.
  const from = f === "README.md" ? path.join(repo, f) : path.join(pkgDir, f);
  copyFileSync(from, path.join(stage, f));
}

const json = JSON.parse(run(["pack", "--json", "--pack-destination", out], stage));
const tarball = path.join(out, json[0].filename);
console.log(tarball);

if (publish) {
  const args = ["publish", tarball, "--access", "public"];
  if (process.argv.includes("--dry-run")) args.push("--dry-run");
  execFileSync(npm, args, { cwd: out, stdio: "inherit" });
}
