---
id: T-004
title: The overlay is built from the design canvas with Graphite tokens, and reads the page snapshot and the props it sends
status: done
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

- [x] `src/index.ts` boots the overlay in the page: one host element with a shadow root, appended to `document.documentElement` or `body`, `position: fixed`, so it never changes the app's layout. Nothing is set on the app's elements.
- [x] **Client.** A typed client for `Routes` (fetch, same-origin, `ErrorBody` errors) and for `WsEvents` through a hot context from `/@vite/client` (`createHotContext`). On connect and reconnect it reads `GET state`; `ThreadState.live` restores the reply so far after a reload.
- [x] **Graphite tokens**, dark and light, as `--os-*` on the shadow host. Amber `#F2A65E` is the action, with `#2A1403` on it. The page mark is `#F2A65E` on dark pages and `#C96A10` on light ones.
- [x] **Scheme.** Auto by default: read the solid background the page paints under the dock, walking up to the first opaque one; luminance under 0.4 is dark. Read again on `class`, `data-theme` or `style` changes on `html` or `body`, on route changes (history `pushState`/`replaceState`/`popstate`) and on `prefers-color-scheme` changes. No solid background: follow `prefers-color-scheme`. The panel header lets the person pin Light or Dark (`GET`/`POST prefs`). Page marks always follow the page.
- [x] **Dock:** only the logo mark in a 48 px round button. While a run works, the dot pulses. When takes wait, a small count badge. "Onsite" and "⌥ click" go in the accessible name and tooltip only.
- [x] **Panel** with Thread, Changes and Export views, the take bar, the composer, comment mode, the hold-Alt view and the flash, as on the canvas:
  - **Thread:** entries, the streaming reply with steps (one line per step while it works; after it, "N steps" folded under the reply), Stop, costs. Show replies as plain text with code spans rendered safely (no HTML from the reply; fixes "the reply shows its backticks").
  - **Take bar:** Original and each open take, switch (`POST show`), Keep and Skip only when a take shows. It never wraps: past three takes it scrolls or folds into a menu (fixes "the takes bar wraps at four takes").
  - **Composer:** the message, Takes (2 or 3), the selected elements as chips, the comments to send, "on take N" when it will build on a take.
  - **Comment mode:** a toggle and a key; a click pins a comment on an element (stamp, component, the shown take). Pins draw in the overlay's layer, follow their element on scroll and resize, can be resolved, and survive a reload. Selected comments can go to the agent as one ask.
  - **Changes:** `GET changes` grouped by kind; each row shows its takes with +/−, its components and comments; a row opens `GET diff` for a take and can show that take.
  - **Export:** choose takes and comments, `POST export`, copy to the clipboard, or download the Markdown; `save` writes it under `.onsite/`.
  - **Select:** Alt-click (and a Select button) pins an element by its stamp.
  - **Flash:** on `onsite:flash`, after `vite:afterUpdate`, outline and tint the marked elements once in the mark color for 720 ms, with a small "updated" tag on the first.
  - **Hold Alt:** outline every element in `GET marks`, one label per group of takes; a label opens the versions (Original and each take); a choice switches by HMR and the menu stays open. Releasing Alt hides it all. Prevent the browser's Alt default where it would focus a menu bar (fixes the Windows and Linux rough edge).
