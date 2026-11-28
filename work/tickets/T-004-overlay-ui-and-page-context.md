---

id: T-004
title: The overlay is built from the design canvas with Graphite tokens, and reads the page snapshot and the props it sends
status: next
owner: agent "overlay" (streams D and E-context of the bootstrap prompt)
adr: 0001
---

## Why

The bootstrap prompt, streams D and E: the overlay is all the person sees of Onsite. The design canvas is the spec for its layout, copy and motion. With each ask and comment it sends what the person sees: a page snapshot and the props of the selected components (Loupe T-198).

## Owns

`packages/overlay/` (the fake server in `dev/` is yours to extend; keep it answering the contract). `src/context/` holds the page snapshot and the props reader.

## Read first

Loupe is at `LOUPE=/Users/victornielsen/Documents/designthingy`.

- The design canvas in `design/canvas/`: "Prototype" (`Main.dc.html`, the spec for layout, copy and motion), "Overlay parts" (`States.dc.html`), "Motion spec" (`Motion.dc.html`), "Graphite" (`Graphite.dc.html`: tokens, the scheme rule, contrast), "Onsite logo" (`Logo.dc.html`). Ignore the mock Instruqt page and the scripted fake runs. The canvas uses `--lp-*` names: use `--os-*`.
- `design/brand/` (the mark SVGs and rules).
- `$LOUPE/docs/adr/0062-*.md`, `$LOUPE/work/tickets/T-196-*.md` and `T-198-*.md`.
- `$LOUPE/integrations/vite/src/overlay.ts`: keep the shadow root, the separate drawing layer, the hold-Alt logic and how it waits for `vite:afterUpdate`; rebuild the rest.
- `packages/core/src/contracts.ts`: `Routes`, `WsEvents`, `ThreadState`, `PageContext`, `PageSnapshot`, `ComponentProps`, `Selection`, `AltMarks`, `ChangesView`, `SRC_ATTR`, `COMP_ATTR`, the caps.

## Done when

- [ ] `src/index.ts` boots the overlay in the page: one host element with a shadow root, appended to `document.documentElement` or `body`, `position: fixed`, so it never changes the app's layout. Nothing is set on the app's elements.
- [ ] **Client.** A typed client for `Routes` (fetch, same-origin, `ErrorBody` errors) and for `WsEvents` through a hot context from `/@vite/client` (`createHotContext`). On connect and reconnect it reads `GET state`; `ThreadState.live` restores the reply so far after a reload.
- [ ] **Graphite tokens**, dark and light, as `--os-*` on the shadow host. Amber `#F2A65E` is the action, with `#2A1403` on it. The page mark is `#F2A65E` on dark pages and `#C96A10` on light ones.
- [ ] **Scheme.** Auto by default: read the solid background the page paints under the dock, walking up to the first opaque one; luminance under 0.4 is dark. Read again on `class`, `data-theme` or `style` changes on `html` or `body`, on route changes (history `pushState`/`replaceState`/`popstate`) and on `prefers-color-scheme` changes. No solid background: follow `prefers-color-scheme`. The panel header lets the person pin Light or Dark (`GET`/`POST prefs`). Page marks always follow the page.
- [ ] **Dock:** only the logo mark in a 48 px round button. While a run works, the dot pulses. When takes wait, a small count badge. "Onsite" and "⌥ click" go in the accessible name and tooltip only.
- [ ] **Panel** with Thread, Changes and Export views, the take bar, the composer, comment mode, the hold-Alt view and the flash, as on the canvas:
  - **Thread:** entries, the streaming reply with steps (one line per step while it works; after it, "N steps" folded under the reply), Stop, costs. Show replies as plain text with code spans rendered safely (no HTML from the reply; fixes "the reply shows its backticks").
  - **Take bar:** Original and each open take, switch (`POST show`), Keep and Skip only when a take shows. It never wraps: past three takes it scrolls or folds into a menu (fixes "the takes bar wraps at four takes").
  - **Composer:** the message, Takes (2 or 3), the selected elements as chips, the comments to send, "on take N" when it will build on a take.
  - **Comment mode:** a toggle and a key; a click pins a comment on an element (stamp, component, the shown take). Pins draw in the overlay's layer, follow their element on scroll and resize, can be resolved, and survive a reload. Selected comments can go to the agent as one ask.
  - **Changes:** `GET changes` grouped by kind; each row shows its takes with +/−, its components and comments; a row opens `GET diff` for a take and can show that take.
  - **Export:** choose takes and comments, `POST export`, copy to the clipboard, or download the Markdown; `save` writes it under `.onsite/`.
  - **Select:** Alt-click (and a Select button) pins an element by its stamp.
  - **Flash:** on `onsite:flash`, after `vite:afterUpdate`, outline and tint the marked elements once in the mark color for 720 ms, with a small "updated" tag on the first.
  - **Hold Alt:** outline every element in `GET marks`, one label per group of takes; a label opens the versions (Original and each take); a choice switches by HMR and the menu stays open. Releasing Alt hides it all. Prevent the browser's Alt default where it would focus a menu bar (fixes the Windows and Linux rough edge).
- [ ] **Motion:** panel 180 ms, step lines 140 ms, flash 720 ms, take switch 160 ms, Alt outlines 90 ms, one curve `cubic-bezier(.2,.8,.2,1)`. Every motion has a still fallback under `prefers-reduced-motion`.
- [ ] **Context** (`src/context/`): `snapshot(): PageSnapshot` (route, title, viewport, the page's detected scheme, a text outline of the visible page with headings, landmarks, buttons, links and repeated items with counts such as "table: 24 rows", and the visible text capped at `SNAPSHOT_TEXT_CAP`; the overlay's own host is left out). `propsOf(el): ComponentProps[]` reads the React fiber on the DOM node (`__reactFiber$…`), walks up to the nearest components, and serializes their props as JSON without functions, React elements and cycles, cut to `PROPS_CAP` bytes each. `pageContext(selection)` builds `PageContext` for each ask and comment. An ask with no selection still sends the snapshot.
- [ ] **Bundle.** A build script (`npm run build -w packages/overlay`, with tsdown or Vite's library mode) outputs one ESM file, `dist/overlay.js`, with no imports except the runtime `/@vite/client`. Tell T-003 the path.
- [ ] Tests in `npm run check` (happy-dom): the scheme detection on a dark page, a light page, a theme switch and a page with no background; the snapshot from a fixture page (counts of repeated items, the cap, the overlay left out); the props reader on a fake fiber (functions and cycles left out, the cap); the client against the fake server's `FakeOnsite`; the take bar never wraps; reduced motion has no animation. The layout test in real Chrome is T-003's; keep everything in fixed layers so it passes.
- [ ] `npm run dev:overlay` shows the overlay against the fake server, and every view works there. Screenshots of each view in dark and light are in the ticket's notes (a scratch folder is fine).

## Notes

- Write no framework into the bundle unless it is tiny; plain DOM or a very small library. Ask the lead before adding a dependency.

### What changed

### Tests

### Rough edges
