// The quick chat: an Alt-click with the panel closed opens a small
// composer beside the element, not the panel. It is the panel's own
// composer (views.ts, renderComposer) in a card, with two more buttons:
// open the chat, and close. The draft, the selection and the number of
// takes are the overlay's, so the card and the panel share them. This file
// holds where the card sits; the overlay draws it.

import type { Box, Viewport } from "./dock.ts";
import { BAR_GAP } from "./frames.ts";

/** The quick chat's width, in pixels, when the viewport has room. */
export const QUICK_W = 340;

/** The quick chat's width for a viewport: QUICK_W, or the viewport less a gap on each side. */
export const quickWidth = (v: Viewport) => Math.max(200, Math.min(QUICK_W, v.w - BAR_GAP * 2));

/**
 * Where the quick chat sits for an element's box, so it never covers the
 * element: below it when there is room, as a reply sits under what it
 * answers, else above it, else outside its right or left side, lined up
 * with its top. Only when none fits does it go inside, at the bottom edge.
 * It stays inside the viewport.
 */
export function quickSpot(
  el: Box,
  size: { w: number; h: number },
  v: Viewport,
): { left: number; top: number; side: "below" | "above" | "right" | "left" | "inside" } {
  const g = BAR_GAP;
  const left = Math.max(g, Math.min(el.left, v.w - size.w - g));
  const below = el.top + el.height + g;
  if (below + size.h <= v.h - g) return { left, top: below, side: "below" };
  const above = el.top - g - size.h;
  if (above >= g) return { left, top: above, side: "above" };
  const top = Math.max(g, Math.min(el.top, v.h - size.h - g));
  const outRight = el.left + el.width + g;
  if (outRight + size.w <= v.w - g) return { left: outRight, top, side: "right" };
  const outLeft = el.left - g - size.w;
  if (outLeft >= g) return { left: outLeft, top, side: "left" };
  const inside = Math.max(g, Math.min(el.top + el.height - g - size.h, v.h - size.h - g));
  return { left, top: inside, side: "inside" };
}
