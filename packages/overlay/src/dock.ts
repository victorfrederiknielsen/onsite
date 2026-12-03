// Where the dock, the panel and the dock's tooltip sit: six anchors, the
// nearest anchor to a point, the neighbour of an anchor, and the anchor
// that keeps the panel off what the person works on. Pure functions of the
// viewport's size, so the tests need no layout.

import type { DockAnchor } from "@onsite/core";

/** The six anchors, in reading order. */
export const ANCHORS: readonly DockAnchor[] = [
  "top-left",
  "top-center",
  "top-right",
  "bottom-left",
  "bottom-center",
  "bottom-right",
];

/** The anchor when the person has chosen none. */
export const DEFAULT_ANCHOR: DockAnchor = "bottom-right";

/** The space between the viewport's edge and the dock, the panel or the tooltip, in pixels. */
export const EDGE = 24;
/** The dock's size, in pixels. */
export const DOCK = 48;
/** The space between the dock and the panel, in pixels. */
export const GAP = 12;
/** The space between the dock and its tooltip, in pixels. */
export const TIP_GAP = 8;
/** The panel's width when the viewport has room, in pixels. */
export const PANEL_W = 400;
/**
 * The panel's height when the viewport has room, in pixels. The panel keeps
 * this one height for every view, so its header, its composer and the dock
 * stay in place while the thread grows or the view changes (T-035).
 */
export const PANEL_H = 560;
/** The tooltip's width, in pixels. */
export const TIP_W = 220;
/** A move shorter than this, in pixels, is a click, not a drag. */
export const DRAG_MIN = 4;

export type Row = "top" | "bottom";
export type Col = "left" | "center" | "right";

export interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface Viewport {
  w: number;
  h: number;
}

export function isAnchor(v: unknown): v is DockAnchor {
  return typeof v === "string" && (ANCHORS as readonly string[]).includes(v);
}

/** The anchor in v, or bottom-right for anything else. */
export function anchorFrom(v: unknown): DockAnchor {
  return isAnchor(v) ? v : DEFAULT_ANCHOR;
}

export const rowOf = (a: DockAnchor): Row => (a.startsWith("top") ? "top" : "bottom");
export const colOf = (a: DockAnchor): Col => (a.endsWith("left") ? "left" : a.endsWith("right") ? "right" : "center");
const COLS: readonly Col[] = ["left", "center", "right"];
const anchorAt = (row: Row, col: Col) => `${row}-${col}` as DockAnchor;

/** The left edge of a box of this width in a column. */
function leftIn(col: Col, width: number, v: Viewport): number {
  const left = col === "left" ? EDGE : col === "right" ? v.w - EDGE - width : (v.w - width) / 2;
  return Math.max(0, left);
}

/** The dock's box at an anchor. */
export function dockBox(a: DockAnchor, v: Viewport): Box {
  const top = rowOf(a) === "top" ? EDGE : v.h - EDGE - DOCK;
  return { left: leftIn(colOf(a), DOCK, v), top: Math.max(0, top), width: DOCK, height: DOCK };
}

/** The dock's centre at an anchor. */
export function dockCenter(a: DockAnchor, v: Viewport): { x: number; y: number } {
  const b = dockBox(a, v);
  return { x: b.left + b.width / 2, y: b.top + b.height / 2 };
}

/**
 * Where a box beside the dock goes: the panel, or the tooltip. Top anchors
 * put it below the dock; bottom anchors put it above. Left and right
 * anchors align it to that side; centre anchors centre it. `top` or
 * `bottom` holds its distance from that edge of the viewport.
 */
export interface Beside {
  left: number;
  width: number;
  top?: number;
  bottom?: number;
  maxHeight: number;
}

export function besideBox(a: DockAnchor, v: Viewport, want: number, gap = GAP): Beside {
  const width = Math.max(0, Math.min(want, v.w - 2 * EDGE));
  const left = leftIn(colOf(a), width, v);
  const off = EDGE + DOCK + gap;
  const maxHeight = Math.max(0, v.h - off - EDGE);
  return rowOf(a) === "top" ? { left, width, top: off, maxHeight } : { left, width, bottom: off, maxHeight };
}

