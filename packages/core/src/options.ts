// The options of a take (T-030, ADR 0012). An option is one value in the
// take's own files that the person moves from the card. The agent writes
// the value with a marker comment right after it:
//
//   transition: opacity 320ms /* onsite:speed */ ease;
//   const enter = "rise" /* onsite:enter */;
//
// The value is the text right before the marker, on the same line: a
// choice's value, bare or in quotes, or a number with its unit, bare or in
// quotes. A rewrite changes only that value, so the quotes and the unit
// stay. A keep writes the files without the markers.

import { type ChoiceValue, MAX_OPTIONS, type OptionSpec, type OptionValue, type TakeOption } from "./contracts.ts";
import { OnsiteError } from "./errors.ts";

/** An option's id: lower case letters, digits and dashes, from a letter. */
const ID = /^[a-z][a-z0-9-]{0,23}$/;
/** Every marker comment, with the space before it on its line. */
const MARKS = /[ \t]*\/\*[ \t]*onsite:[a-z][a-z0-9-]{0,23}[ \t]*\*\//g;
/** A range's unit: up to five letters, or "%". */
const UNIT = /^(?:[A-Za-z]{1,5}|%)?$/;
/** A choice's value: no quote, no back slash, no line break and no end of a comment, so it fits in any quotes. */
const CHOICE = /^[^"'`\\\r\n]{1,40}$/;
/** Text that is a word character: a bare value must not follow one. */
const WORD = /[A-Za-z0-9_$-]/;
/** The longest label of an option or of a choice value, in characters. */
const LABEL_MAX = 30;
/** The most steps of a range. */
const STEPS_MAX = 1000;

/** The marker comment of an option, as the agent writes it. */
export const marker = (id: string) => `/* onsite:${id} */`;

/** The places of an option's marker in a text, as indexes. */
function markers(text: string, id: string): number[] {
  const re = new RegExp(`/\\*[ \\t]*onsite:${id}[ \\t]*\\*/`, "g");
  return [...text.matchAll(re)].map((m) => m.index);
}

const bad = (message: string): never => {
  throw new OnsiteError("bad_request", message);
};

/** A short plain label: one line, 1 to LABEL_MAX characters. */
function label(v: unknown, what: string): string {
  if (typeof v !== "string") bad(`${what} must be a string.`);
  const s = (v as string).replace(/\s+/g, " ").replace(/[`*]/g, "").trim();
  if (s.length < 1 || s.length > LABEL_MAX) bad(`${what} is ${s.length} characters; write 1 to ${LABEL_MAX}.`);
  return s;
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const num = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

/** The decimals of a number as written: 0.25 has 2. */
function decimals(n: number): number {
  const s = String(n);
  const e = /e-(\d+)$/.exec(s);
  if (e) return Number(e[1]);
  return s.includes(".") ? s.split(".")[1]!.length : 0;
}

/** A number of a range on its grid, as text: no float noise, such as 0.30000000000000004. */
export function rangeText(o: Extract<OptionSpec, { kind: "range" }>, v: number): string {
  const d = Math.min(6, Math.max(decimals(o.step), decimals(o.min)));
  return String(Number(v.toFixed(d)));
}

/** Checks the shape of one option spec, without its marker. */
function spec(raw: unknown, i: number): OptionSpec {
  if (!isObj(raw)) return bad(`option ${i + 1} must be an object.`);
  const id = raw.id;
  if (typeof id !== "string" || !ID.test(id)) {
    return bad(`option ${i + 1}: id must be lower case letters, digits and dashes, from a letter, such as speed.`);
  }
  const at = `option ${id}`;
  const name = label(raw.label, `${at}: label`);
  if (raw.kind === "choice") {
    if (!Array.isArray(raw.values) || raw.values.length < 2 || raw.values.length > 4) {
      return bad(`${at}: a choice needs 2 to 4 values.`);
    }
    const values: ChoiceValue[] = raw.values.map((v, j) => {
      const value = typeof v === "string" ? v : isObj(v) ? v.value : undefined;
      if (typeof value !== "string" || !CHOICE.test(value) || value.includes("*/") || value.trim() !== value) {
        return bad(
          `${at}: value ${j + 1} must be the text in the code, 1 to 40 characters, with no quote, back slash or line break.`,
        );
      }
      const name = isObj(v) && v.label !== undefined ? label(v.label, `${at}: the label of ${value}`) : value;
      return { value, label: name };
    });
    if (new Set(values.map((v) => v.value)).size !== values.length) bad(`${at}: two values are the same.`);
    if (typeof raw.default !== "string" || !values.some((v) => v.value === raw.default)) {
      return bad(`${at}: default must be one of its values: ${values.map((v) => v.value).join(", ")}.`);
    }
    return { id, label: name, kind: "choice", values, default: raw.default };
  }
  if (raw.kind === "range") {
    const { min, max, step } = raw;
    if (!num(min) || !num(max) || !num(step)) return bad(`${at}: min, max and step must be numbers.`);
    if (!(min < max)) return bad(`${at}: min must be less than max.`);
    if (!(step > 0) || (max - min) / step > STEPS_MAX) {
      return bad(`${at}: step must be more than 0, and at most ${STEPS_MAX} steps from min to max.`);
    }
    const unit = raw.unit ?? "";
    if (typeof unit !== "string" || !UNIT.test(unit)) {
      return bad(`${at}: unit must be up to five letters, such as px or ms, or %, or "".`);
    }
    if (!num(raw.default) || raw.default < min || raw.default > max) {
      return bad(`${at}: default must be a number from ${min} to ${max}.`);
    }
    return { id, label: name, kind: "range", min, max, step, unit, default: raw.default };
  }
  return bad(`${at}: kind must be choice or range.`);
}

/**
 * The value right before an option's marker at `mark` in a text: where it
 * starts and ends, and what it is. For a choice, one of its values, bare
 * or in quotes; for a range, a number with no unit or the option's unit,
 * bare or in quotes. Throws with a reason when the text before the marker
 * holds no such value.
 */
export function valueAt(text: string, mark: number, o: OptionSpec): { start: number; end: number; value: OptionValue } {
  const head = text.slice(0, mark).replace(/[ \t]+$/, "");
  const at = `option ${o.id}`;
  const after = `Write the value right before ${marker(o.id)}, on the same line, such as`;
  if (o.kind === "range") {
    const m = /(-?(?:\d+(?:\.\d*)?|\.\d+))([A-Za-z%]*)(["'`]?)$/.exec(head);
    const before = m ? head[m.index - 1] : undefined;
    if (!m || (before !== undefined && /[A-Za-z0-9_$.]/.test(before))) {
      return bad(`${at}: no number before its marker. ${after} 320${o.unit} ${marker(o.id)}.`);
    }
    const unit = m[2]!;
    if (unit !== "" && unit.toLowerCase() !== o.unit.toLowerCase()) {
      return bad(`${at}: the value before its marker has the unit ${unit}, not ${o.unit || "none"}.`);
    }
    return { start: m.index, end: m.index + m[1]!.length, value: Number(m[1]) };
  }
  // The longest value first: "ease-in-out" before "ease".
  for (const v of [...o.values].sort((a, b) => b.value.length - a.value.length)) {
    for (const q of ['"', "'", "`", ""]) {
      const tail = `${q}${v.value}${q}`;
      if (!head.endsWith(tail)) continue;
      const start = head.length - tail.length;
      if (q === "" && start > 0 && WORD.test(head[start - 1]!)) continue;
      const s = start + q.length;
      return { start: s, end: s + v.value.length, value: v.value };
    }
  }
  return bad(
    `${at}: the text before its marker is not one of its values (${o.values.map((v) => v.value).join(", ")}). ${after} "${o.default}" ${marker(o.id)}.`,
  );
}

