// Installs Vite 6 and its React plugin in test/vite6, on their own, for the
// real-server test (src/versions.ts). It runs as this package's postinstall,
// so `npm ci` and `npm install` at the repository root run it.
//
// Vite 6 lives apart from the workspace on purpose: installed in the
// workspace (as an npm alias), its `vite` bin could replace the latest
// Vite's in node_modules/.bin. Here its bin stays in test/vite6.
//
// It installs only when test/vite6/node_modules is missing or older than the
// folder's lockfile. A failure (such as no network) does not fail the root
// install: the Vite 6 run is then left out of the tests.

import { spawnSync } from "node:child_process";
import { existsSync, statSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const dir = fileURLToPath(new URL("../test/vite6/", import.meta.url));
const lock = `${dir}package-lock.json`;
const stamp = `${dir}node_modules/.installed`;

const fresh = existsSync(stamp) && statSync(stamp).mtimeMs >= statSync(lock).mtimeMs;
if (!fresh) {
  const npm = process.env.npm_execpath;
  const [cmd, args] = npm ? [process.execPath, [npm]] : ["npm", []];
  // Clear the root install's settings, so npm treats test/vite6 as its own project.
  const env = Object.fromEntries(
    Object.entries(process.env).filter(([k]) => !k.toLowerCase().startsWith("npm_config_")),
  );
  const out = spawnSync(cmd, [...args, "ci", "--no-audit", "--no-fund"], {
    cwd: dir,
    env,
    stdio: "inherit",
    shell: !npm && process.platform === "win32",
  });
  if (out.status === 0) writeFileSync(stamp, "");
  else console.warn("[onsite] Could not install Vite 6 in packages/vite/test/vite6; its test run is left out.");
}
