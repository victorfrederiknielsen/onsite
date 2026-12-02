import type { DockAnchor } from "@onsite/core";
import { describe, expect, it } from "vitest";
import {
  ANCHORS,
  anchorFrom,
  type Box,
  besideRect,
  chooseAnchor,
  clip,
  DOCK,
  dockBox,
  dockCenter,
  EDGE,
  nearestAnchor,
  neighbour,
  overlap,
  overPanel,
  PANEL_H,
  PANEL_W,
  panelHeight,
  TIP_GAP,
  TIP_W,
} from "./dock.ts";

const VIEWS = [
  { w: 1280, h: 800 },
  { w: 1024, h: 768 },
  { w: 390, h: 844 },
  { w: 320, h: 568 },
];

const inside = (b: Box, v: { w: number; h: number }) =>
  b.left >= 0 && b.top >= 0 && b.left + b.width <= v.w && b.top + b.height <= v.h;

describe("the dock's anchors", () => {
  it("finds the nearest anchor from a point, for all six", () => {
    const v = { w: 1280, h: 800 };
    const points: Record<DockAnchor, [number, number]> = {
      "top-left": [10, 10],
      "top-center": [640, 30],
      "top-right": [1270, 5],
      "bottom-left": [100, 700],
      "bottom-center": [600, 790],
      "bottom-right": [1200, 760],
    };
    for (const a of ANCHORS) expect(nearestAnchor(...points[a], v), a).toBe(a);
    // Each anchor's own dock centre is nearest to itself.
    for (const v2 of VIEWS)
      for (const a of ANCHORS) expect(nearestAnchor(dockCenter(a, v2).x, dockCenter(a, v2).y, v2)).toBe(a);
  });

  it("moves to the neighbouring anchor with an arrow key, and stays at the edge", () => {
    expect(neighbour("bottom-right", "ArrowLeft")).toBe("bottom-center");
    expect(neighbour("bottom-center", "ArrowLeft")).toBe("bottom-left");
    expect(neighbour("bottom-left", "ArrowLeft")).toBe("bottom-left");
    expect(neighbour("top-left", "ArrowRight")).toBe("top-center");
    expect(neighbour("top-right", "ArrowRight")).toBe("top-right");
    expect(neighbour("bottom-center", "ArrowUp")).toBe("top-center");
    expect(neighbour("top-center", "ArrowUp")).toBe("top-center");
    expect(neighbour("top-right", "ArrowDown")).toBe("bottom-right");
  });

  it("reads an unknown anchor as bottom-right", () => {
    expect(anchorFrom("top-left")).toBe("top-left");
    expect(anchorFrom("middle")).toBe("bottom-right");
    expect(anchorFrom(null)).toBe("bottom-right");
  });

  it("places the dock, the panel and the tooltip inside the viewport for each anchor, and never over the dock", () => {
    for (const v of VIEWS) {
      for (const a of ANCHORS) {
        const dock = dockBox(a, v);
        expect(inside(dock, v), `${a} dock in ${v.w}x${v.h}`).toBe(true);
        for (const [want, gap] of [
          [PANEL_W, undefined],
          [TIP_W, TIP_GAP],
        ] as const) {
          // A tall panel: its height is capped by the room the anchor leaves.
          const box = besideRect(a, v, want, 5000, gap);
          expect(inside(box, v), `${a} box ${want} in ${v.w}x${v.h}`).toBe(true);
          expect(overlap(box, dock), `${a} box ${want} covers the dock`).toBe(0);
          expect(box.width).toBe(Math.min(want, v.w - 2 * EDGE));
        }
      }
    }
  });

  it("opens the panel downward from top anchors and upward from bottom anchors, aligned to the dock's side", () => {
    const v = { w: 1280, h: 800 };
    const panel = (a: DockAnchor) => besideRect(a, v, PANEL_W, 500);
    expect(panel("top-left")).toEqual({ left: EDGE, top: EDGE + DOCK + 12, width: PANEL_W, height: 500 });
    expect(panel("bottom-right").top + 500).toBe(v.h - EDGE - DOCK - 12);
    expect(panel("bottom-right").left + PANEL_W).toBe(v.w - EDGE);
    expect(panel("top-center").left).toBe((v.w - PANEL_W) / 2);
  });

  it("gives the panel one height, or the room the anchor leaves when that is less (T-035)", () => {
    for (const a of ANCHORS) {
      expect(panelHeight(a, { w: 1280, h: 860 }), a).toBe(PANEL_H);
      // A short window: the panel fills the room beside the dock and stays inside the viewport.
      const v = { w: 1280, h: 560 };
      const h = panelHeight(a, v);
      expect(h, a).toBe(v.h - EDGE - DOCK - 12 - EDGE);
      expect(inside(besideRect(a, v, PANEL_W, h), v), a).toBe(true);
    }
  });

  it("puts the menu over the open panel, under the ⋯ button and inside the panel (T-035)", () => {
    const panel = { left: 856, top: 216, width: 400, height: 560 };
    // The ⋯ button sits in the header, before the close button.
    const button = { left: 1174, top: 227, width: 32, height: 32 };
    const menu = overPanel(panel, button, 340);
    expect(menu).toEqual({ left: 1206 - 340, top: 263, width: 340, height: 216 + 560 - 4 - 263 });
    // A narrow panel: the menu takes the panel's width and its left edge.
    const narrow = { left: 24, top: 84, width: 272, height: 400 };
    expect(overPanel(narrow, { left: 222, top: 95, width: 32, height: 32 }, 340)).toMatchObject({
      left: 24,
      width: 272,
    });
  });
});

