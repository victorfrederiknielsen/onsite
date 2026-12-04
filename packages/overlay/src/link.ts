// The link between the side-by-side page (studio.ts) and the app in its
// frame. Both documents have the dev server's origin, so the frame's
// overlay reaches the studio's window directly: the studio puts a
// StudioLink on its window under STUDIO_KEY, and the overlay in the
// studio's own frame finds it there. That overlay draws the page layer in
// the frame, mounts its panel into the link's chat column, and listens to
// the keys of both documents. An overlay in any other frame, or in a frame
// of another origin, finds no link and works as it does on a normal page.

import { STUDIO_PATH } from "@onsite/core";

/** The key of the StudioLink on the studio's window. Symbol.for gives one symbol in every document. */
export const STUDIO_KEY = Symbol.for("onsite.studio");

/** What the studio gives the overlay in its frame. */
export interface StudioLink {
  /** The studio's window: the overlay listens to its keys too. */
  readonly win: Window;
  /** The chat column. The overlay mounts its panel's host element here. */
  readonly column: HTMLElement;
  /** True for the studio's own frame: only the overlay in that frame mounts its panel. */
  owns(frame: Element): boolean;
  /** The overlay mounted its panel's host element, or took it away (null), such as when its page unloads. */
  docked(host: HTMLElement | null): void;
  /** Opens the frame's page as the normal page, with the overlay over it. */
  leave(): void;
}

/** The studio around this window's frame, or null when this window is not the studio's frame. */
export function findStudio(win: Window = window): StudioLink | null {
  try {
    if (win.parent === win) return null;
    const frame = win.frameElement;
    const link = (win.parent as unknown as Record<symbol, StudioLink | undefined>)[STUDIO_KEY];
    return frame && link?.owns(frame) ? link : null;
  } catch {
    // The parent has another origin.
    return null;
  }
}

/** The URL of the side-by-side page for a page of the app, such as "/__onsite/studio?path=%2Fprojects". */
export function studioUrl(loc: { pathname: string; search: string; hash: string }): string {
  return `${STUDIO_PATH}?path=${encodeURIComponent(loc.pathname + loc.search + loc.hash)}`;
}
