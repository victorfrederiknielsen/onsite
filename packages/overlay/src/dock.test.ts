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
  PILL_GAP,
  type PillBox,
  panelHeight,
  pillBox,
  pillSide,
  pillSides,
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

describe("the toast's pill (T-037)", () => {
  const v = { w: 1280, h: 800 };
  /** The dock's end that the pill keeps: the right edge for a pill that grows left, the left edge otherwise. */
  const end = (b: PillBox) => (b.side === "left" ? b.left + b.width : b.left);

  it("grows away from the nearest screen edge, and keeps the dock's end in place", () => {
    const sides = Object.fromEntries(ANCHORS.map((a) => [a, pillSide(a)]));
    expect(sides).toEqual({
      "top-left": "right",
      "top-center": "right",
      "top-right": "left",
      "bottom-left": "right",
      "bottom-center": "right",
      "bottom-right": "left",
    });
    for (const a of ANCHORS) {
      const dock = dockBox(a, v);
      const b = pillBox(a, v, 300);
      expect(b.side, a).toBe(pillSide(a));
      expect(end(b), a).toBe(b.side === "left" ? dock.left + DOCK : dock.left);
      // One line: the dock's height, on the dock's row.
      expect(b, a).toMatchObject({ top: dock.top, height: DOCK, width: 300 });
    }
    expect(pillBox("bottom-right", v, 300)).toEqual({
      side: "left",
      left: 1256 - 300,
      top: 728,
      width: 300,
      height: 48,
    });
  });

  it("is never narrower than the dock, and never wider than the room to the viewport's edge gap", () => {
    for (const w of VIEWS) {
      for (const a of ANCHORS) {
        expect(pillBox(a, w, 10).width, a).toBe(DOCK);
        const b = pillBox(a, w, 5000);
        expect(inside(b, w), `${a} in ${w.w}x${w.h}`).toBe(true);
        expect(b.left, a).toBeGreaterThanOrEqual(EDGE);
        expect(b.left + b.width, a).toBeLessThanOrEqual(w.w - EDGE);
        expect(b.width, a).toBeLessThanOrEqual(w.w - 2 * EDGE);
      }
    }
    // At a right or left anchor the pill can take the viewport's width less the edge gaps.
    expect(pillBox("bottom-right", v, 5000).width).toBe(v.w - 2 * EDGE);
    expect(pillBox("top-left", v, 5000).width).toBe(v.w - 2 * EDGE);
    // At the centre it grows to the right, up to the right edge gap.
    expect(pillBox("bottom-center", v, 5000)).toMatchObject({ left: dockBox("bottom-center", v).left, width: 640 });
  });

  it("grows taller for two lines, centred on the dock, and stays inside the viewport", () => {
    const dock = dockBox("bottom-right", v);
    expect(pillBox("bottom-right", v, 800, 56)).toMatchObject({ top: dock.top - 4, height: 56 });
    // An odd height rounds up to an even one, so the pill's edges stay on whole pixels.
    expect(pillBox("bottom-right", v, 800, 55).height).toBe(56);
    for (const w of VIEWS) for (const a of ANCHORS) expect(inside(pillBox(a, w, 5000, 5000), w), a).toBe(true);
  });

  it("never covers the open panel: it stops at the panel's edge", () => {
    for (const w of VIEWS) {
      for (const a of ANCHORS) {
        // The panel above or below the dock: a tall pill grows no further than the gap to it.
        const panel = besideRect(a, w, PANEL_W, panelHeight(a, w));
        const b = pillBox(a, w, 5000, 200, panel);
        expect(overlap(b, panel), `${a} in ${w.w}x${w.h}`).toBe(0);
        expect(b.height, a).toBeGreaterThanOrEqual(DOCK);
        // One line still grows along the dock's row.
        expect(pillBox(a, w, 5000, DOCK, panel).width, a).toBe(pillBox(a, w, 5000).width);
      }
    }
    // A panel on the dock's row: the pill stops at its edge.
    const beside = { left: 600, top: 500, width: 400, height: 300 };
    const b = pillBox("bottom-right", v, 5000, DOCK, beside);
    expect(b.left).toBe(1000);
    expect(overlap(b, beside)).toBe(0);
    expect(pillBox("bottom-left", v, 5000, DOCK, beside)).toMatchObject({ left: EDGE, width: 600 - EDGE });
    // A panel that reaches the dock leaves the pill the dock's size.
    expect(pillBox("bottom-right", v, 5000, DOCK, { ...beside, width: 1240 - 600 }).width).toBe(DOCK);
  });
});