/** The panel's height in a viewport: PANEL_H, or less when the viewport has less room beside the dock. */
export function panelHeight(a: DockAnchor, v: Viewport): number {
  return Math.min(PANEL_H, besideBox(a, v, PANEL_W).maxHeight);
}

/**
 * Where the menu goes while the panel is open: over the panel, just under
 * the ⋯ button in the panel's header, with its right edge at the button's
 * right edge (T-035). It stays inside the panel, so it never covers the
 * dock or the page.
 */
export function overPanel(panel: Box, button: Box, want: number, gap = 4): Box {
  const width = Math.max(0, Math.min(want, panel.width));
  const right = button.left + button.width;
  const left = Math.max(panel.left, Math.min(right - width, panel.left + panel.width - width));
  const top = button.top + button.height + gap;
  return { left, top, width, height: Math.max(0, panel.top + panel.height - gap - top) };
}

/** The box beside the dock as a rect, for a content height. */
export function besideRect(a: DockAnchor, v: Viewport, want: number, height: number, gap = GAP): Box {
  const b = besideBox(a, v, want, gap);
  const h = Math.min(height, b.maxHeight);
  const top = b.top ?? v.h - (b.bottom ?? 0) - h;
  return { left: b.left, top, width: b.width, height: h };
}

/** The side of the dock that the toast's pill grows to (T-037). */
export type PillSide = "left" | "right";

/**
 * The pill grows away from the nearest screen edge: to the left for a dock
 * at the right, and to the right for a dock at the left. A dock at the
 * centre can grow either way (pillSides); this is its side when both sides
 * are as good.
 */
export function pillSide(a: DockAnchor): PillSide {
  return colOf(a) === "right" ? "left" : "right";
}

/** The sides that the pill can grow to at an anchor, the first side first (T-045). */
export function pillSides(a: DockAnchor): PillSide[] {
  return colOf(a) === "center" ? ["right", "left"] : [pillSide(a)];
}

/** The space that the pill keeps from the parts it keeps off (T-045), in pixels. */
export const PILL_GAP = 8;

/** The toast's pill: its box and the side it grows to. */
export interface PillBox extends Box {
  side: PillSide;
}

/**
 * Where the toast's pill goes (T-037). It keeps the dock's end: the dock's
 * right edge for a pill that grows left, the dock's left edge for a pill
 * that grows right. So the logo at that end stays at the dock's place.
 *
 * The pill is `want` wide, at least the dock's size, and at most the room
 * from that end to the viewport's edge gap. It is `tall` high, at least the
 * dock's size, centred on the dock and inside the viewport. Where it would
 * cover the open panel, it stops at the panel's edge: a panel above or below
 * the dock's row limits its height, and a panel on the dock's row limits
 * its width.
 *
 * `parts` are the other parts that the pill keeps off (T-045): the card of
 * a take's note, the quick chat and the selected elements. A part on the
 * pill's row, on its side, stops it PILL_GAP short of the part. A part that
 * reaches the dock leaves the pill the dock's size.
 */
export function pillBox(
  a: DockAnchor,
  v: Viewport,
  want: number,
  tall = DOCK,
  panel: Box | null = null,
  side: PillSide = pillSide(a),
  parts: readonly Box[] = [],
): PillBox {
  const dock = dockBox(a, v);
  const end = side === "left" ? dock.left + DOCK : dock.left;
  const mid = dock.top + DOCK / 2;
  const least = DOCK / 2;
  let half = Math.max(least, Math.min(Math.ceil(tall / 2), mid, v.h - mid));
  let room = side === "left" ? end - EDGE : v.w - EDGE - end;
  const box = (): PillBox => {
    const width = Math.max(DOCK, Math.min(want, room));
    return { side, left: side === "left" ? end - width : end, top: mid - half, width, height: half * 2 };
  };
  if (panel && overlap(box(), panel) > 0) {
    const below = panel.top >= dock.top + DOCK;
    const above = panel.top + panel.height <= dock.top;
    if (below) half = Math.max(least, Math.min(half, panel.top - mid));
    else if (above) half = Math.max(least, Math.min(half, mid - panel.top - panel.height));
    else room = Math.min(room, side === "left" ? end - panel.left - panel.width : panel.left - end);
  }
  for (const p of parts) {
    // Only a part on the pill's row, with the gap, and on the pill's side of the dock's end.
    if (p.top - PILL_GAP >= mid + half || p.top + p.height + PILL_GAP <= mid - half) continue;
    if (side === "right" && p.left + p.width > end) room = Math.min(room, p.left - PILL_GAP - end);
    if (side === "left" && p.left < end) room = Math.min(room, end - p.left - p.width - PILL_GAP);
  }
  return box();
}

