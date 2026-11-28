// The person's preferences: .onsite/prefs.json.

import { readFile } from "node:fs/promises";
import path from "node:path";
import { writeAtomic } from "./atomic.ts";
import type { DockAnchor, Prefs, SchemePref } from "./contracts.ts";
import { OnsiteError } from "./errors.ts";

const SCHEMES: readonly SchemePref[] = ["auto", "dark", "light"];

/** The six places where the overlay's dock can sit. */
export const DOCK_ANCHORS: readonly DockAnchor[] = [
  "top-left",
  "top-center",
  "top-right",
  "bottom-left",
  "bottom-center",
  "bottom-right",
];

/** The dock's anchor when the prefs have none, or one that Onsite does not know. */
export const DEFAULT_DOCK: DockAnchor = "bottom-right";

export const DEFAULT_PREFS: Prefs = { scheme: "auto" };

function isScheme(v: unknown): v is SchemePref {
  return typeof v === "string" && (SCHEMES as readonly string[]).includes(v);
}

/** The dock anchor in v. An unknown value gives the default, bottom-right. */
export function dockAnchor(v: unknown): DockAnchor {
  return typeof v === "string" && (DOCK_ANCHORS as readonly string[]).includes(v) ? (v as DockAnchor) : DEFAULT_DOCK;
}

/** Reads the prefs in dir (the .onsite folder). A missing or bad file gives the default. */
export async function readPrefs(dir: string): Promise<Prefs> {
  try {
    const v = JSON.parse(await readFile(path.join(dir, "prefs.json"), "utf8")) as unknown;
    if (typeof v === "object" && v !== null) {
      const o = v as Record<string, unknown>;
      if (isScheme(o.scheme)) {
        const out: Prefs = { scheme: o.scheme };
        if (o.dock !== undefined) out.dock = dockAnchor(o.dock);
        return out;
      }
    }
  } catch {
    // No prefs yet, or a file that does not parse.
  }
  return { ...DEFAULT_PREFS };
}

/**
 * Writes the prefs in dir, atomically, and returns them. A request without
 * a dock keeps the saved dock. An unknown dock is saved as bottom-right.
 */
export async function writePrefs(dir: string, p: Prefs): Promise<Prefs> {
  if (typeof p !== "object" || p === null || !isScheme(p.scheme)) {
    throw new OnsiteError("bad_request", `scheme must be one of ${SCHEMES.join(", ")}`);
  }
  const out: Prefs = { scheme: p.scheme };
  const dock = p.dock !== undefined ? dockAnchor(p.dock) : (await readPrefs(dir)).dock;
  if (dock) out.dock = dock;
  await writeAtomic(path.join(dir, "prefs.json"), `${JSON.stringify(out, null, 2)}\n`);
  return out;
}
