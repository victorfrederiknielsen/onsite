import { describe, expect, it } from "vitest";
import { BAR_GAP } from "./frames.ts";
import { questionSpot } from "./question.ts";
import { css } from "./styles.ts";

describe("where the question card sits", () => {
  const v = { w: 1000, h: 800 };
  const size = { w: 300, h: 110 };

  it("sits below the control that asked, lined up with its left edge", () => {
    expect(questionSpot({ left: 100, top: 100, width: 40, height: 30 }, null, size, v)).toEqual({
      left: 100,
      top: 100 + 30 + BAR_GAP,
      side: "below",
    });
  });

  it("sits above a control near the bottom, and stays inside the viewport", () => {
    expect(questionSpot({ left: 900, top: 740, width: 40, height: 30 }, null, size, v)).toEqual({
      left: v.w - size.w - BAR_GAP,
      top: 740 - BAR_GAP - size.h,
      side: "above",
    });
  });

  it("sits in the middle of the panel when the control is in the panel", () => {
    const panel = { left: 600, top: 100, width: 380, height: 600 };
    expect(questionSpot({ left: 620, top: 650, width: 40, height: 30 }, panel, size, v)).toEqual({
      left: 600 + (380 - 300) / 2,
      top: 100 + (600 - 110) / 2,
      side: "center",
    });
  });

  it("sits in the middle of the viewport when no control asked", () => {
    expect(questionSpot(null, null, size, v)).toEqual({ left: 350, top: 345, side: "center" });
  });

  it("is a fixed card that rises in, with a still fallback", () => {
    expect(css).toMatch(/\.question \{[^}]*position: fixed[^}]*animation: os-pop/);
    expect(css.slice(css.indexOf("@media (prefers-reduced-motion"))).toContain(".question");
  });
});
