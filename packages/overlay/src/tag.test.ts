import { describe, expect, it } from "vitest";
import { TAG_EDGE, tagSpot } from "./layer.ts";

describe("where a box's label sits (tagSpot)", () => {
  const v = { w: 1000, h: 800 };
  const tag = { w: 200, h: 24 };

  it("sits above the outline, lined up with its left edge, when there is room", () => {
    expect(tagSpot({ left: 100, top: 200, width: 300, height: 50 }, tag, v, 6)).toEqual({ left: 0, top: -6 - 24 });
  });

  it("goes below the outline when the top of the viewport would cut it off", () => {
    expect(tagSpot({ left: 100, top: 10, width: 300, height: 50 }, tag, v, 6)).toEqual({ left: 0, top: 50 + 6 });
  });

  it("goes just inside the top edge when neither above nor below fits", () => {
    expect(tagSpot({ left: 100, top: 10, width: 300, height: 780 }, tag, v, 6)).toEqual({ left: 0, top: 6 });
  });

  it("stays inside the viewport when the outline starts above it", () => {
    const s = tagSpot({ left: 100, top: -300, width: 300, height: 2000 }, tag, v, 6);
    expect(-300 + s.top).toBe(TAG_EDGE);
  });

  it("moves in from the right and left edges of the viewport", () => {
    const right = tagSpot({ left: 900, top: 200, width: 90, height: 40 }, tag, v, 6);
    expect(900 + right.left + tag.w).toBe(v.w - TAG_EDGE);
    const left = tagSpot({ left: -50, top: 200, width: 300, height: 40 }, tag, v, 6);
    expect(-50 + left.left).toBe(TAG_EDGE);
  });
});
