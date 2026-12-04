// The panel in the side-by-side page: docked in the studio's chat column
// (link.ts), full height, with no dock button and no drag. The overlay
// builds the same panel as on a normal page (views.ts); this file holds what
// differs: the styles that dock it, and its header, which holds the take
// controls as icons.

import { altKey, h } from "./dom.ts";
import { ICONS } from "./icons.ts";
import type { Overlay } from "./overlay.ts";
import { iconButton, renderMenuButton, renderTakeBar } from "./views.ts";

/** The tag of the panel's host element in the studio's chat column. */
export const DECK_TAG = "onsite-deck";

/** The icon of "Side by side": a window split in two. */
export const SPLIT_ICON =
  '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M14 4v16"/></svg>';

/**
 * The styles of the docked panel, after the overlay's own (styles.ts). The
 * panel fills the column: no float, no round corners, no shadow, no
 * entrance. The take bar's controls sit in the header.
 */
export const deckCss = `
:host { display: block; position: relative; width: 100%; height: 100%; }
.ui.docked { position: absolute; inset: 0; }
.ui.docked .mover { position: absolute; inset: 0; pointer-events: auto; }
.ui.docked .panel { position: absolute; inset: 0; width: auto; height: auto; max-height: none; border: 0; border-radius: 0;
  box-shadow: none; }
.ui.docked .panel.opening { animation: none; }
.ui.docked [data-hiddenbar] { display: none; }
/* The toast shows in the column, over the composer, not over the app. */
.ui.docked [data-toast] > .toast { position: absolute; bottom: 76px; max-width: calc(100% - 24px); }
.dhead { cursor: default; touch-action: auto; gap: 4px; padding: 8px 6px 8px 12px; min-height: 52px; }
.dhead .dtitle { flex: 1 1 auto; min-width: 0; margin: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
  font-size: 13px; font-weight: 600; color: var(--os-ink); }
.dhead .dtitle.quiet { color: var(--os-muted); font-weight: 500; }
.dhead .takebar { flex: 0 1 auto; padding: 0; border: 0; background: none; gap: 6px; }
.dhead .takebar [data-frame-skip] { margin-left: 0; }
.dhead .takebar .ptag { width: 26px; height: 26px; }
/* The take tabs show only when the ask has two takes or more. */
.dhead .ptags:has(> :only-child) { display: none; }
.dhead .ptags:has(> :only-child) + .covered, .dhead .takebar .psep:has(+ .ptags > :only-child) { display: none; }
.dhead .dsep { flex: 0 0 auto; width: 1px; height: 18px; margin: 0 2px; background: var(--os-line); }
`;

/** The title of the ask that the header names: the one whose takes the take bar shows, else the newest ask. */
function titleOf(o: Overlay): string {
  const asks = o.thread.asks ?? [];
  const run = o.takeRun();
  const ask = (run ? asks.find((a) => a.id === run || a.runs.includes(run)) : undefined) ?? asks.at(-1);
  return ask?.title.trim() ?? "";
}

/**
 * The docked panel's header, one row: the ask's title, the take bar's
 * controls (Original, the take tabs with two takes or more, ✕ Skip and
 * ✓ Keep), then Select and ⋯. The header is no drag handle.
 */
export function renderDeckHead(o: Overlay): HTMLElement {
  const title = titleOf(o);
  const bar = renderTakeBar(o);
  return h(
    "div",
    { class: "head dhead", "data-head": "", "data-deck-head": "" },
    h("h2", { class: `dtitle${title ? "" : " quiet"}`, title: title || null }, title || "Onsite"),
    bar,
    bar ? h("span", { class: "dsep", "aria-hidden": "true" }) : null,
    iconButton({
      label: "Select",
      keys: [altKey()],
      icon: ICONS.select,
      pressed: o.mode === "select",
      hook: "data-select",
      key: "select",
      click: () => o.setMode(o.mode === "select" ? "idle" : "select"),
    }),
    renderMenuButton(o, "ib"),
  );
}
