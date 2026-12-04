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

/** A box that a card keeps off. `weight` is how much a covered pixel of it counts when no spot is clear (1 by default). */
export type Obstacle = Box & { weight?: number };

/** How far a card goes past the boxes in its way on one side, from its first spot there, in pixels (T-044). */
export const QUICK_REACH = 120;

/**
 * How much a covered pixel counts when the quick chat has no clear spot
 * (T-044). A covered bar or tag loses its buttons, such as Keep and Skip.
 * A covered card of a take's note loses a few lines of text.
 */
export const QUICK_COVER = { bar: 4, card: 1 };

/** What the quick chat keeps off (T-044): every bar and tag, and the card of a take's note, as placed in this frame. */
export interface QuickRoom {
  bars: Box[];
  card: Box | null;
}

/** The area that two boxes share, in square pixels. */
const shared = (a: Box, b: Box) =>
  Math.max(0, Math.min(a.left + a.width, b.left + b.width) - Math.max(a.left, b.left)) *
  Math.max(0, Math.min(a.top + a.height, b.top + b.height) - Math.max(a.top, b.top));

/**
 * Where a card sits for an element's box, so it never covers the element:
 * below it when there is room, as a reply sits under what it answers, else
 * above it, else outside its right or left side, lined up with its top.
 * Only when none fits does it go inside, at the bottom edge. It stays inside
 * the viewport. The question card (question.ts) sits by the same rule.
 *
 * It keeps off the boxes in `avoid` (T-042, T-044): it takes the first
 * side whose spot covers none. When each side's spot covers one, it tries
 * the spots just past the boxes in the way, side by side, within
 * QUICK_REACH: above moves up, below moves down, beside moves up or down.
 * So it sits above the bar that sits above its element. When no spot is
 * clear, the card goes to the spot that covers the least, by weight.
 *
 * `prefer` is the side the card opened on: it comes first while it fits,
 * with its spots past the boxes in the way before any other side.
 * When the element and the card do not fit the viewport together and that
 * side is above or below with no room, the card stops at that edge of the
 * viewport, over the element, as a bar does (frames.ts, barSpot, B5). It
 * goes there too, or just past the bar there, when that side has room but
 * no clear spot and the edge is near. So it does not jump beside the
 * element when the element's top leaves the screen (T-044, B3-3).
 */