/** The anchor whose dock centre is nearest to a point. */
export function nearestAnchor(x: number, y: number, v: Viewport): DockAnchor {
  let best: DockAnchor = DEFAULT_ANCHOR;
  let bestD = Number.POSITIVE_INFINITY;
  for (const a of ANCHORS) {
    const c = dockCenter(a, v);
    const d = (c.x - x) ** 2 + (c.y - y) ** 2;
    if (d < bestD) {
      best = a;
      bestD = d;
    }
  }
  return best;
}

/** The neighbouring anchor in an arrow key's direction, or the same anchor at the edge. */
export function neighbour(a: DockAnchor, key: string): DockAnchor {
  const col = COLS.indexOf(colOf(a));
  if (key === "ArrowLeft") return anchorAt(rowOf(a), COLS[Math.max(0, col - 1)] ?? "left");
  if (key === "ArrowRight") return anchorAt(rowOf(a), COLS[Math.min(2, col + 1)] ?? "right");
  if (key === "ArrowUp") return anchorAt("top", colOf(a));
  if (key === "ArrowDown") return anchorAt("bottom", colOf(a));
  return a;
}

/** The part of a rect inside the viewport, or null when none of it shows. */
export function clip(r: Box, v: Viewport): Box | null {
  const left = Math.max(0, r.left);
  const top = Math.max(0, r.top);
  const right = Math.min(v.w, r.left + r.width);
  const bottom = Math.min(v.h, r.top + r.height);
  return right > left && bottom > top ? { left, top, width: right - left, height: bottom - top } : null;
}

/** The area two rects share. */
export function overlap(a: Box, b: Box): number {
  const w = Math.min(a.left + a.width, b.left + b.width) - Math.max(a.left, b.left);
  const h = Math.min(a.top + a.height, b.top + b.height) - Math.max(a.top, b.top);
  return w > 0 && h > 0 ? w * h : 0;
}

/** How many grid steps lie between two anchors. */
function steps(a: DockAnchor, b: DockAnchor): number {
  return Math.abs(COLS.indexOf(colOf(a)) - COLS.indexOf(colOf(b))) + (rowOf(a) === rowOf(b) ? 0 : 1);
}

/**
 * The anchor for the dock and the open panel, so that they cover the least
 * of the person's targets. `boxesAt` gives the panel's and the dock's rects
 * at an anchor; `targets` are the targets' rects, cut to the viewport.
 *
 * When nothing at the saved anchor covers a target, the saved anchor wins.
 * Otherwise the anchor with the least covered area wins. Ties go to the
 * saved anchor's edge (top or bottom), then to the anchor nearest the saved
 * one, then to bottom-right. When every anchor covers something, the least
 * covering one still wins: the panel never hides.
 */
export function chooseAnchor(saved: DockAnchor, boxesAt: (a: DockAnchor) => Box[], targets: Box[]): DockAnchor {
  const cover = (a: DockAnchor) => {
    let n = 0;
    for (const b of boxesAt(a)) for (const t of targets) n += overlap(b, t);
    return n;
  };
  if (cover(saved) === 0) return saved;
  const ranked = ANCHORS.map((a, i) => ({
    a,
    key: [cover(a), rowOf(a) === rowOf(saved) ? 0 : 1, steps(a, saved), a === DEFAULT_ANCHOR ? 0 : 1, i],
  }));
  ranked.sort((x, y) => {
    for (let i = 0; i < x.key.length; i++) {
      const d = (x.key[i] ?? 0) - (y.key[i] ?? 0);
      if (d !== 0) return d;
    }
    return 0;
  });
  return ranked[0]?.a ?? saved;
}