describe("the panel keeps off the person's targets", () => {
  const v = { w: 1280, h: 800 };
  const at = (a: DockAnchor) => [besideRect(a, v, PANEL_W, 560), dockBox(a, v)];

  it("cuts a target to the viewport, and drops one that is fully off-screen", () => {
    expect(clip({ left: -10, top: 790, width: 50, height: 50 }, v)).toEqual({
      left: 0,
      top: 790,
      width: 40,
      height: 10,
    });
    expect(clip({ left: 0, top: 900, width: 50, height: 50 }, v)).toBeNull();
  });

  it("stays when nothing is covered", () => {
    expect(chooseAnchor("bottom-right", at, [{ left: 100, top: 100, width: 200, height: 50 }])).toBe("bottom-right");
    expect(chooseAnchor("top-left", at, [])).toBe("top-left");
  });

  it("moves away from a covered target", () => {
    // A save button at the bottom right, under the dock.
    const save = { left: 1130, top: 745, width: 125, height: 40 };
    expect(chooseAnchor("bottom-right", at, [save])).toBe("bottom-center");
    // A target in the middle right, under the panel only.
    const card = { left: 900, top: 300, width: 200, height: 100 };
    expect(chooseAnchor("bottom-right", at, [card])).toBe("bottom-center");
  });

  it("breaks ties by the same edge, then the nearest anchor, then bottom-right", () => {
    // Covers only the right column: the same edge wins over the top-right.
    const right = { left: 1000, top: 0, width: 280, height: 800 };
    expect(chooseAnchor("bottom-right", at, [right])).toBe("bottom-center");
    expect(chooseAnchor("top-right", at, [right])).toBe("top-center");
    // Covers the centre and right columns at the bottom: the nearest free anchor on the same edge is bottom-left.
    const bottom = { left: 500, top: 600, width: 780, height: 200 };
    expect(chooseAnchor("bottom-right", at, [bottom])).toBe("bottom-left");
    // Covers the whole bottom edge: the top edge, nearest first.
    const all = { left: 0, top: 600, width: 1280, height: 200 };
    expect(chooseAnchor("bottom-right", at, [all])).toBe("top-right");
    expect(chooseAnchor("bottom-left", at, [all])).toBe("top-left");
    // From the bottom centre, left and right are equally near: bottom-right wins.
    const centre = { left: 540, top: 300, width: 200, height: 200 };
    expect(chooseAnchor("bottom-center", at, [centre])).toBe("bottom-right");
  });

  it("picks the least covering anchor when every anchor covers something", () => {
    // A big target over most of the page, and a small one that only the left column covers.
    const big = { left: 0, top: 0, width: 1280, height: 800 };
    const left = { left: 0, top: 0, width: 300, height: 800 };
    const choice = chooseAnchor("bottom-left", at, [big, left]);
    expect(choice).not.toMatch(/left/);
    const score = (a: DockAnchor) => at(a).reduce((n, b) => n + overlap(b, big) + overlap(b, left), 0);
    for (const a of ANCHORS) expect(score(choice)).toBeLessThanOrEqual(score(a));
  });
});
