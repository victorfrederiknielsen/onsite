// Swaps the package's exports between the workspace and the published form.
//
// In the workspace, `exports` points at the TypeScript source, so
// `npm run dev` and the tests need no build: Node strips the types. npm
// cannot override `exports` at publish time, so `prepack` runs
// `node scripts/manifest.mjs publish` (exports point at dist/, the
// postinstall is dropped, a copy of the workspace form is kept), and
// `postpack` runs `node scripts/manifest.mjs restore`.

import { copyFileSync, existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const file = fileURLToPath(new URL("../package.json", import.meta.url));
const kept = `${file}.workspace`;

const published = {
  ".": { types: "./dist/index.d.mts", default: "./dist/index.mjs" },
};

const step = process.argv[2];
if (step === "publish") {
  if (!existsSync(kept)) copyFileSync(file, kept);
  const pkg = JSON.parse(readFileSync(file, "utf8"));
  pkg.exports = published;
  // The postinstall installs the Vite 6 test setup; it must never run in an app that installs the package.
  delete pkg.scripts.postinstall;
  writeFileSync(file, `${JSON.stringify(pkg, null, 2)}\n`);
} else if (step === "restore") {
  if (existsSync(kept)) renameSync(kept, file);
} else {
  console.error("usage: node scripts/manifest.mjs publish|restore");
  process.exit(1);
}
