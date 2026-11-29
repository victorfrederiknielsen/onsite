import { describe, expect, it } from "vitest";
import { BAR_GAP } from "./frames.ts";
import { QUICK_W, quickSpot, quickWidth } from "./quick.ts";

describe("where the quick chat sits", () => {
  const v = { w: 1000, h: 800 };
  const size = { w: 340, h: 150 };

  it("sits below the element, lined up with its left edge", () => {
    expect(quickSpot({ left: 100, top: 100, width: 200, height: 60 }, size, v)).toEqual({
      left: 100,
      top: 100 + 60 + BAR_GAP,
      side: "below",
    });
  });

  it("sits above when there is no room below", () => {
    expect(quickSpot({ left: 100, top: 600, width: 200, height: 100 }, size, v)).toEqual({
      left: 100,
      top: 600 - BAR_GAP - 150,
      side: "above",
    });
  });

  it("sits outside a tall element's right or left side, lined up with its top", () => {
    // A tall list on the left: the card goes to its right.
    expect(quickSpot({ left: 0, top: 20, width: 300, height: 760 }, size, v)).toEqual({
      left: 300 + BAR_GAP,
      top: 20,
      side: "right",
    });
    // A drawer on the right: the card goes to its left.
    expect(quickSpot({ left: 600, top: 20, width: 400, height: 760 }, size, v)).toEqual({
      left: 600 - BAR_GAP - 340,
      top: 20,
      side: "left",
    });
  });

  it("goes inside the bottom edge only when nothing else fits", () => {
    expect(quickSpot({ left: 0, top: 0, width: 1000, height: 800 }, size, v)).toEqual({
      left: BAR_GAP,
      top: 800 - BAR_GAP - 150,
      side: "inside",
    });
  });

  it("stays inside the viewport", () => {
    const s = quickSpot({ left: 900, top: 100, width: 80, height: 40 }, size, v);
    expect(s.left + size.w).toBeLessThanOrEqual(v.w - BAR_GAP);
    expect(quickSpot({ left: -40, top: 100, width: 80, height: 40 }, size, v).left).toBe(BAR_GAP);
  });

  it("is narrower than QUICK_W only on a narrow viewport", () => {
    expect(quickWidth(v)).toBe(QUICK_W);
    expect(quickWidth({ w: 320, h: 600 })).toBe(320 - BAR_GAP * 2);
  });
});
