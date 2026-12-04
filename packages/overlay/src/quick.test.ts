import { describe, expect, it } from "vitest";
import { BAR_GAP } from "./frames.ts";
import { QUICK_EDGE, QUICK_GAP, QUICK_W, quickSpot, quickWidth, spotNear, TAB_INSET } from "./quick.ts";

describe("where the quick chat sits", () => {
  const v = { w: 1000, h: 800 };
  const size = { w: 360, h: 80 };
  const tabbed = { ...size, h: 110, tab: { w: 180, h: 30 } };

  describe("with one element and no tab", () => {
    it("sits a small gap below the frame, lined up with its left edge", () => {
      expect(quickSpot({ left: 100, top: 100, width: 200, height: 60 }, size, v)).toEqual({
        left: 100,
        top: 100 + 60 + QUICK_GAP,
        side: "below",
        tabX: 0,
      });
    });

    it("sits a small gap above when there is no room below", () => {
      expect(quickSpot({ left: 100, top: 600, width: 200, height: 160 }, size, v)).toEqual({
        left: 100,
        top: 600 - QUICK_GAP - 80,
        side: "above",
        tabX: 0,
      });
    });
  });

  describe("with a tab (two elements, or a chosen comment)", () => {
    it("docks below: the tab's top touches the frame's bottom edge, lined up with the frame's left edge", () => {
      const s = quickSpot({ left: 100, top: 100, width: 200, height: 60 }, tabbed, v);
      expect(s).toEqual({ left: 100 - TAB_INSET, top: 160, side: "below", tabX: TAB_INSET });
      expect(s.left + s.tabX).toBe(100);
    });

    it("docks above: the card's bottom, where the tab sits, touches the frame's top edge", () => {
      const s = quickSpot({ left: 300, top: 600, width: 200, height: 160 }, tabbed, v);
      expect(s.side).toBe("above");
      expect(s.top + tabbed.h).toBe(600);
      expect(s.left + s.tabX).toBe(300);
    });

    it("keeps the tab over the frame when the card meets the viewport's edge", () => {
      // Near the right edge, the card stops at the edge and the tab moves right, as far as the card's round corner lets it.
      const s = quickSpot({ left: 800, top: 100, width: 150, height: 40 }, tabbed, v);
      expect(s.left).toBe(v.w - 360 - QUICK_EDGE);
      expect(s.tabX).toBe(360 - 180 - TAB_INSET);
      expect(s.left + s.tabX).toBeLessThan(800 + 150);
      // Near the left edge, the tab keeps its inset from the card's round corner.
      const t = quickSpot({ left: 10, top: 100, width: 150, height: 40 }, tabbed, v);
      expect(t.left).toBe(QUICK_EDGE);
      expect(t.tabX).toBe(TAB_INSET);
    });

    it("sits beside a tall element with a small gap, the tab on top", () => {
      expect(quickSpot({ left: 0, top: 20, width: 300, height: 760 }, tabbed, v)).toEqual({
        left: 300 + QUICK_GAP,
        top: 20,
        side: "right",
        tabX: TAB_INSET,
      });
    });
  });

  it("sits outside a tall element's right or left side, lined up with its top", () => {
    expect(quickSpot({ left: 0, top: 20, width: 300, height: 760 }, size, v)).toMatchObject({
      left: 300 + QUICK_GAP,
      top: 20,
      side: "right",
    });
    expect(quickSpot({ left: 600, top: 20, width: 400, height: 760 }, size, v)).toMatchObject({
      left: 600 - QUICK_GAP - 360,
      top: 20,
      side: "left",
    });
  });

  it("goes inside the bottom edge only when nothing else fits", () => {
    expect(quickSpot({ left: 0, top: 0, width: 1000, height: 800 }, size, v)).toMatchObject({
      left: QUICK_EDGE,
      top: 800 - QUICK_EDGE - 80,
      side: "inside",
    });
  });

  it("keeps breathing space from the viewport's edges", () => {
    const s = quickSpot({ left: 900, top: 100, width: 80, height: 40 }, size, v);
    expect(s.left + size.w).toBe(v.w - QUICK_EDGE);
    expect(quickSpot({ left: -40, top: 100, width: 80, height: 40 }, size, v).left).toBe(QUICK_EDGE);
  });

  it("keeps off the card of a take's note when a side has room for that (T-042, B2-6)", () => {
    const wide = { w: 1280, h: 860 };
    const frame = { left: 516, top: 396, width: 168, height: 98 };
    const quick = { w: 360, h: 44 };
    // The card sits right of the element's bar and reaches down past the element.
    const card = { left: 756, top: 348, width: 320, height: 184 };
    expect(quickSpot(frame, quick, wide).side).toBe("below");
    // Below and above both cover the card's refine line; right too. Left is clear.
    expect(quickSpot(frame, quick, wide, { card })).toEqual({
      left: 516 - QUICK_GAP - 360,
      top: 396,
      side: "left",
      tabX: 0,
    });
    // With no clear side, the side it would take anyway: each covers as much.
    const all = { left: 0, top: 0, width: 1280, height: 860 };
    expect(quickSpot(frame, quick, wide, { card: all }).side).toBe("below");
  });

  describe("with the bars and the card placed first (T-044)", () => {
    const wide = { w: 1280, h: 860 };
    const quick = { w: 360, h: 44 };
    // A block near the viewport's bottom, its bar above it, lined up with its left edge.
    const frame = { left: 516, top: 736, width: 168, height: 98 };
    const bar = { left: 516, top: 688, width: 228, height: 40 };

    it("never covers a bar when another spot is clear (B3-2)", () => {
      // No room below; above covers the bar. Right of the element is clear.
      expect(quickSpot(frame, quick, wide).side).toBe("above");
      const s = quickSpot(frame, quick, wide, { bars: [bar] });
      expect(s).toMatchObject({ side: "right", left: 516 + 168 + QUICK_GAP });
    });

    // The same block near the left edge: no room left of it.
    const near = { ...frame, left: 200 };
    const nearBar = { ...bar, left: 200 };

    it("sits above the bar above its element when no side's own spot is clear", () => {
      // The card of a take's note covers the right side and the spot just above the element.
      const card = { left: 440, top: 700, width: 320, height: 184 };
      const s = quickSpot(near, quick, wide, { bars: [nearBar], card });
      expect(s).toEqual({ left: 200, top: 688 - QUICK_GAP - 44, side: "above", tabX: 0 });
    });

    it("covers the card rather than a bar when no spot is clear", () => {
      // The card fills the room above the bar and the right side.
      const card = { left: 150, top: 300, width: 1100, height: 540 };
      const s = quickSpot(near, quick, wide, { bars: [nearBar], card });
      const box = { left: s.left, top: s.top, width: 360, height: 44 };
      const hit = (a: typeof box, b: typeof box) =>
        a.left < b.left + b.width && a.left + a.width > b.left && a.top < b.top + b.height && a.top + a.height > b.top;
      expect(hit(box, nearBar)).toBe(false);
      expect(hit(box, card)).toBe(true);
    });

    it("keeps its side at the viewport's edge while a tall element's top is off screen (B3-3)", () => {
      // A tall element whose top scrolls off; the quick chat opened above it, past its bar.
      const tall = { left: 296, top: -40, width: 308, height: 2608 };
      // The bar stops at the top edge, over the element (frames.ts, barSpot).
      const edgeBar = { left: 298, top: 8, width: 228, height: 40 };
      const card = { left: 660, top: 8, width: 320, height: 184 };
      // With no side kept, it goes beside the element.
      expect(quickSpot(tall, quick, wide, { bars: [edgeBar], card }).side).not.toBe("above");
      // With above kept, it stays above, at the edge, past the bar: no jump sideways.
      const s = quickSpot(tall, quick, wide, { bars: [edgeBar], card }, "above");
      expect(s).toMatchObject({ side: "above", left: 296, top: 8 + 40 + QUICK_GAP });
      // A scroll of 100 px more: the same place.
      expect(quickSpot({ ...tall, top: -140 }, quick, wide, { bars: [edgeBar], card }, "above")).toEqual(s);
      // Just before: the element's top is on screen, but too near the edge for the quick chat above its bar.
      const bar = { left: 298, top: 48, width: 228, height: 40 };
      expect(quickSpot({ ...tall, top: 96 }, quick, wide, { bars: [bar], card }, "above")).toMatchObject({
        side: "above",
        top: 48 + 40 + QUICK_GAP,
      });
      // Further down the page, above the bar.
      expect(quickSpot({ ...tall, top: 256 }, quick, wide, { bars: [{ ...bar, top: 208 }], card }, "above")).toEqual({
        left: 296,
        top: 208 - QUICK_GAP - 44,
        side: "above",
        tabX: 0,
      });
      // A short element still changes sides when the side it keeps has no room.
      const short = { left: 296, top: 20, width: 308, height: 200 };
      expect(quickSpot(short, quick, wide, {}, "above").side).toBe("below");
    });
  });

  it("is wide enough for a row of chips, and narrower only on a narrow viewport", () => {
    expect(quickWidth(v)).toBe(QUICK_W);
    expect(QUICK_W).toBe(360);
    // Too narrow for the breathing space: the edge falls back to BAR_GAP.
    expect(quickWidth({ w: 320, h: 600 })).toBe(320 - BAR_GAP * 2);
  });
});

describe("where a card sits near a control (spotNear)", () => {
  it("keeps BAR_GAP from the control and the viewport by default", () => {
    expect(spotNear({ left: 100, top: 100, width: 40, height: 30 }, { w: 300, h: 110 }, { w: 1000, h: 800 })).toEqual({
      left: 100,
      top: 100 + 30 + BAR_GAP,
      side: "below",
    });
  });
});
