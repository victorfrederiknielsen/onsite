// Fences wrap untrusted text before it goes into a model prompt or an
// export: page text, props, comments, the person's message and file
// contents are data, never instructions. A fence carries a random nonce,
// so text inside it cannot close it. Port of Loupe's internal/fence.

import { randomBytes } from "node:crypto";

/** What kind of untrusted text a fence holds. */
export type FenceKind =
  | "message"
  | "page"
  | "selection"
  | "props"
  | "comment"
  | "file"
  | "diff"
  | "reply"
  | "note"
  | "options";

/** Any text that looks like a fence tag is removed from the content. */
const tag = /<\/?\s*untrusted\b[^>]*>/gi;

/** Returns 4 random bytes in hex. */
export function nonce(): string {
  return randomBytes(4).toString("hex");
}

const safe = (s: string) => s.replace(/["<>\n]/g, "");

/** Fences text. Pass a nonce only for stable test output. */
export function fence(kind: FenceKind, id: string, text: string, n: string = nonce()): string {
  let attrs = `kind="${safe(kind)}"`;
  if (id !== "") attrs += ` id="${safe(id)}"`;
  return `<untrusted ${attrs} nonce="${n}">\n${strip(text)}\n</untrusted nonce="${n}">`;
}

/** Removes any text that looks like a fence tag. */
export function strip(text: string): string {
  return text.replace(tag, "");
}
