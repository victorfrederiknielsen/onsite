// A frame's outline as four sharp corner brackets, drawn as the logo's are.
// Each bracket is one dash of a closed path round the outline's box. The
// logo's motion (logo.ts) gives each bracket a place in the logo's units;
// this file turns a place into pixels on a box of any size.

import { FRAME_LINE } from "./frames.ts";
import { PERIMETER, SIDE } from "./logo.ts";

/** The length of a bracket's arm on each side of its corner, in pixels. A small box gets shorter arms. */
export const CORNER_ARM = 10;

/** One bracket's dash: the SVG stroke-dasharray and stroke-dashoffset, in pixels. */
export interface CornerDash {
  array: string;
  offset: number;
}

/** A frame's corner brackets: the path round the box, and the dash of each bracket. */
export interface Corners {
  /** The path: from the top-left corner clockwise, inset by half the line, so the line stays inside the box. */
  d: string;
  dashes: CornerDash[];
}

const round = (n: number) => Math.round(n * 100) / 100;

/**
 * The corner brackets of a box w × h pixels. `places` holds each bracket's
 * place in the logo's units (logo.ts, Travel.p), or is null while they rest
 * on their own corners. The logo's square has four sides of SIDE units; a
 * box has two lengths of side. So a place maps side by side: part f of side
 * k is part f of the box's side k. A bracket on a corner of the logo sits
 * on the real corner of the box, also when the box is not square.
 *
 * Each arm is `arm` long, but at most a quarter of the shorter side, so
 * two brackets on one side never meet. Null when the box is too small to
 * hold a line.
 */
export function cornerDashes(
  w: number,
  h: number,
  places: readonly number[] | null,
  arm = CORNER_ARM,
  line = FRAME_LINE,
): Corners | null {
  const half = line / 2;
  const sw = w - line;
  const sh = h - line;
  if (sw <= 0 || sh <= 0) return null;
  const sides = [sw, sh, sw, sh];
  // Where each corner is along the path, from the top-left one.
  const at = [0, sw, sw + sh, 2 * sw + sh];
  const all = 2 * (sw + sh);
  const a = Math.min(arm, sw / 4, sh / 4);
  const d = `M${round(half)} ${round(half)}H${round(w - half)}V${round(h - half)}H${round(half)}Z`;
  const dashes = [0, 1, 2, 3].map((i) => {
    const u = ((((places?.[i] ?? 0) + SIDE * i) % PERIMETER) + PERIMETER) % PERIMETER;
    const k = Math.min(3, Math.floor(u / SIDE));
    const s = at[k]! + ((u - k * SIDE) / SIDE) * sides[k]!;
    // The dash runs from one arm's end to the other's. An offset moves the dash's start back along the path.
    const offset = (((a - s) % all) + all) % all;
    return { array: `${round(2 * a)} ${round(all - 2 * a)}`, offset: round(offset) };
  });
  return { d, dashes };
}

/** True when every bracket sits on a corner: the frame looks as it does at rest. */
export function onCorners(places: readonly number[] | null): boolean {
  return !places || places.every((p) => Math.abs(p / SIDE - Math.round(p / SIDE)) < 1e-6);
}
