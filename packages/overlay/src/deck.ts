// The panel in the side-by-side page: docked in the studio's chat column
// (link.ts), full height, with no dock button and no drag. The overlay
// builds the same panel as on a normal page (views.ts), with the same take
// bar under the header (takebar.ts); this file holds what differs: the
// styles that dock it, and its header.

import type { AskView } from "@onsite/core";
import { altKey, h, svg } from "./dom.ts";
import { ICONS } from "./icons.ts";
import type { Overlay } from "./overlay.ts";
import { headTime } from "./takebar.ts";
import { hideAllButton, iconButton, renderMenuButton } from "./views.ts";

/** The tag of the panel's host element in the studio's chat column. */
export const DECK_TAG = "onsite-deck";

/** The icon of "Side by side": a window split in two. */
export const SPLIT_ICON =
  '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M14 4v16"/></svg>';

/**
 * The styles of the docked panel, after the overlay's own (styles.ts). The
 * panel fills the column: no float, no round corners, no shadow, no
 * entrance.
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
.dhead { cursor: default; touch-action: auto; gap: 4px; padding: 8px 6px 8px 8px; min-height: 52px; }
.dhead .dtitle { flex: 0 1 auto; min-width: 0; margin: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
  font-size: 14.5px; font-weight: 600; color: var(--os-ink); }
.dhead .dtitle.quiet { color: var(--os-muted); font-weight: 500; }
.dhead .dgrow { flex: 1 1 auto; }
`;

/**
 * The docked panel's header, one row. In an ask's chat: "‹ Asks" back to
 * the list, the ask's title, and the run's time while a run of the ask
 * works, or the queue's place and Cancel while one waits; then Hide Onsite,
 * Select and ⋯. On the list of asks: "Asks", Hide Onsite, Select and ⋯.
 * The header is no drag
 * handle. The take bar under it holds the take's controls, as on a normal
 * page.
 */
export function renderDeckHead(o: Overlay, ask: AskView | undefined): HTMLElement {
  const time = ask ? headTime(o.takeBar(ask.id), o.takeActs) : [];
  return h(
    "div",
    { class: "head dhead", "data-head": "", "data-deck-head": "" },
    ask
      ? h(
          "button",
          {
            class: "hback",
            type: "button",
            "aria-label": "Back to the list of asks",
            "data-key": "hback",
            "data-back-list": "",
            on: { click: () => o.showList() },
          },
          svg(ICONS.back),
          "Asks",
        )
      : null,
    h("h2", { class: `dtitle${ask ? "" : " quiet"}`, title: ask?.title ?? null }, ask ? ask.title : "Asks"),
    time.length ? h("div", { class: "hwhen", "data-key": "hwhen" }, time) : null,
    h("span", { class: "dgrow", "data-key": "dgrow" }),
    hideAllButton(o),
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
