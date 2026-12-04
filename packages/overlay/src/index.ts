// The overlay's entry: the plugin serves this file at /__onsite/overlay.js
// and adds it to the page. Importing it boots the overlay once. On the
// side-by-side page (STUDIO_PATH), it draws the studio instead: the app's
// frame and the chat column. The overlay in that frame docks its panel in
// the column (link.ts).

import { HOST_TAG, type MountOptions, Overlay } from "./overlay.ts";
import { isStudioPage, mountStudio } from "./studio.ts";

export { pageContext, propsOf, snapshot } from "./context/index.ts";
export { HOST_TAG, type MountOptions, Overlay } from "./overlay.ts";
export { isStudioPage, mountStudio, Studio } from "./studio.ts";

/** Boots the overlay in the page, unless it is there already. */
export function mount(opts: MountOptions = {}): Overlay | null {
  if (typeof document === "undefined" || document.querySelector(HOST_TAG)) return null;
  return new Overlay(opts);
}

// In a test, the importer mounts the overlay itself with fakes.
if (typeof document !== "undefined" && !(globalThis as { __ONSITE_NO_BOOT__?: boolean }).__ONSITE_NO_BOOT__) {
  if (isStudioPage()) mountStudio();
  else mount();
}
