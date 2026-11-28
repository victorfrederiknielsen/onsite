// Onsite presets: saved asks that the person runs on the selection. The
// built-in presets ship with Onsite and are read-only. The project's own
// presets live in .onsite/presets.json, written atomically.

import { randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { writeAtomic } from "./atomic.ts";
import { MAX_TAKES, type Preset, type PresetRequest } from "./contracts.ts";
import { OnsiteError } from "./errors.ts";

/** The longest preset name, in characters. */
export const MAX_PRESET_NAME = 60;
/** The longest preset message, in characters. */
export const MAX_PRESET_MESSAGE = 4000;
/** The most presets that one project saves. */
export const MAX_PRESETS = 50;

const builtin = (slug: string, name: string, message: string): Preset => ({
  id: `builtin:${slug}`,
  name,
  message,
  source: "builtin",
});

/** The presets that ship with Onsite. Each is one plain ask. */
export const BUILTIN_PRESETS: readonly Preset[] = [
  builtin(
    "tighten-spacing",
    "Tighten spacing",
    "Tighten the spacing of what I selected. Use the app's own spacing scale, put related items closer together than unrelated ones, and line everything up on one rhythm. Keep every button, label and input on one line: nothing may wrap or overflow.",
  ),
  builtin(
    "clearer-hierarchy",
    "Clearer hierarchy",
    "Make the hierarchy of what I selected clearer, so the most important thing reads first at a glance. Use size, weight, color and space from the app's own styles, and make the secondary details quieter. Keep all the content, and keep every control on one line.",
  ),
  builtin(
    "sample-data",
    "Add realistic sample data",
    "Fill what I selected with realistic, relevant sample data, so it looks like real use: enough items, varied text lengths, and believable names, dates and amounts. Mark the data as sample in the code, with a comment or a name such as sampleInvoices. Never replace or contradict the app's real data, and check that long values do not make controls wrap.",
  ),
  builtin(
    "simplify",
    "Simplify",
    "Simplify what I selected. Remove what the person does not need, merge what repeats, and put the details one step away. Keep every record and field that the app shows today within reach, and keep every control on one line.",
  ),
  builtin(
    "responsive",
    "Make it responsive",
    "Make what I selected work well at every width, from a 360 px phone to a wide desktop. Let the layout reflow instead of shrinking: stack sections, wrap whole items, or move secondary details away on narrow screens. Use the app's own breakpoints. Controls never wrap onto a second line and never overflow their container.",
  ),
  builtin(
    "polish-states",
    "Polish states (hover, focus, empty, loading)",
    "Polish the states of what I selected: hover, focus, active, disabled, empty and loading. Use the app's own tokens. Give focus a clear visible ring. Give the empty state a short message and its next step, and the loading state a skeleton in the final layout. If you need data to show a state, mark it as sample in the code.",
  ),
];

function bad(message: string): never {
  throw new OnsiteError("bad_request", message);
}

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

/** The project preset in v, or null when it is not valid. */
function projectPreset(v: unknown): Preset | null {
  if (!isObject(v) || typeof v.id !== "string" || !/^p[0-9a-f]{8}$/.test(v.id)) return null;
  try {
    return { id: v.id, ...checkFields(v), source: "project" };
  } catch {
    return null;
  }
}

/** Checks a preset's name, message and count, and returns them cleaned. */
function checkFields(v: Record<string, unknown>): Pick<Preset, "name" | "message" | "count"> {
  const name = typeof v.name === "string" ? v.name.replace(/\s+/g, " ").trim() : "";
  if (name.length < 1 || name.length > MAX_PRESET_NAME)
    bad(`a preset needs a name of 1 to ${MAX_PRESET_NAME} characters`);
  const message = typeof v.message === "string" ? v.message.trim() : "";
  if (message.length < 1 || message.length > MAX_PRESET_MESSAGE) {
    bad(`a preset needs a message of 1 to ${MAX_PRESET_MESSAGE} characters`);
  }
  const out: Pick<Preset, "name" | "message" | "count"> = { name, message };
  if (v.count !== undefined && v.count !== null) {
    if (typeof v.count !== "number" || !Number.isInteger(v.count) || v.count < 1 || v.count > MAX_TAKES) {
      bad(`a preset's count must be 1 to ${MAX_TAKES}`);
    }
    out.count = v.count;
  }
  return out;
}

/** The presets file in dir (the .onsite folder). */
const fileOf = (dir: string) => path.join(dir, "presets.json");

/**
 * Reads the project's presets. A missing file gives none. A file that does
 * not parse throws "internal" when `strict` is set (a save must not wipe
 * it), else gives none. An entry that is not valid is left out.
 */
export async function readPresets(dir: string, strict = false): Promise<Preset[]> {
  let text: string;
  try {
    text = await readFile(fileOf(dir), "utf8");
  } catch {
    return [];
  }
  let v: unknown;
  try {
    v = JSON.parse(text);
  } catch {
    if (strict) {
      throw new OnsiteError("internal", "Onsite cannot read .onsite/presets.json. Fix the file or delete it.");
    }
    console.warn("Onsite: .onsite/presets.json does not parse; its presets are left out.");
    return [];
  }
  const list = isObject(v) && Array.isArray(v.presets) ? v.presets : [];
  return list.map(projectPreset).filter((p): p is Preset => p !== null);
}

async function writePresets(dir: string, presets: Preset[]): Promise<void> {
  const out = presets.map(({ id, name, message, count }) => ({ id, name, message, ...(count ? { count } : {}) }));
  await writeAtomic(fileOf(dir), `${JSON.stringify({ presets: out }, null, 2)}\n`);
}

/** The built-in presets, then the project's. */
export async function listPresets(dir: string): Promise<Preset[]> {
  return [...BUILTIN_PRESETS.map((p) => ({ ...p })), ...(await readPresets(dir))];
}

/** Makes a project preset, or updates one when req.id is set. A built-in preset is read-only. */
export async function savePreset(dir: string, req: PresetRequest): Promise<Preset> {
  if (!isObject(req)) bad("a preset needs a body");
  if (req.id !== undefined && typeof req.id !== "string") bad("id must be a preset ID");
  if (req.id && BUILTIN_PRESETS.some((p) => p.id === req.id)) {
    bad("a built-in preset cannot change; save a copy under a new name");
  }
  const fields = checkFields(req as unknown as Record<string, unknown>);
  const presets = await readPresets(dir, true);
  let preset: Preset;
  if (req.id) {
    const i = presets.findIndex((p) => p.id === req.id);
    if (i < 0) throw new OnsiteError("not_found", `no preset with the id ${req.id}`);
    preset = { id: req.id, ...fields, source: "project" };
    presets[i] = preset;
  } else {
    if (presets.length >= MAX_PRESETS) bad(`a project keeps at most ${MAX_PRESETS} presets; delete one first`);
    let id: string;
    do id = `p${randomBytes(4).toString("hex")}`;
    while (presets.some((p) => p.id === id));
    preset = { id, ...fields, source: "project" };
    presets.push(preset);
  }
  await writePresets(dir, presets);
  return preset;
}

/** Deletes a project preset. A built-in preset cannot be deleted. */
export async function deletePreset(dir: string, id: string): Promise<void> {
  if (typeof id !== "string" || id === "") bad("name a preset");
  if (BUILTIN_PRESETS.some((p) => p.id === id)) bad("a built-in preset cannot be deleted");
  const presets = await readPresets(dir, true);
  const rest = presets.filter((p) => p.id !== id);
  if (rest.length === presets.length) throw new OnsiteError("not_found", `no preset with the id ${id}`);
  await writePresets(dir, rest);
}