describe("the toast's pill keeps off other parts (T-045)", () => {
  const v = { w: 1280, h: 800 };

  it("can grow either way from a centre dock, and one way from a dock at the side", () => {
    const sides = Object.fromEntries(ANCHORS.map((a) => [a, pillSides(a)]));
    expect(sides).toEqual({
      "top-left": ["right"],
      "top-center": ["right", "left"],
      "top-right": ["left"],
      "bottom-left": ["right"],
      "bottom-center": ["right", "left"],
      "bottom-right": ["left"],
    });
    // Grown to the left, a centre pill keeps the dock's right edge.
    const dock = dockBox("bottom-center", v);
    expect(pillBox("bottom-center", v, 300, DOCK, null, "left")).toMatchObject({
      side: "left",
      left: dock.left + DOCK - 300,
      width: 300,
    });
    expect(pillBox("bottom-center", v, 5000, DOCK, null, "left").left).toBe(EDGE);
  });

  it("stops short of a part on its row and its side", () => {
    const dock = dockBox("bottom-right", v);
    // The card's lower part lies on the dock's row, to the left of the dock.
    const card = { left: 525, top: 238, width: 320, height: dock.top + 39 - 238 };
    const b = pillBox("bottom-right", v, 5000, DOCK, null, "left", [card]);
    expect(b.left).toBe(card.left + card.width + PILL_GAP);
    expect(b.left + b.width).toBe(dock.left + DOCK);
    expect(overlap(b, card)).toBe(0);
    // A part narrower than the gap away from the pill's row, or on the far side of the dock, does not stop it.
    const above = { ...card, height: dock.top - PILL_GAP - 238 };
    expect(pillBox("bottom-right", v, 5000, DOCK, null, "left", [above]).width).toBe(v.w - 2 * EDGE);
    const right = { left: 300, top: dock.top, width: 100, height: 40 };
    expect(pillBox("bottom-left", v, 5000, DOCK, null, "right", [{ ...right, left: 0, width: 20 }]).width).toBe(
      v.w - 2 * EDGE,
    );
    // The nearest part on the side stops it.
    const near = pillBox("bottom-left", v, 5000, DOCK, null, "right", [right, { ...right, left: 200 }]);
    expect(near).toMatchObject({ left: EDGE, width: 200 - PILL_GAP - EDGE });
  });

  it("stops a taller pill at a part that a one-line pill misses", () => {
    const dock = dockBox("top-left", v);
    // The quick chat starts 6 px under the one-line pill's row and the gap: a two-line pill meets it.
    const quick = { left: 298, top: dock.top + DOCK + PILL_GAP + 6, width: 360, height: 44 };
    expect(pillBox("top-left", v, 5000, DOCK, null, "right", [quick]).width).toBe(v.w - 2 * EDGE);
    expect(pillBox("top-left", v, 5000, 72, null, "right", [quick]).width).toBe(298 - PILL_GAP - EDGE);
  });

  it("is the dock's size when a part reaches the dock", () => {
    for (const a of ANCHORS) {
      const dock = dockBox(a, v);
      const under = { left: dock.left - 10, top: dock.top, width: DOCK + 20, height: DOCK };
      for (const side of pillSides(a)) expect(pillBox(a, v, 5000, DOCK, null, side, [under]).width, a).toBe(DOCK);
    }
  });
});
