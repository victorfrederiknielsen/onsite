// The check of a take's note card (T-024, T-030). The note is for a
// designer: a title, why the take helps, and a few points on what
// changed, in plain words. The check cleans what it can and refuses the
// rest with a plain reason, so the agent writes the note again.

import {
  NOTE_POINT_MAX,
  NOTE_POINTS_MAX,
  NOTE_POINTS_MIN,
  NOTE_TITLE_MAX,
  NOTE_WHY_MAX,
  type NoteCard,
} from "./contracts.ts";
import { OnsiteError } from "./errors.ts";

/** The shortest title, why line and point, in characters. */
const TITLE_MIN = 3;
const WHY_MIN = 20;
const POINT_MIN = 3;

/** A code block: three backticks or three tildes. */
const CODE_BLOCK = /```|~~~/;
/** A token that holds a forward or a back slash. */
const SLASHED = /\S*[/\\]\S*/g;
/** Control characters, except the white space that the collapse turns into spaces. */
// biome-ignore lint/suspicious/noControlCharactersInRegex: the note must hold no control characters.
const CONTROL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g;
/** A list mark at the start of a point: "- ", "* ", "• " or "1. ". */
const LIST_MARK = /^(?:[-*+•]|\d+[.)])\s+/;

/**
 * True when a slashed token reads as a path: two or more slashes, a
 * slash or "~" or "." at its start, or a file name at its end. "and/or"
 * and "light/dark" are words, not paths.
 */
function pathLike(core: string): boolean {
  const parts = core.split(/[/\\]+/);
  return parts.length > 2 || /^[/\\~.]/.test(core) || /\.[A-Za-z0-9]{1,6}$/.test(parts.at(-1) ?? "");
}

/** A path shortened to its last part: `src/components/ProjectCard.tsx` becomes `ProjectCard.tsx`. */
function lastPart(token: string): string {
  const m = /^([("'“‘[*]*)(.*?)([)"'”’\],.;:!?*]*)$/.exec(token)!;
  const [, lead, core, tail] = m as unknown as [string, string, string, string];
  if (!pathLike(core)) return token;
  const last =
    core
      .split(/[/\\]+/)
      .filter((p) => p !== "")
      .at(-1) ?? "";
  return `${lead}${last}${tail}`;
}

/**
 * Cleans one field of the card: drops control characters and backticks,
 * collapses white space, and shortens each path to its last part. It
 * refuses a field that is not a string, holds a code block, or is out of
 * min to max characters after the clean.
 */
function cleanField(v: unknown, name: string, min: number, max: number, hint: string): string {
  if (typeof v !== "string") throw new OnsiteError("bad_request", `${name} must be a string.`);
  if (CODE_BLOCK.test(v)) {
    throw new OnsiteError(
      "bad_request",
      `${name} holds a code block. Write it again in plain words for a designer, with no code.`,
    );
  }
  const clean = v.replace(CONTROL, "").replace(/`/g, "").replace(/\s+/g, " ").trim().replace(SLASHED, lastPart);
  if (clean.length < min || clean.length > max) {
    throw new OnsiteError("bad_request", `${name} is ${clean.length} characters; write ${min} to ${max}. ${hint}`);
  }
  return clean;
}

/** Drops the bold marks of a field that holds plain text only. */
const plain = (s: string) => s.replace(/\*\*/g, "");

/**
 * Checks and cleans a take's note card (T-030). The title and the why
 * line are plain text; a point may hold `**bold**` for a lead word. A
 * point loses a list mark at its start. A refusal is an OnsiteError with
 * a reason that the agent reads.
 */
export function cleanCard(input: { title: unknown; why: unknown; points: unknown }): NoteCard {
  const title = plain(
    cleanField(
      input.title,
      "title",
      TITLE_MIN,
      NOTE_TITLE_MAX,
      "Name the idea in a few words, such as Plan cards first.",
    ),
  );
  const why = plain(cleanField(input.why, "why", WHY_MIN, NOTE_WHY_MAX, "Say in one sentence why the take helps."));
  if (!Array.isArray(input.points)) throw new OnsiteError("bad_request", "points must be a list of strings.");
  if (input.points.length < NOTE_POINTS_MIN || input.points.length > NOTE_POINTS_MAX) {
    throw new OnsiteError(
      "bad_request",
      `points has ${input.points.length} items; write ${NOTE_POINTS_MIN} to ${NOTE_POINTS_MAX} short points on what changed.`,
    );
  }
  const points = input.points.map((p, i) =>
    cleanField(
      typeof p === "string" ? p.trim().replace(LIST_MARK, "") : p,
      `point ${i + 1}`,
      POINT_MIN,
      NOTE_POINT_MAX,
      "Keep each point to one short line on what changed.",
    ),
  );
  return { title, why, points };
}

/** The card as plain text: the title, the why line and the points, one per line, with no bold marks. */
export function cardText(card: NoteCard): string {
  return [card.title, card.why, ...card.points.map((p) => `- ${plain(p)}`)].join("\n");
}
