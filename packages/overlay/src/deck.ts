// The panel in the side-by-side page: docked in the studio's chat column
// (link.ts), full height, with no dock button and no drag. The overlay
// builds the same panel as on a normal page (views.ts); this file holds what
// differs: the styles that dock it, and its header, which holds the take's
// controls as icons. The card on the page then holds only the take's note.

import type { AskView } from "@onsite/core";
import { type CardView, cardControls, versionItems, workControls } from "./card.ts";
import { altKey, h, svg } from "./dom.ts";
import { ICONS } from "./icons.ts";
import type { Overlay } from "./overlay.ts";
import { iconButton, renderMenuButton } from "./views.ts";

/** The tag of the panel's host element in the studio's chat column. */
export const DECK_TAG = "onsite-deck";

/** The icon of "Side by side": a window split in two. */
export const SPLIT_ICON =
  '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M14 4v16"/></svg>';

/**
 * The styles of the docked panel, after the overlay's own (styles.ts). The
 * panel fills the column: no float, no round corners, no shadow, no
 * entrance. The take's controls sit in the header.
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
.dhead .dtitle { flex: 1 1 auto; min-width: 0; margin: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
  font-size: 13px; font-weight: 600; color: var(--os-ink); }
.dhead .dtitle.quiet { color: var(--os-muted); font-weight: 500; }
/* The take's controls, as in a take's card (card.ts): Original, the tabs, the version, Skip and Keep. */
.dhead .dctl { display: flex; align-items: center; gap: 4px; flex: 0 0 auto; }
.dhead .dctl .tgrow { display: none; }
.dhead .dctl .tsep { flex: 0 0 auto; width: 1px; height: 18px; margin: 0 2px; background: var(--os-line); }
.dhead .dsep { flex: 0 0 auto; width: 1px; height: 18px; margin: 0 2px; background: var(--os-line); }
/* The list of the take's versions, under the header. */
.panel > .tvlist { border-bottom: 1px solid var(--os-line); }
`;

/** The frame of an ask, and what its card would show, while the ask has a take, or a run that works or waits. */
function takeOf(o: Overlay, ask: AskView | undefined): CardView | undefined {
  const f = ask ? o.frames().find((x) => x.ask === ask.id) : undefined;
  return f && (f.tabs.length > 0 || f.running || f.queued) ? o.cardView(f) : undefined;
}

/**
 * The docked panel's header, one row. In an ask's chat: "‹ Asks" back to
 * the list, the ask's title, then the take's controls as in its card
 * (Original, the take tabs with two takes or more, the version with two
 * versions or more, a divider, ✕ Skip and ✓ Keep), then Select and ⋯.
 * Until the ask has a take, the run's time and Stop take the place of the
 * take's controls, or the queue's place and Cancel while the ask waits. On
 * the list of asks: "Asks", Select and ⋯. The header is no drag handle.
 */
export function renderDeckHead(o: Overlay, ask: AskView | undefined): HTMLElement {
  const v = takeOf(o, ask);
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
    // Until the ask has a take, the header holds the run's time and Stop, as the card does then.
    v
      ? h(
          "div",
          {
            class: "dctl",
            role: "toolbar",
            "aria-label": `${v.working ? "The run" : "The take"} of ${v.f.title}`,
            "data-key": `dctl-${v.f.ask}`,
          },
          v.working ? workControls(v, o.layer.act) : cardControls(v, o.layer.act),
        )
      : null,
    v ? h("span", { class: "dsep", "aria-hidden": "true" }) : null,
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

/** The list of the take's versions under the docked header, while it is open; else null. */
export function renderDeckVersions(o: Overlay, ask: AskView | undefined): HTMLElement | null {
  const v = takeOf(o, ask);
  if (!v || !v.list || v.versions.length < 2) return null;
  return h(
    "div",
    { class: "tvlist", role: "listbox", "aria-label": "Versions", "data-key": "versions" },
    versionItems(v, o.layer.act),
  );
}