/**
 * Checks the options that the agent gives with a take's note, against the
 * take's files. Each option's marker must be in exactly one place in the
 * files, right after its default value. Returns each option with the file
 * that holds it. A refusal is an OnsiteError with a reason for the agent.
 */
export function cleanOptions(raw: unknown, files: ReadonlyArray<{ path: string; content: string }>): TakeOption[] {
  if (raw === undefined || raw === null) return [];
  if (!Array.isArray(raw)) return bad("options must be a list.");
  if (raw.length > MAX_OPTIONS) bad(`A take has at most ${MAX_OPTIONS} options; you gave ${raw.length}.`);
  const out: TakeOption[] = [];
  raw.forEach((r, i) => {
    const o = spec(r, i);
    if (out.some((x) => x.id === o.id)) bad(`Two options have the id ${o.id}.`);
    const found = files.flatMap((f) => markers(f.content, o.id).map((at) => ({ f, at })));
    if (found.length === 0) {
      bad(
        `option ${o.id}: no file of the take holds its marker. Write ${marker(o.id)} right after the value in the take's file, such as ${o.kind === "range" ? `${o.default}${o.unit}` : `"${o.default}"`} ${marker(o.id)}, then call take_note again.`,
      );
    }
    if (found.length > 1) {
      bad(`option ${o.id}: its marker is in ${found.length} places; keep one, right after the value.`);
    }
    const { f, at } = found[0]!;
    const v = valueAt(f.content, at, o);
    if (o.kind === "range" ? Math.abs((v.value as number) - o.default) > 1e-9 : v.value !== o.default) {
      bad(
        `option ${o.id}: the value before its marker is ${v.value}, but its default is ${o.default}. Make them the same.`,
      );
    }
    out.push({ ...o, path: f.path });
  });
  return out;
}

