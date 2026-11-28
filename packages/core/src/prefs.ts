// The person's preferences: .onsite/prefs.json.

import { readFile } from "node:fs/promises";
import path from "node:path";
import { writeAtomic } from "./atomic.ts";
import type { Prefs, SchemePref } from "./contracts.ts";
import { OnsiteError } from "./errors.ts";

const SCHEMES: readonly SchemePref[] = ["auto", "dark", "light"];

export const DEFAULT_PREFS: Prefs = { scheme: "auto" };

function isScheme(v: unknown): v is SchemePref {
  return typeof v === "string" && (SCHEMES as readonly string[]).includes(v);
}

/** Reads the prefs in dir (the .onsite folder). A missing or bad file gives the default. */
export async function readPrefs(dir: string): Promise<Prefs> {
  try {
    const v = JSON.parse(await readFile(path.join(dir, "prefs.json"), "utf8")) as unknown;
    if (typeof v === "object" && v !== null && isScheme((v as Record<string, unknown>).scheme)) {
      return { scheme: (v as Prefs).scheme };
    }
  } catch {
    // No prefs yet, or a file that does not parse.
  }
  return { ...DEFAULT_PREFS };
}

/** Writes the prefs in dir, atomically, and returns them. */
export async function writePrefs(dir: string, p: Prefs): Promise<Prefs> {
  if (typeof p !== "object" || p === null || !isScheme(p.scheme)) {
    throw new OnsiteError("bad_request", `scheme must be one of ${SCHEMES.join(", ")}`);
  }
  const out: Prefs = { scheme: p.scheme };
  await writeAtomic(path.join(dir, "prefs.json"), `${JSON.stringify(out, null, 2)}\n`);
  return out;
}
