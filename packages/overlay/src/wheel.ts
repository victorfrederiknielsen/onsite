// The wheel over the overlay's scroll areas (T-034, T-040). An area keeps
// the wheel at its end with `overscroll-behavior: contain` (styles.ts), so
// the page behind it does not scroll (B12). But Chrome then also stops the
// wheel at an area that has nothing to scroll, such as the quick chat's
// one-line field or a short thread (B2-7). So on each axis where an area
// cannot scroll, its own style sets `overscroll-behavior` back to `auto`,
// and the wheel goes on to the page. The check runs when the pointer comes
// over an area, before its first wheel tick, and again on each tick, for
// an area whose content changed under a pointer at rest.

/** The overlay's scroll areas that keep the wheel: the thread, the card's body, the Export prompt, the diffs, the settings and the composer's text. */
export const SCROLL_AREAS = ".body, .tcard .tcb, .prompt, .diff, .sbody, .pill textarea";

/** Lets the wheel through an area on each axis where it has nothing to scroll. */
export function fitWheel(el: HTMLElement) {
  const x = el.scrollWidth > el.clientWidth + 1 ? "" : "auto";
  const y = el.scrollHeight > el.clientHeight + 1 ? "" : "auto";
  if (el.style.overscrollBehaviorX !== x) el.style.overscrollBehaviorX = x;
  if (el.style.overscrollBehaviorY !== y) el.style.overscrollBehaviorY = y;
}

/** Checks the scroll areas under the pointer as it comes over them and on each wheel tick. Returns the cleanup. */
export function watchWheel(root: ShadowRoot): () => void {
  const check = (e: Event) => {
    for (const n of e.composedPath()) {
      if (n === root) break;
      if (n instanceof HTMLElement && n.matches(SCROLL_AREAS)) fitWheel(n);
    }
  };
  const opts = { capture: true, passive: true };
  root.addEventListener("pointerover", check, opts);
  root.addEventListener("wheel", check, opts);
  return () => {
    root.removeEventListener("pointerover", check, opts);
    root.removeEventListener("wheel", check, opts);
  };
}
