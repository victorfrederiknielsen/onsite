---
id: T-033
title: Frames, bars and the selection come back when their element does, and follow every layout change
status: done
owner: agent
adr: 0015
---

## Why

The glitch hunt of 2026-12-02 (report: https://claude.ai/artifact/Wte8TRNWnME6VyNBx1hVWW) found two related problems.

**Things that leave do not return.** Frames and the selection hold references to DOM elements. When React replaces an element or a route unmounts it, the frame's bar is hidden and nothing draws it again (layer.ts:342-348, 818-847). The MutationObserver only repositions; it never draws (overlay.ts:587). The selection is never found again by its stamp (overlay.ts:687-699).

- **D1 (high):** a frame and its bar disappear for good after their element leaves and comes back (Back, a filter change).
- **D2 (high):** the quick chat and the selection vanish when a write replaces the selected element; the typed text is hidden.
- **D10:** a take that removes the selected element also hides its bar, so Keep, Skip and [O] are gone.
- **B3:** an almost fully visible card and bar vanish in one frame when the element scrolls off.
- **D7:** a frame jumps to an element with the same stamp on another page. Decide whether this is intended.
- **B13:** the quick chat follows its element off-screen and keeps the focus.

**Layout changes arrive late.** The MutationObserver watches only `<body>` (overlay.ts:587-589). CSS transitions, `<head>` style changes and changes inside the shadow root wait for the 500 ms safety tick.

- **A3:** the card moves 25 px under the pointer while the person drags the range slider.
- **D9:** in source mode only, frames lag a CSS take switch by 7 frames. The overlay's `import("/@vite/client")` becomes a second client instance (plugin.ts:539-540, client.ts:80-84).
- **B10:** on resize, the panel and the card move in turns, and the card jumps sides.
- **D8, B9:** outlines and the hover box lag a CSS `:hover` lift by 2 px, then snap.
- **D11:** pressing Alt shows no hover box until the pointer moves.

## Owns

`packages/overlay/src/` (overlay.ts, layer.ts and their tests), `packages/vite/src/` for D9 only, `test/e2e/` for new checks.

## Done when

- [x] When a framed element comes back (same stamp), its frame and bar are drawn again in the same frame.
- [x] After a write replaces a selected element, the selection finds the new element by its stamp and the quick chat stays open with its text.
- [x] A bar whose element is gone stays at its last place, so Keep, Skip and [O] stay in reach.
- [x] A card and bar stay shown while most of the card is on screen. The quick chat hides when its element leaves the screen and comes back with it.
- [x] A ResizeObserver on marked elements and the card, transition events, and the shadow root make the layer place again in the next frame. Dragging the slider does not move the card under the pointer.
- [x] A resize places the panel and the card in the same frame.
- [x] Pressing Alt shows the hover box for the element under the pointer at once.
- [x] In source mode, frames follow a CSS take switch in the same frame as published mode.
- [x] Tests in `npm run check`, offline.

## Notes

### What changed

The choices are in ADR 0015: frames and the selection follow the stamp, not the element.

- **Frames come back (D1).** `drawFrames` keeps a frame whose elements are all gone in `this.frames`, with `main: null` and `again`: what finds its elements. `position()` first asks `framesStale()`: did an outlined element leave the page, or is an element of a gone frame back? Then it calls `draw()` and returns; the draw places. So the frame comes back before the element's first paint. The old redraw one frame later (`redrawId`) is gone.
- **The selection comes back (D2).** `togglePin` keeps each element's place among the elements with its stamp (`stampPlace`). After each placement, `refindPins()` finds a gone element again by stamp and place (`foundAgain`) and draws. `ask()` finds them first too. An element that is not back stays in the selection.
- **The open bar of a gone frame stays (D10).** `placeGone` keeps it at its last place (`lastAt`) while the page has the address that its element came with (`born`: the address when the layer first saw the element). On another address, and for tags, it hides. A route change sets the new address before the app takes the old page away; with the address at each placement in place of `born`, the bar stayed on the new page under load. The fallback "an ask whose selection is gone frames the first changed element" stays: a take that adds lines above the selection changes its stamp.
- **Off screen (B3, B13).** A bar is placed beside its element also off screen, and shows while at least half of it is on screen (`mostlyOnScreen`). The card keeps its place beside the frame from the last time the frame was on screen (`cardOff`, `cardOffScreen`), shows while half of it is on screen, and then keeps its bar shown. The quick chat hides when its element is off screen (`visibility`), blurs its text, and takes the focus back when it shows again and nothing else has the focus.
- **Layout triggers (A3, D8, B9).** A ResizeObserver watches every outlined element and the card (`watchSizes`). `transitionrun` makes the layer place on each frame until the app's transition ends (`follow`, from `getAnimations()`, at most 3 s); `transitionend` and `transitioncancel` place once more. The MutationObserver watches the whole document (with `<head>`) and the shadow root (children and text). A press in the card holds it in place until the pointer lets go (`cardHeld`).
- **Resize (B10).** The resize handler calls `layer.position()` at once, not on the next frame. T-032 places the card against the panel's anchor box and places the layer when a snap starts. So the card moves in the frame where the panel's snap starts; before, it waited for the 500 ms tick.
- **Alt (D11).** Alt down runs `hoverUnder()`: `elementFromPoint` at the pointer's place that T-034 keeps (`pointer`), then T-034's `hoverOn()`. It also marks the pointer as picking, so a scroll with Alt held and no move hovers again (T-034's `onScroll`).
- **D9.** In source mode, Vite rewrites the overlay's `import("/@vite/client")` to `/@vite/client?import`: a second client with a second WebSocket (checked: 2 clients, 2 sockets). Its `vite:afterUpdate` comes before the app's update. `viteHot()` now returns `import.meta.hot` when Vite serves the file: the page's own client. The build turns `import.meta.hot` into `undefined`, so the bundle keeps its plain import. No change in `packages/vite`.
- **D7 is kept**, as intended: the stamp names the source line that the take changes, and every element from that line shows the change (ADR 0015).

Functions that overlap other tickets, each changed a little:

- `layer.ts` `drawFrames` (T-031): a gone frame stays in `this.frames`; its bar is still rendered. The held outlines of T-031 stay.
- `layer.ts` `position()` (T-034): the stale check and `watchSizes()` at the top, before T-034's page frame. In `stayPut()`, a gone frame's null `main` counts as no element.
- `layer.ts` `positionFrames` (T-032, T-034): the gone branch, the off-screen rule and `lastAt`, inside T-032's order and `placeBar`. The rAF redraw went.
- `layer.ts` `positionCard` (T-032): the `cardHeld` guard, the off-screen branch and the `cardOff` record. T-032's `cardAt` is untouched.
- `overlay.ts` `listen()` (T-034): the transition listeners, `position()` on resize, and the observers. The scroll listener and `onScroll` are untouched.

Probe results (the glitch hunt's probes, before → after, run with T-031 and T-032 merged; after the T-034 merge, the e2e tests below confirm D1, D2, D8, D9, D11, B3 and B13):

- D1: after Back, 0 frames for 4 s → the frame and the bar in the first sampled frame, after Back and Forward.
- D2: the selection's outline and the quick chat went → both on the new card, with the text.
- D8: the selection's outline lagged a 2 px lift for 5 frames → 0 px each frame.
- D9: 2 clients and 2 WebSockets → 1 and 1. A CSS take switch: frames 7 frames late → 0, in source and published mode.
- D11: the hover box at the first move (about 400 ms) → 15 ms after Alt.
- B3: the card and the bar vanished at 240 px of scroll, with the card 96% on screen → they scroll away with the page.
- B13: the quick chat followed its element to -469 px, with the focus → it hides, and the focus comes back with it.
- A3: the card moved 31 px under the pointer during the drag → it holds during the drag.
- B10: the card moved at 499 ms, after the panel's snap → at 216 ms, in the snap's first frame.

### Tests

- `test/e2e/come-back.test.ts` (new, 7 tests, real Chrome; each starts on its own page with no open take, and three copies passed at once): D9 one client and one WebSocket; D1 the frame back before the heading's first paint after Back; D2 the selection and the quick chat on the replaced card, with the text; D8 the outline on a transition, frame by frame; D11 the hover at Alt; B13 the quick chat hides off screen and comes back with its text and focus; B3 the card and bar stay while most of the card is on screen and hide after. All 7 fail on the old code.
- `packages/overlay/src/refind.test.ts` (new, 7 tests): `foundAgain`, `stampPlace`, `mostlyOnScreen`.
- `packages/overlay/dev/overlay.test.ts`: the selection is found again after React replaces it, kept while gone, and found when back. "Keeps one bar" now checks D10: the open bar stays at its place, hides on another address, and the frame comes back when its element does.
- `npm run check`, on the branch with T-031, T-032, T-034 and T-035 merged: 677 tests pass, 1 skipped. Under a load average of about 60, some runs failed on `beforeAll` and `afterAll` timeouts and on a Chrome that would not start (an update was staged). Those files passed when run again. A hook that times out leaves its app copy in `test/e2e/.tmp-app-*`; the next lint then fails on its Vite cache until the copy is removed.

### Rough edges

- After the slider's release, the card still moves (placement, T-032). It holds only while the pointer is down.
- The bar of a gone frame stays at a fixed place in the viewport: it does not scroll with the page.
- The off-screen rules and `cardOff` work in viewport pixels. That still holds in T-034's page space, whose drawings keep viewport pixels.
- The bars, the card and the quick chat use `shows()` and the whole element's box, not the part that a scroll area shows (T-034's clip) and not T-034's `near()`.
- The layer places on every frame while any app transition runs and the layer draws something. An app with many transitions costs CPU then.
- The document observer now sees attribute changes on `<html>` and the overlay's host: one extra placement after each render.
- The hover box and comment pins are not found again in the same frame. A comment pin comes back at the next draw; the hover at the next move.
- When a list gets shorter, a selected element past its end is found as the first one with its stamp.
- D10 was checked with a unit test in happy-dom, not in Chrome.
