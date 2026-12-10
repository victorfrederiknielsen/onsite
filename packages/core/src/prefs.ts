// The person's preferences: .onsite/prefs.json.
//
// Each field is checked on its own. When the file holds a bad value for a
// field, that field falls back to its default and the other fields keep
// their values. A save merges into the saved prefs (see writePrefs).

import { readFile } from "node:fs/promises";
import path from "node:path";
import { writeAtomic } from "./atomic.ts";
import {
  DESIGN_BASES,
  type DesignBase,
  type DockAnchor,
  type FrameLabels,
  type FrameMotion,
  type FrameOutline,
  MAX_RUNNING,
  MAX_TAKES,
  type MotionPref,
  type Prefs,
  type SchemePref,
  type ShowChanges,
  VIEWPORT_MAX,
  VIEWPORT_MIN,
  VIEWPORT_PRESETS,
  type ViewportPref,
  type WorkingLogo,
} from "./contracts.ts";
import { OnsiteError } from "./errors.ts";

const SCHEMES: readonly SchemePref[] = ["auto", "dark", "light"];

/** How the logo can move while a run works. */
export const WORKING_LOGOS: readonly WorkingLogo[] = ["hops", "relay", "pulse"];

/** The overlay's motion choices. */
export const MOTION_PREFS: readonly MotionPref[] = ["system", "full", "reduce"];

/** How a frame's corners can move while a run works. */
export const FRAME_MOTIONS: readonly FrameMotion[] = ["icon", "off"];

/** What a frame's outline can look like. */
export const FRAME_OUTLINES: readonly FrameOutline[] = ["corners", "line", "none"];

/** When a frame's label can show. */
export const FRAME_LABELS: readonly FrameLabels[] = ["hover", "always", "off"];

/** When a run's take can show. */
export const SHOW_CHANGES: readonly ShowChanges[] = ["live", "end"];

/** True when v is one of the strings in list. */
const oneOf = <T extends string>(list: readonly T[], v: unknown): v is T =>
  typeof v === "string" && (list as readonly string[]).includes(v);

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

