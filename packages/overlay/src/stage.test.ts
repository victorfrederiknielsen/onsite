import { VIEWPORT_MAX, VIEWPORT_MIN, VIEWPORT_PRESETS } from "@onsite/core";
import { describe, expect, it } from "vitest";
import {
  appPath,
  clampSide,
  dragSize,
  frameSize,
  PRESET_LABEL,
  PRESET_SIZE,
  presetOf,
  roomOf,
  SIZE_LINE,
  STAGE_PAD,
  sizeLine,
  viewportPref,
  zoomFor,
  zoomText,
} from "./stage.ts";

const stage = { w: 1000, h: 700 };

describe("the presets", () => {
  it("has Fit, 1440, Laptop, Tablet and Phone, in that order", () => {
    expect(VIEWPORT_PRESETS.map((p) => PRESET_LABEL[p])).toEqual(["Fit", "1440", "Laptop", "Tablet", "Phone"]);
    expect(PRESET_SIZE).toEqual({
      desktop: { w: 1440, h: 900 },
      laptop: { w: 1280, h: 800 },
      tablet: { w: 768, h: 1024 },
      phone: { w: 390, h: 844 },
    });
  });

  it("finds the preset of a size, and none for a custom size", () => {
    expect(presetOf({ w: 1280, h: 800 })).toBe("laptop");
    expect(presetOf({ w: 390, h: 844 })).toBe("phone");
    expect(presetOf({ w: 860, h: 780 })).toBeUndefined();
  });
});

describe("the frame's size", () => {
  it("fills the room with Fit: the stage less its padding and the size line", () => {
    const room = { w: stage.w - STAGE_PAD * 2, h: stage.h - STAGE_PAD * 2 - SIZE_LINE };
    expect(roomOf(stage)).toEqual(room);
    expect(frameSize({ preset: "fit" }, stage)).toEqual(room);
    expect(frameSize({}, stage)).toEqual(room);
    expect(roomOf({ w: 10, h: 10 })).toEqual({ w: 1, h: 1 });
  });

  it("takes a preset's size, or the custom size within the limits", () => {
    expect(frameSize({ preset: "tablet" }, stage)).toEqual({ w: 768, h: 1024 });
    expect(frameSize({ w: 860, h: 780 }, stage)).toEqual({ w: 860, h: 780 });
    expect(frameSize({ w: 10, h: 99_999 }, stage)).toEqual({ w: VIEWPORT_MIN, h: VIEWPORT_MAX });
  });

  it("keeps a custom side a whole number within the limits", () => {
    expect(clampSide(860.4)).toBe(860);
    expect(clampSide(-5)).toBe(VIEWPORT_MIN);
    expect(clampSide(1e9)).toBe(VIEWPORT_MAX);
    expect(clampSide(Number.NaN)).toBe(VIEWPORT_MIN);
  });
});

describe("the zoom", () => {
  it("is 1 when the frame fits, and scales a larger frame down to the room", () => {
    const room = roomOf(stage);
    expect(zoomFor({ w: 390, h: 500 }, room)).toBe(1);
    expect(zoomFor(room, room)).toBe(1);
    // Laptop on a 952 × 624 room: the width and the height both scale; the smaller scale wins.
    expect(zoomFor({ w: 1280, h: 800 }, room)).toBeCloseTo(Math.min(room.w / 1280, room.h / 800));
    expect(zoomFor({ w: 2000, h: 100 }, { w: 1000, h: 1000 })).toBe(0.5);
  });

  it("shows the zoom in percent", () => {
    expect(zoomText(0.7543)).toBe("75%");
    expect(zoomText(1)).toBe("100%");
  });
});

describe("a drag of the frame's edge", () => {
  const start = { w: 800, h: 600 };

  it("grows the frame on both sides, so the width changes by twice the move", () => {
    expect(dragSize(start, "right", 50, 999, 1)).toEqual({ w: 900, h: 600 });
    expect(dragSize(start, "bottom", 999, -50, 1)).toEqual({ w: 800, h: 500 });
    expect(dragSize(start, "corner", 10, 20, 1)).toEqual({ w: 820, h: 640 });
  });

  it("counts the move in the frame's own pixels when the frame is scaled down", () => {
    expect(dragSize(start, "right", 50, 0, 0.5)).toEqual({ w: 1000, h: 600 });
  });

  it("stays within the limits", () => {
    expect(dragSize(start, "right", -5000, 0, 1).w).toBe(VIEWPORT_MIN);
    expect(dragSize(start, "corner", 5000, 5000, 1)).toEqual({ w: VIEWPORT_MAX, h: VIEWPORT_MAX });
  });
});

describe("the size line", () => {
  it("names the size and the preset, or Custom", () => {
    expect(sizeLine({ w: 1280, h: 800 }, { preset: "laptop" })).toBe("1280 × 800 · Laptop");
    expect(sizeLine({ w: 1440, h: 900 }, { preset: "desktop" })).toBe("1440 × 900 · Desktop");
    expect(sizeLine({ w: 952.4, h: 624 }, { preset: "fit" })).toBe("952 × 624 · Fit");
    expect(sizeLine({ w: 860, h: 780 }, { w: 860, h: 780 })).toBe("860 × 780 · Custom");
  });
});

describe("the size in the prefs", () => {
  it("reads a preset or a custom size, and Fit for anything else", () => {
    expect(viewportPref({ preset: "phone" })).toEqual({ preset: "phone" });
    expect(viewportPref({ w: 860, h: 780 })).toEqual({ w: 860, h: 780 });
    for (const bad of [undefined, null, "laptop", { preset: "watch" }, { w: 860 }, { w: 1, h: 780 }]) {
      expect(viewportPref(bad)).toEqual({ preset: "fit" });
    }
  });
});

describe("the app's path", () => {
  const origin = "http://127.0.0.1:5173";

  it("keeps a path on this origin, with its query and hash", () => {
    expect(appPath("/projects", origin)).toBe("/projects");
    expect(appPath("/#/invoices?x=1", origin)).toBe("/#/invoices?x=1");
    expect(appPath("/a/b?c=d#e", origin)).toBe("/a/b?c=d#e");
  });

  it("refuses another origin, a path that is not absolute, and Onsite's own routes", () => {
    for (const bad of [
      null,
      "",
      "//evil.example/x",
      "/\\evil.example",
      "https://evil.example/",
      "javascript:alert(1)",
      "projects",
      "/__onsite/studio?path=/",
      "/app/__onsite/state",
    ]) {
      expect(appPath(bad, origin), String(bad)).toBe("/");
    }
    expect(appPath(null, origin, "/app/")).toBe("/app/");
  });
});