/**
 * Checks a value that the person chose for an option: one of a choice's
 * values, or a number in a range's bounds, which goes to the nearest step.
 */
export function checkValue(o: OptionSpec, v: unknown): OptionValue {
  if (o.kind === "choice") {
    if (typeof v !== "string" || !o.values.some((x) => x.value === v)) {
      return bad(`value must be one of ${o.values.map((x) => x.value).join(", ")}.`);
    }
    return v;
  }
  if (!num(v) || v < o.min || v > o.max) return bad(`value must be a number from ${o.min} to ${o.max}.`);
  const snapped = Math.min(o.max, Math.max(o.min, o.min + Math.round((v - o.min) / o.step) * o.step));
  return Number(rangeText(o, snapped));
}

/**
 * Writes a value of an option into the text of its file: only the value
 * changes, so its quotes and its unit stay. Throws when the marker is
 * gone, is in more than one place, or no value is before it.
 */
export function writeOption(text: string, o: TakeOption, value: OptionValue): string {
  const found = markers(text, o.id);
  if (found.length !== 1) {
    throw new OnsiteError(
      "not_found",
      found.length === 0
        ? `The marker of ${o.label} is no longer in ${o.path}.`
        : `The marker of ${o.label} is in ${found.length} places in ${o.path}.`,
    );
  }
  const at = valueAt(text, found[0]!, o);
  const next = o.kind === "range" ? rangeText(o, value as number) : String(value);
  return text.slice(0, at.start) + next + text.slice(at.end);
}

/** A text without the options' marker comments, and without the space before each one. */
export const stripMarks = (text: string): string => text.replace(MARKS, "");

/** A value as the card and the export show it: a choice's label, or a range's number with its unit. */
export function valueText(o: OptionSpec, v: OptionValue): string {
  if (o.kind === "choice") return o.values.find((x) => x.value === v)?.label ?? String(v);
  if (o.unit === "") return String(v);
  return o.unit === "%" ? `${v}%` : `${v} ${o.unit}`;
}
