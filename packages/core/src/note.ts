// The check of a take's note (T-024). The note is for a designer: the idea
// of the take and why it helps, in plain words. The check cleans what it
// can and refuses the rest with a plain reason, so the agent writes the
// note again.

import { NOTE_MAX, NOTE_MIN } from "./contracts.ts";
import { OnsiteError } from "./errors.ts";

/** A code block: three backticks or three tildes. */
const CODE_BLOCK = /```|~~~/;
/** A token that holds a forward or a back slash. */
const SLASHED = /\S*[/\\]\S*/g;
/** Control characters, except the white space that the collapse turns into spaces. */
// biome-ignore lint/suspicious/noControlCharactersInRegex: the note must hold no control characters.
const CONTROL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g;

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
  const m = /^([("'“‘[]*)(.*?)([)"'”’\],.;:!?]*)$/.exec(token)!;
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
 * Checks and cleans the text of a take's note. It collapses white space,
 * drops backticks, and shortens each path to its last part. It refuses a
 * code block and a text out of NOTE_MIN to NOTE_MAX characters after the
 * clean, with a reason that the agent reads.
 */
export function cleanNote(text: unknown): string {
  if (typeof text !== "string") throw new OnsiteError("bad_request", "text must be a string.");
  if (CODE_BLOCK.test(text)) {
    throw new OnsiteError(
      "bad_request",
      "The note holds a code block. Write it again in plain words for a designer: the idea and why it helps, with no code.",
    );
  }
  const clean = text.replace(CONTROL, "").replace(/`/g, "").replace(/\s+/g, " ").trim().replace(SLASHED, lastPart);
  if (clean.length < NOTE_MIN) {
    throw new OnsiteError(
      "bad_request",
      `The note is ${clean.length} characters; write ${NOTE_MIN} to ${NOTE_MAX}. Say the idea of the take and why it helps, in one to three sentences.`,
    );
  }
  if (clean.length > NOTE_MAX) {
    throw new OnsiteError(
      "bad_request",
      `The note is ${clean.length} characters; write ${NOTE_MIN} to ${NOTE_MAX}. Keep the idea and why it helps, in one to three short sentences, and leave out the details.`,
    );
  }
  return clean;
}