- [x] **Motion:** panel 180 ms, step lines 140 ms, flash 720 ms, take switch 160 ms, Alt outlines 90 ms, one curve `cubic-bezier(.2,.8,.2,1)`. Every motion has a still fallback under `prefers-reduced-motion`.
- [x] **Context** (`src/context/`): `snapshot(): PageSnapshot` (route, title, viewport, the page's detected scheme, a text outline of the visible page with headings, landmarks, buttons, links and repeated items with counts such as "table: 24 rows", and the visible text capped at `SNAPSHOT_TEXT_CAP`; the overlay's own host is left out). `propsOf(el): ComponentProps[]` reads the React fiber on the DOM node (`__reactFiber$…`), walks up to the nearest components, and serializes their props as JSON without functions, React elements and cycles, cut to `PROPS_CAP` bytes each. `pageContext(selection)` builds `PageContext` for each ask and comment. An ask with no selection still sends the snapshot.
- [x] **Bundle.** A build script (`npm run build -w packages/overlay`, with tsdown or Vite's library mode) outputs one ESM file, `dist/overlay.js`, with no imports except the runtime `/@vite/client`. Tell T-003 the path.
- [x] Tests in `npm run check` (happy-dom): the scheme detection on a dark page, a light page, a theme switch and a page with no background; the snapshot from a fixture page (counts of repeated items, the cap, the overlay left out); the props reader on a fake fiber (functions and cycles left out, the cap); the client against the fake server's `FakeOnsite`; the take bar never wraps; reduced motion has no animation. The layout test in real Chrome is T-003's; keep everything in fixed layers so it passes.
- [x] `npm run dev:overlay` shows the overlay against the fake server, and every view works there. Screenshots of each view in dark and light are in the ticket's notes (a scratch folder is fine).

## Notes

- Write no framework into the bundle unless it is tiny; plain DOM or a very small library. Ask the lead before adding a dependency.

### What changed (2026-11-28)

- **Plain DOM, no new dependency.** A small `h()` helper builds the UI. The bundle builds with Vite's library mode, which the repository has already. No runtime library.
- **Files** in `packages/overlay/src/`:
  - `index.ts` boots the overlay once (`mount()`); `overlay.ts` holds the state, the page events and the actions.
  - `views.ts` draws the dock and the panel: header, modes, Thread, Changes, Export, the take bar and the composer.
  - `layer.ts` draws over the app: hover, selected elements, comment pins and card, flash, take switch, hold-Alt outlines, labels and version menu.
  - `client.ts` is the typed client for `Routes` and `WsEvents`; `scheme.ts` detects the page's scheme.
  - `styles.ts` holds the Graphite tokens (`--os-*`) and the motion; `words.ts` holds the copy; `text.ts` renders replies.
  - `context/` holds `snapshot()`, `propsOf()` and `pageContext()`.
- **Host.** `<onsite-overlay data-onsite-overlay>` on `html`, `position: fixed`, size 0, with an open shadow root. Inside it: the page layer (`.page`, fixed, `pointer-events: none`) and the UI layer. Nothing is set on the app's elements; a test compares every app attribute before and after.
- **Schemes.** The panel takes `pref` (auto, or pinned with `POST prefs`); the page layer always takes the page's scheme. Detection looks at the element under the dock and walks up. Below the body's box it reads `html`, then `body`, as the browser paints the canvas. The screenshots found this case.
- **Take bar.** It never wraps. Up to three takes show. Past three, the bar shows the newest two (the shown take always among them) and a "+N" menu with the rest. That keeps the width of three takes beside Skip and Keep.
- **Composer.** Takes 1, 2 or 3 (back to 1 after each send). It shows the selected elements and the comments to send as chips, and "On Take N" with "Refine Take N" when the ask builds on the shown take. ⌘↵ or Ctrl+↵ sends.
- **Comments.** The C key (panel open, not typing) or the Comment button turns comment mode on. A click on a stamped element sets the target. Pins show on unresolved comments; a pin opens a card with "Add to the ask" and "Resolve". The Changes view lists the comments with the same actions.
- **Hold Alt.** The view shows after 150 ms of Alt alone, from `GET marks`, with one label per group of takes on its first element on screen. The menu stays open on a switch. Releasing Alt hides it. A keyup of Alt alone calls `preventDefault`, against the Windows and Linux menu bar. The panel's "Changes" button shows the same view without holding Alt.
- **Flash.** On `onsite:flash` the overlay waits for the next `vite:afterUpdate` (at most 1 s), then 60 ms and two frames for React. Then it flashes for 720 ms, or shows a still outline for 0.9 s with reduced motion.
- **Take switch.** Before `POST show`, the overlay reads `GET marks`. After the update, a 160 ms unblur (`backdrop-filter`) covers the elements of the groups with the old or the new take. With reduced motion, nothing shows.
- **Fake server** (`dev/fake-server.ts`): `FakeOnsite.handle()` is shared by the middleware and the new `fakeFetch()`; `FakeHot` stands in for Vite's hot context. Before each `onsite:flash` the dev server sends an empty HMR `update`, so Vite's client fires `vite:afterUpdate` and the dev page flashes at once. It still answers the contract only.
- **No contract change.**

### For T-003 (the plugin)

- **Bundle:** `npm run build -w packages/overlay` writes `packages/overlay/dist/overlay.js` (one ESM file, about 88 kB, 26 kB gzip). Its only import is a run-time `import("/@vite/client")`. Serve it at `OVERLAY_PATH`.
- **Source mode:** serve `packages/overlay/src/index.ts` through the dev server, as the fake server does. Alias `@onsite/core` to `packages/core/src/contracts.ts` there too (see `packages/overlay/vite.config.ts` and `dev/vite.config.ts`). The overlay uses only types and constants from the core, and the core's `index.ts` pulls in `fence.ts` with `node:crypto`.
- **Hot context:** the overlay calls `createHotContext("/__onsite/overlay.js")` from `/@vite/client` and listens to `onsite:state`, `onsite:text`, `onsite:flash`, `vite:afterUpdate` and `vite:ws:connect`. It reads `GET state` at start and on each `vite:ws:connect`. It drops a state whose `seq` is lower than one it has seen, unless no event came during the read.
- **Flash order:** send `onsite:flash` after Vite has sent the HMR `update` of the write. The overlay waits for the next `vite:afterUpdate`, and goes ahead after 1 s if none comes.
- **Routes the overlay calls:** every key of `Routes`. `GET` requests send query parameters: `GET diff?take=…&path=…`. `GET marks` comes before each `POST show`. `POST ask` sends `base` only when a take shows, and `comments` only when some are chosen.
- **The layout test:** the host is `onsite-overlay[data-onsite-overlay]` on `html`; every drawing is a fixed box in its shadow root. Flash boxes have `data-flash`.

### Tests

`npm run check` passes: 51 tests in 9 files; 44 of them in the overlay.

- `src/scheme.test.ts`: colour parsing; a dark page, a light page, a page transparent down to `html`, the body's background below its box, no background (follows `prefers-color-scheme`), a theme switch by class, a route change by `pushState`.
- `src/context/snapshot.test.ts`: route, title, viewport, scheme; landmarks, headings, buttons, links, fields; "table: 24 rows", "repeated article.card: 12 items", "buttons: 4 (…)"; hidden text and the overlay's host left out; the 8 KB cap without a broken character.
- `src/context/props.test.ts`: functions, symbols, React elements and DOM nodes left out; cycles left out, shared values kept; the 2 KB cap; a fake fiber with a memo wrapper; the fiber on an ancestor; no React.
- `src/styles.test.ts`: the motion times and the one curve; every animated or transitioned rule has a still fallback under `prefers-reduced-motion`.
- `dev/client.test.ts`: the client against `FakeOnsite`: typed calls, `RouteError` from an `ErrorBody`, query parameters; connect reads the state, follows events, reads again on reconnect, drops older states, and restores `live` after a reload.
- `dev/overlay.test.ts` (the whole overlay against `FakeOnsite` in happy-dom): one fixed host on `html` and no change to app attributes; an ask with the page context that streams into takes with Keep and Skip; replies as text with code spans and no HTML; the live reply after a reload; the flash after `vite:afterUpdate`; hold Alt with labels, the version menu, `preventDefault` on keyup and nothing left on release; a comment with its stamp and pin; the scheme pin through prefs; the take bar's fold and its one row.

**Screenshots:** `/private/tmp/onsite-t004-shots/`, 21 views in light and 21 in dark. They cover the dock, the empty thread, the composer with selections, streaming, the flash, a finished run with the take bar, the steps, hold Alt, the version menu, a switch, comment compose, pin and card, Changes, a diff, Export, the folded take bar and its menu, Keep with its toast, a pinned scheme and the dock again. They are taken with `playwright-core` and the system Chrome against `npm run dev:overlay`.

### Rough edges

- **Comment pins** find their element by stamp, which is the first element with that stamp. A comment on the third of six cards pins on the first card. The contract's `Stamp` has no index.
- **Inter is not loaded** (no network, no font files): the overlay uses Inter when the system has it, else `system-ui`. JetBrains Mono falls back to `ui-monospace`.
- **The page layer follows the page** on scroll, resize, DOM changes, `vite:afterUpdate` and a 500 ms safety tick. A CSS transition in the app can leave an outline behind for up to 500 ms.
- **Scheme detection** reads only solid background colours. A gradient or an image counts as no background. `oklch()`, `lab()` and the like count as a grey of the same lightness.
- **The panel re-renders whole** on each state event. Lines animate in only the first time (keyed), and the textarea keeps its focus and text. The scroll inside the Export preview and the diff resets on each state event during a run.
- **History is wrapped:** route detection wraps `history.pushState` and `replaceState` once, so they also send an event. That changes no element, but it does touch a page global.
- **The C key** works only while the panel is open, so it does not clash with the app's own shortcuts when the panel is closed.
- **Untested in real Chrome by this ticket:** the layout test is T-003's. The screenshots show the boxes in place, but the box-for-box check is not here.
- **No ADR** for the plain-DOM choice and the Vite library mode build. This ticket may write only in `packages/overlay/`. The lead can record them in ADR 0001 or a new ADR.
