// The quick chat: an Alt-click with the panel closed opens a small
// composer beside the element, not the panel. It is the panel's own
// composer (views.ts, renderComposer) in a card. The draft, the selection
// and the number of takes are the overlay's, so the card and the panel
// share them. This file holds where the card sits; the overlay draws it.
//
// With two or more elements, or a chosen comment, the card carries a tab
// with the chips (T-025). The tab docks to the element's frame: below the
// element, the tab's top touches the frame's bottom edge; above it, the tab
// sits on the card's bottom edge and touches the frame's top edge. With one
// element and no comment there is no tab: the card sits a small gap from
// the frame, lined up with its left edge.

import type { Box, Viewport } from "./dock.ts";
import { BAR_GAP } from "./frames.ts";

/** The quick chat's width, in pixels, when the viewport has room: enough for a row of chips. */
export const QUICK_W = 360;

/** The space between the card and the viewport's edge when the viewport has room for it. */
export const QUICK_EDGE = 12;

/** The space between the card and the frame when the card has no tab, or sits beside the element. */
export const QUICK_GAP = 6;

/** The least distance from the card's side to the tab: the tab's curved corners stay clear of the card's round corners. */
export const TAB_INSET = 30;

/** The space from the viewport's edge: QUICK_EDGE, or BAR_GAP on a viewport too narrow for it. */
export const quickEdge = (v: Viewport) => (v.w >= QUICK_W + QUICK_EDGE * 2 ? QUICK_EDGE : BAR_GAP);

/** The quick chat's width for a viewport: QUICK_W, or the viewport less the edge on each side. */
export const quickWidth = (v: Viewport) => Math.max(200, Math.min(QUICK_W, v.w - quickEdge(v) * 2));

/** Where the quick chat sits, which side of the element, and where its tab sits inside it. */
export interface QuickSpot {
  left: number;
  top: number;
  side: "below" | "above" | "right" | "left" | "inside";
  /** The tab's left edge from the card's left edge, in pixels. 0 when the card has no tab. */
  tabX: number;
}

/** The gaps for spotNear: from the viewport's edge, above or below the element, beside it; and the left edge wanted above or below. */
export interface SpotGaps {
  edge: number;
  y: number;
  x: number;
  left: number;
}

/**
 * Where a card sits for an element's box, so it never covers the element:
 * below it when there is room, as a reply sits under what it answers, else
 * above it, else outside its right or left side, lined up with its top.
 * Only when none fits does it go inside, at the bottom edge. It stays inside
 * the viewport. The question card (question.ts) sits by the same rule. A
 * side that fits but covers a box in `avoid`, such as the card of a take's
 * note, gives way to the next side that fits and covers none (T-042).
 */
export function spotNear(
  el: Box,
  size: { w: number; h: number },
  v: Viewport,
  gaps: SpotGaps = { edge: BAR_GAP, y: BAR_GAP, x: BAR_GAP, left: el.left },
  avoid: Box[] = [],
): { left: number; top: number; side: QuickSpot["side"] } {
  const { edge: e, y, x } = gaps;
  const left = Math.max(e, Math.min(gaps.left, v.w - size.w - e));
  const below = el.top + el.height + y;
  const above = el.top - y - size.h;
  const top = Math.max(e, Math.min(el.top, v.h - size.h - e));
  const outRight = el.left + el.width + x;
  const outLeft = el.left - x - size.w;
  const fit = [
    { left, top: below, side: "below" as const, fits: below + size.h <= v.h - e },
    { left, top: above, side: "above" as const, fits: above >= e },
    { left: outRight, top, side: "right" as const, fits: outRight + size.w <= v.w - e },
    { left: outLeft, top, side: "left" as const, fits: outLeft >= e },
  ].filter((s) => s.fits);
  const clear = (s: { left: number; top: number }) =>
    !avoid.some(
      (a) =>
        s.left < a.left + a.width && s.left + size.w > a.left && s.top < a.top + a.height && s.top + size.h > a.top,
    );
  const at = fit.find(clear) ?? fit[0];
  if (at) return { left: at.left, top: at.top, side: at.side };
  const inside = Math.max(e, Math.min(el.top + el.height - x - size.h, v.h - size.h - e));
  return { left, top: inside, side: "inside" };
}

/**
 * Where the quick chat sits for an element's frame (the element's box and
 * 4 px around it), by the rule of spotNear, with the edge of quickEdge.
 *
 * `size.h` is the whole card, its tab included. `size.tab` is the tab's
 * size, or undefined when the card has no tab. Below and above, a tab docks:
 * it touches the frame and lines up with the frame's left edge. With no tab,
 * the card keeps a small gap and lines up with the frame's left edge. Beside
 * and inside, the tab stays on top and the card keeps a small gap. It
 * keeps off the boxes in `avoid` when a side has room for that (T-042).
 */
export function quickSpot(
  frame: Box,
  size: { w: number; h: number; tab?: { w: number; h: number } },
  v: Viewport,
  avoid: Box[] = [],
): QuickSpot {
  const tab = size.tab;
  const spot = spotNear(
    frame,
    size,
    v,
    {
      edge: quickEdge(v),
      y: tab ? 0 : QUICK_GAP,
      x: QUICK_GAP,
      left: tab ? frame.left - TAB_INSET : frame.left,
    },
    avoid,
  );
  if (!tab) return { ...spot, tabX: 0 };
  const docked = spot.side === "below" || spot.side === "above";
  const tabX = docked ? Math.max(TAB_INSET, Math.min(frame.left - spot.left, size.w - tab.w - TAB_INSET)) : TAB_INSET;
  return { ...spot, tabX };
}
