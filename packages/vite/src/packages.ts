// The app's packages, for the design base (T-027). The agent never adds a
// dependency, so it may import only from the base's packages that the
// app's package.json already lists.

import { readFile } from "node:fs/promises";
import path from "node:path";

/**
 * The packages in `wanted` that the package.json in root lists, in
 * dependencies or devDependencies, in the order of `wanted`. A missing or
 * bad package.json lists none.
 */
export async function installedOf(root: string, wanted: readonly string[]): Promise<string[]> {
  let pkg: unknown;
  try {
    pkg = JSON.parse(await readFile(path.join(root, "package.json"), "utf8"));
  } catch {
    return [];
  }
  const listed = new Set<string>();
  if (typeof pkg === "object" && pkg !== null) {
    for (const field of ["dependencies", "devDependencies"] as const) {
      const deps = (pkg as Record<string, unknown>)[field];
      if (typeof deps === "object" && deps !== null && !Array.isArray(deps)) {
        for (const name of Object.keys(deps)) listed.add(name);
      }
    }
  }
  return wanted.filter((p) => listed.has(p));
}
