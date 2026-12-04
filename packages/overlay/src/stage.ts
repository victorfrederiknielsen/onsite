// The math of the side-by-side page (studio.ts): the app's frame size for a
// preset or a custom size, the zoom that fits a large frame on the stage,
// a drag of the frame's edge, and the words of the size line. Pure
// functions, so the tests need no DOM.

import {
  ROUTE_PREFIX,
  VIEWPORT_MAX,
  VIEWPORT_MIN,
  VIEWPORT_PRESETS,
  type ViewportPref,
  type ViewportPreset,
} from "@onsite/core";

/** A width and a height in CSS pixels. */
export interface Size {
  w: number;
  h: number;
}

/** The size of each fixed preset. Fit has none: it fills the stage. */
export const PRESET_SIZE: Readonly<Record<Exclude<ViewportPreset, "fit">, Size>> = {
  desktop: { w: 1440, h: 900 },
  laptop: { w: 1280, h: 800 },
  tablet: { w: 768, h: 1024 },
  phone: { w: 390, h: 844 },
};

/** The name of each preset in the segmented control and the size line. */
export const PRESET_LABEL: Readonly<Record<ViewportPreset, string>> = {
  fit: "Fit",
  desktop: "1440",
  laptop: "Laptop",
  tablet: "Tablet",
  phone: "Phone",
};

/** The name of each preset in the size line, where "1440" alone would repeat the width. */
export const PRESET_NAME: Readonly<Record<ViewportPreset, string>> = { ...PRESET_LABEL, desktop: "Desktop" };

/** The space between the stage's edge and the frame, in pixels. */
export const STAGE_PAD = 24;
/** The height of the size line above the frame, with its gap, in pixels. */
export const SIZE_LINE = 28;

/** A width or a height for a custom size: a whole number from VIEWPORT_MIN to VIEWPORT_MAX. */
export function clampSide(n: number): number {
  if (!Number.isFinite(n)) return VIEWPORT_MIN;
  return Math.max(VIEWPORT_MIN, Math.min(VIEWPORT_MAX, Math.round(n)));
}

/**
 * The side-by-side size from the prefs. A value that is not a known preset
 * or a good custom size gives Fit.
 */
export function viewportPref(v: unknown): ViewportPref {
  if (typeof v !== "object" || v === null) return { preset: "fit" };
  const o = v as Record<string, unknown>;
  if (typeof o.preset === "string" && (VIEWPORT_PRESETS as readonly string[]).includes(o.preset))
    return { preset: o.preset as ViewportPreset };
  const ok = (x: unknown): x is number =>
    typeof x === "number" && Number.isInteger(x) && x >= VIEWPORT_MIN && x <= VIEWPORT_MAX;
  return ok(o.w) && ok(o.h) ? { w: o.w, h: o.h } : { preset: "fit" };
}

/** The room for the frame on a stage: the stage less its padding and the size line. Never less than 1 × 1. */
export function roomOf(stage: Size): Size {
  return {
    w: Math.max(1, Math.floor(stage.w - STAGE_PAD * 2)),
    h: Math.max(1, Math.floor(stage.h - STAGE_PAD * 2 - SIZE_LINE)),
  };
}

/** The frame's size in CSS pixels: the room for Fit, else the preset's or the custom size. */
export function frameSize(pref: ViewportPref, stage: Size): Size {
  if (pref.preset === "fit" || (pref.preset === undefined && (pref.w === undefined || pref.h === undefined)))
    return roomOf(stage);
  if (pref.preset) return { ...PRESET_SIZE[pref.preset] };
  return { w: clampSide(pref.w ?? VIEWPORT_MIN), h: clampSide(pref.h ?? VIEWPORT_MIN) };
}

/** The scale that fits a frame into the room: 1 when it fits, less when it is larger. */
export function zoomFor(size: Size, room: Size): number {
  return Math.min(1, room.w / size.w, room.h / size.h);
}

/** The zoom in percent, such as "75%". */
export function zoomText(zoom: number): string {
  return `${Math.round(zoom * 100)}%`;
}

/** The preset whose size this is, or undefined for a custom size. Fit is never found by size. */
export function presetOf(size: Size): Exclude<ViewportPreset, "fit"> | undefined {
  for (const [id, s] of Object.entries(PRESET_SIZE)) {
    if (s.w === size.w && s.h === size.h) return id as Exclude<ViewportPreset, "fit">;
  }
  return undefined;
}

/** The size line above the frame, such as "1280 × 800 · Laptop" or "860 × 780 · Custom". */
export function sizeLine(size: Size, pref: ViewportPref): string {
  const name = pref.preset ? PRESET_NAME[pref.preset] : "Custom";
  return `${Math.round(size.w)} × ${Math.round(size.h)} · ${name}`;
}

/** Which edge of the frame a drag handle moves. */
export type Edge = "right" | "bottom" | "corner";

/**
 * The frame's size during a drag of a handle. The frame sits in the middle
 * of the stage, so it grows on both sides: a move of dx pixels on the
 * screen adds 2 × dx to the width, divided by the zoom that the frame had
 * when the drag started. The size stays a custom size within the limits.
 */
export function dragSize(start: Size, edge: Edge, dx: number, dy: number, zoom: number): Size {
  const z = zoom > 0 ? zoom : 1;
  return {
    w: edge === "bottom" ? start.w : clampSide(start.w + (2 * dx) / z),
    h: edge === "right" ? start.h : clampSide(start.h + (2 * dy) / z),
  };
}

/**
 * The app's page that the frame opens, from the studio's `path` query: a
 * path on this origin, never another origin and never one of Onsite's own
 * routes, such as the studio itself. Anything else gives `fallback`.
 */
export function appPath(raw: string | null, origin: string, fallback = "/"): string {
  if (!raw) return fallback;
  let url: URL;
  try {
    url = new URL(raw, origin);
  } catch {
    return fallback;
  }
  if (url.origin !== origin || !raw.startsWith("/") || raw.startsWith("//") || raw.startsWith("/\\")) return fallback;
  if (url.pathname.includes(ROUTE_PREFIX)) return fallback;
  return `${url.pathname}${url.search}${url.hash}`;
}