/** The longest model name, in characters. */
const MAX_MODEL = 100;
/** The form of a skill ID: `project:<name>` or `user:<name>`. */
const SKILL_ID = /^(project|user):[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;
/** The most skill toggles that the prefs keep. */
const MAX_SKILLS = 200;

/** The result of a check that refuses a value. */
const BAD = Symbol("bad");
type Checked<T> = T | typeof BAD;

function isScheme(v: unknown): v is SchemePref {
  return typeof v === "string" && (SCHEMES as readonly string[]).includes(v);
}

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

/** The dock anchor in v. An unknown value gives the default, bottom-right. */
export function dockAnchor(v: unknown): DockAnchor {
  return typeof v === "string" && (DOCK_ANCHORS as readonly string[]).includes(v) ? (v as DockAnchor) : DEFAULT_DOCK;
}

/** A model name such as "claude-sonnet-5-5". "" means unset. */
function checkModel(v: unknown): Checked<string> {
  if (typeof v !== "string") return BAD;
  const m = v.trim();
  if (m === "") return "";
  if (m.length > MAX_MODEL || !/^[A-Za-z0-9][A-Za-z0-9._:/@[\]-]*$/.test(m)) return BAD;
  return m;
}

/** A map of skill IDs to on or off. A bad entry drops; a map that is not an object is bad. */
function checkSkills(v: unknown): Checked<Record<string, boolean>> {
  if (!isObject(v)) return BAD;
  const out: Record<string, boolean> = {};
  for (const [id, on] of Object.entries(v).slice(0, MAX_SKILLS)) {
    if (SKILL_ID.test(id) && typeof on === "boolean") out[id] = on;
  }
  return out;
}

/** A custom width or height of the side-by-side page's frame. */
const isSide = (v: unknown): v is number =>
  typeof v === "number" && Number.isInteger(v) && v >= VIEWPORT_MIN && v <= VIEWPORT_MAX;

/** The side-by-side page's size: a known preset alone, or a custom width and height. */
function checkViewport(v: unknown): Checked<ViewportPref> {
  if (!isObject(v)) return BAD;
  if (v.preset !== undefined) return oneOf(VIEWPORT_PRESETS, v.preset) ? { preset: v.preset } : BAD;
  return isSide(v.w) && isSide(v.h) ? { w: v.w, h: v.h } : BAD;
}

/**
 * The check of each field. It returns the clean value, or BAD. The type
 * names every field of Prefs, so a new field cannot be left out here.
 */
const FIELDS: { [K in keyof Prefs]-?: (v: unknown) => Checked<NonNullable<Prefs[K]>> } = {
  scheme: (v) => (isScheme(v) ? v : BAD),
  // An unknown dock is never refused: it is saved and read as bottom-right.
  dock: dockAnchor,
  hidden: (v) => (typeof v === "boolean" ? v : BAD),
  model: checkModel,
  takes: (v) => (typeof v === "number" && Number.isInteger(v) && v >= 1 && v <= MAX_TAKES ? v : BAD),
  runsAtOnce: (v) => (typeof v === "number" && Number.isInteger(v) && v >= 1 && v <= MAX_RUNNING ? v : BAD),
  skills: checkSkills,
  designBase: (v) =>
    typeof v === "string" && (DESIGN_BASES as readonly string[]).includes(v) ? (v as DesignBase) : BAD,
  working: (v) => (oneOf(WORKING_LOGOS, v) ? v : BAD),
  motion: (v) => (oneOf(MOTION_PREFS, v) ? v : BAD),
  frameMotion: (v) => (oneOf(FRAME_MOTIONS, v) ? v : BAD),
  frameOutline: (v) => (oneOf(FRAME_OUTLINES, v) ? v : BAD),
  frameLabels: (v) => (oneOf(FRAME_LABELS, v) ? v : BAD),
  showChanges: (v) => (oneOf(SHOW_CHANGES, v) ? v : BAD),
  viewport: checkViewport,
};

/** What a request may say about a field that fails its check. */
const WHY: Record<keyof Prefs, string> = {
  scheme: `scheme must be one of ${SCHEMES.join(", ")}`,
  dock: `dock must be one of ${DOCK_ANCHORS.join(", ")}`,
  hidden: "hidden must be true or false",
  model: `model must be a model name of at most ${MAX_MODEL} characters, or "" for the default`,
  takes: `takes must be a whole number from 1 to ${MAX_TAKES}`,
  runsAtOnce: `runsAtOnce must be a whole number from 1 to ${MAX_RUNNING}`,
  skills: "skills must map skill IDs to true or false",
  designBase: `designBase must be one of ${DESIGN_BASES.join(", ")}, or null for Off`,
  working: `working must be one of ${WORKING_LOGOS.join(", ")}`,
  motion: `motion must be one of ${MOTION_PREFS.join(", ")}`,
  frameMotion: `frameMotion must be one of ${FRAME_MOTIONS.join(", ")}`,
  frameOutline: `frameOutline must be one of ${FRAME_OUTLINES.join(", ")}`,
  frameLabels: `frameLabels must be one of ${FRAME_LABELS.join(", ")}`,
  showChanges: `showChanges must be one of ${SHOW_CHANGES.join(", ")}`,
  viewport: `viewport must be { preset } with one of ${VIEWPORT_PRESETS.join(", ")}, or { w, h } with whole numbers from ${VIEWPORT_MIN} to ${VIEWPORT_MAX}`,
};

const KEYS = Object.keys(FIELDS) as Array<keyof Prefs>;

/** Keeps the fields of v that pass their checks. A field at its default is left out. */
function clean(v: unknown): Prefs {
  const out: Record<string, unknown> = { ...DEFAULT_PREFS };
  if (!isObject(v)) return out as unknown as Prefs;
  for (const k of KEYS) {
    if (v[k] === undefined) continue;
    const c = FIELDS[k](v[k]);
    if (c === BAD || c === "") continue;
    if (k === "skills" && Object.keys(c as object).length === 0) continue;
    out[k] = c;
  }
  return out as unknown as Prefs;
}

/** Reads the prefs in dir (the .onsite folder). A missing or bad file gives the default. */
export async function readPrefs(dir: string): Promise<Prefs> {
  try {
    return clean(JSON.parse(await readFile(path.join(dir, "prefs.json"), "utf8")));
  } catch {
    // No prefs yet, or a file that does not parse.
    return { ...DEFAULT_PREFS };
  }
}

/** Options of writePrefs. */
export interface WritePrefsOptions {
  /** The skill IDs that exist now. A toggle of any other skill is dropped. */
  skills?: ReadonlySet<string>;
}

/**
 * Saves a change of the prefs in dir, atomically, and returns the prefs.
 *
 * The save merges into the saved prefs: a field that the request leaves out
 * keeps its saved value, so a request that sets only `model` leaves `scheme`
 * and `dock` as they were. A field set to null goes back to its default.
 * `skills` merges per skill: `{ "user:x": true }` changes one toggle, and
 * null for a skill gives it its default again.
 *
 * A field with a bad value refuses the whole request with "bad_request".
 * An unknown dock is the exception: it is saved as bottom-right.
 */
export async function writePrefs(dir: string, p: Prefs, opts: WritePrefsOptions = {}): Promise<Prefs> {
  if (!isObject(p)) throw new OnsiteError("bad_request", "the prefs must be an object");
  const req = p as unknown as Record<string, unknown>;
  const out = { ...(await readPrefs(dir)) } as unknown as Record<string, unknown>;
  for (const k of KEYS) {
    const v = req[k];
    if (v === undefined) continue;
    if (v === null) {
      if (k === "scheme") throw new OnsiteError("bad_request", WHY.scheme);
      delete out[k];
      continue;
    }
    if (k === "skills") {
      out.skills = mergeSkills(out.skills as Record<string, boolean> | undefined, v);
      continue;
    }
    const c = FIELDS[k](v);
    if (c === BAD) throw new OnsiteError("bad_request", WHY[k]);
    if (c === "") delete out[k];
    else out[k] = c;
  }
  if (opts.skills && isObject(out.skills)) {
    for (const id of Object.keys(out.skills)) if (!opts.skills.has(id)) delete out.skills[id];
  }
  const saved = clean(out);
  await writeAtomic(path.join(dir, "prefs.json"), `${JSON.stringify(saved, null, 2)}\n`);
  return saved;
}

/** Merges a request's skill toggles into the saved ones. */
function mergeSkills(saved: Record<string, boolean> | undefined, v: unknown): Record<string, boolean> {
  if (!isObject(v)) throw new OnsiteError("bad_request", WHY.skills);
  const out = { ...saved };
  for (const [id, on] of Object.entries(v)) {
    if (!SKILL_ID.test(id) || (on !== null && typeof on !== "boolean")) {
      throw new OnsiteError("bad_request", `${WHY.skills}: ${JSON.stringify(id)} is not one`);
    }
    if (on === null) delete out[id];
    else out[id] = on;
  }
  return out;
}