export function spotNear(
  el: Box,
  size: { w: number; h: number },
  v: Viewport,
  gaps: SpotGaps = { edge: BAR_GAP, y: BAR_GAP, x: BAR_GAP, left: el.left },
  avoid: Obstacle[] = [],
  prefer?: QuickSpot["side"],
): { left: number; top: number; side: QuickSpot["side"] } {
  type Side = Exclude<QuickSpot["side"], "inside">;
  type Spot = { left: number; top: number; side: Side; fits: boolean; edge?: boolean };
  const { edge: e, y, x } = gaps;
  const left = Math.max(e, Math.min(gaps.left, v.w - size.w - e));
  const below = el.top + el.height + y;
  const above = el.top - y - size.h;
  const top = Math.max(e, Math.min(el.top, v.h - size.h - e));
  const outRight = el.left + el.width + x;
  const outLeft = el.left - x - size.w;
  const spots: Record<Side, Spot> = {
    below: { left, top: below, side: "below", fits: below + size.h <= v.h - e },
    above: { left, top: above, side: "above", fits: above >= e },
    right: { left: outRight, top, side: "right", fits: outRight + size.w <= v.w - e },
    left: { left: outLeft, top, side: "left", fits: outLeft >= e },
  };
  // The element and the card do not fit the viewport together: the side it keeps stops at the viewport's edge.
  const tall = el.height + size.h + y + e * 2 > v.h;
  const edges: Partial<Record<Side, Spot>> = {};
  if (tall && prefer === "above")
    edges.above = { left, top: Math.min(e, el.top + el.height - x - size.h), side: "above", fits: true, edge: true };
  if (tall && prefer === "below")
    edges.below = { left, top: Math.max(v.h - e - size.h, el.top + x), side: "below", fits: true, edge: true };
  // With no room on that side, the spot at the edge takes its place.
  for (const side of ["above", "below"] as const) {
    const at = edges[side];
    if (at && !spots[side].fits) {
      spots[side] = at;
      delete edges[side];
    }
  }
  const kept = prefer && prefer !== "inside" ? prefer : undefined;
  const order = (["below", "above", "right", "left"] as const).filter((s) => s !== kept);
  const boxOf = (s: Spot): Box => ({ left: s.left, top: s.top, width: size.w, height: size.h });
  const cover = (s: Spot) => avoid.reduce((n, a) => n + (a.weight ?? 1) * shared(boxOf(s), a), 0);
  const inView = (t: number) => t >= e && t + size.h <= v.h - e;
  /** The spots past the boxes that `s` covers, nearest first, within QUICK_REACH of `s`. */
  const past = (s: Spot): Spot[] => {
    const up = s.side === "above" && !s.edge;
    const down = s.side === "below" && !s.edge;
    if (up || down) {
      // Above moves up, below moves down, past each box in the way in turn.
      const out: Spot[] = [];
      let t = s;
      for (let i = 0; i < avoid.length; i++) {
        const hit = avoid.filter((a) => shared(boxOf(t), a) > 0);
        if (hit.length === 0) break;
        const to = up
          ? Math.min(...hit.map((a) => a.top)) - x - size.h
          : Math.max(...hit.map((a) => a.top + a.height)) + x;
        if (Math.abs(to - s.top) > QUICK_REACH || !inView(to)) break;
        t = { ...s, top: to };
        out.push(t);
      }
      return out;
    }
    // Beside the element, or at the viewport's edge over it: the rows just past each box, up or down.
    return avoid
      .flatMap((a) => [a.top + a.height + x, a.top - x - size.h])
      .filter((t) => inView(t) && Math.abs(t - s.top) <= QUICK_REACH)
      .sort((a, b) => Math.abs(a - s.top) - Math.abs(b - s.top))
      .map((t) => ({ ...s, top: t }));
  };
  // The side it keeps first, with each of its spots: its own, past the boxes in the way, and at the edge
  // while that edge is within QUICK_REACH. Then each other side's own spot, then the spots past the boxes.
  const own = kept ? spots[kept] : undefined;
  const edge = kept ? edges[kept] : undefined;
  const first = own?.fits
    ? [own, ...past(own), ...(edge && Math.abs(edge.top - own.top) <= QUICK_REACH ? [edge, ...past(edge)] : [])]
    : [];
  const fit = order.map((side) => spots[side]).filter((s) => s.fits);
  const tried = [...first, ...fit, ...fit.flatMap(past)];
  const free = tried.find((t) => cover(t) === 0);
  if (free) return { left: free.left, top: free.top, side: free.side };
  // No spot is clear: the one that covers the least, the first of those on a tie.
  let best: Spot | undefined;
  let low = Number.POSITIVE_INFINITY;
  for (const t of tried) {
    const k = cover(t);
    if (k < low) {
      best = t;
      low = k;
    }
  }
  if (best) return { left: best.left, top: best.top, side: best.side };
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
 * and inside, the tab stays on top and the card keeps a small gap.
 *
 * It keeps off every bar and tag and the card of a take's note in `room`
 * (T-042, T-044). The card goes first: the layer places it, then the
 * quick chat keeps off it. When no spot is clear, the quick chat covers
 * the least, and a bar counts more than the card (QUICK_COVER). `prefer`
 * is the side it opened on (spotNear).
 */
export function quickSpot(
  frame: Box,
  size: { w: number; h: number; tab?: { w: number; h: number } },
  v: Viewport,
  room: Partial<QuickRoom> = {},
  prefer?: QuickSpot["side"],
): QuickSpot {
  const tab = size.tab;
  const avoid: Obstacle[] = [
    ...(room.bars ?? []).map((b) => ({ ...b, weight: QUICK_COVER.bar })),
    ...(room.card ? [{ ...room.card, weight: QUICK_COVER.card }] : []),
  ];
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
    prefer,
  );
  if (!tab) return { ...spot, tabX: 0 };
  const docked = spot.side === "below" || spot.side === "above";
  const tabX = docked ? Math.max(TAB_INSET, Math.min(frame.left - spot.left, size.w - tab.w - TAB_INSET)) : TAB_INSET;
  return { ...spot, tabX };
}
