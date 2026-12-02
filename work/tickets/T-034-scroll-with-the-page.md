---
id: T-034
title: The overlay scrolls with the page, stays inside scroll areas, and keeps the wheel to itself
status: done
owner: agent
adr: 0014
---

## Why

The person asked for tests of "scrolling while things are open". The glitch hunt of 2026-12-02 (report: https://claude.ai/artifact/Wte8TRNWnME6VyNBx1hVWW) found that the layer is `position: fixed` and moves from a scroll listener on the main thread (overlay.ts:578 → layer.ts:894). Chrome scrolls the page on another thread first, so each wheel tick paints one frame with the overlay at its old place. Boxes are clipped to the viewport only (layer.ts:115). Nothing in the overlay sets `overscroll-behavior`.

- **B1 (high):** every overlay part lags one painted frame behind the page on each wheel tick: about 100 px with a real wheel.
- **B6:** boxes float outside inner scroll areas, such as a combobox list.
- **B12:** the wheel over the chat thread also scrolls the page behind it.
- **B7:** after a scroll, the hover box no longer shows the element under the pointer, so an Alt-click picks another element.
- **B8:** the hover box glides through huge elements while the page scrolls under the pointer.

## Owns

`packages/overlay/src/` (layer.ts, overlay.ts, styles.ts, views.ts, card.ts and their tests), `test/e2e/` for new checks. Write an ADR if the layer's coordinate space changes.

## Done when

- [x] Frames, marks, bars and the card move with the window scroll in the same painted frame. Check with painted frames from Chrome's screencast, not with DOM rects.
- [x] Boxes of elements in a scroll area are clipped to that area.
- [x] The wheel over the thread, the card body and code blocks does not scroll the page.
- [x] After a scroll, the hover box shows the element under the pointer, with no glide while the page scrolls.
- [x] Tests in `npm run check`, offline.

## Notes

### What changed

**The choice (ADR 0014).** The page layer moves into page space: the document's scrolling content, which Chrome's compositor scrolls with the page. A scroll-driven animation was the other real option. It maps scroll progress, not pixels, and goes wrong when the page grows without a DOM change. Anchor positioning and outlines on the app's elements break rule 10.

- `space.ts` (new): a page space is a clip box at the document's top-left corner, the document's size, with `overflow: clip`. In it, an origin box has the viewport's size and sits at the viewport's place in the document. The drawings keep viewport pixels, so the origin box is the one place that converts. T-032's placement math did not change. Each placement sets the clip boxes to 0 × 0 first and reads the document's size without them, so they never hold a page larger than it is. `seat()` walks up an element's parents and returns the inside of its scroll areas (B6) and whether it stays put while the window scrolls (fixed, or sticky and stuck at its `top` or `bottom`). It follows containing blocks, so an absolutely positioned element is not cut by the areas it escapes. The body's overflow counts only when the root's overflow is not visible.
- `overlay.ts`: the host is `position: absolute` at the document's corner, with `overflow-anchor: none`. The dock, the panel, the menus and the toast stay fixed. The quick chat gets its own page space; it goes fixed while its element stays put. The scroll listener calls `onScroll()`. On the next frame, the hover takes the stamped element under the last pointer place (`elementFromPoint`), while Select is on or Alt was held at the last move (B7). `onMove` is split into `onMove` and `hoverOn`. `altUp` clears the pointer's Alt.
- `layer.ts`: `position()` reads each element's box through `seat()`: the box is the part that its scroll areas show, and an element they hide has no size. The bars, tags, labels and cards get that box through the same `rect`. Outlines are cut where the scroll areas end. Boxes less than one viewport from the viewport are placed, not hidden, so a scroll brings them in already in place. `stayPut()` fixes each drawing whose element stays put. `scrolled()` puts a `scrolling` class on the layer until 150 ms after the last scroll event.
- `styles.ts`: the page-space rules; `.page` is no longer fixed. `.page.scrolling .hover.glide { transition: none }` stops the glide while the page scrolls (B8). `overscroll-behavior: contain` on the thread (`.body`), the card's body, the Export prompt, the diffs, the settings body and the composer's text (B12).
- `README.md`: a line under Limits about scroll areas inside the page.

Where this touches the other tickets' code, the change is small. `draw()`, `positionFrames`, `positionCard`, `placeQuick`, `setOpen`, `avoid` and the MutationObserver did not change. `position()` gained the clip, the page frame and `stayPut()`. In `overlay.ts`: the constructor (host style, two appends), one line in `listen()`, `onMove`, `altUp`. In T-032's `test/e2e/placement.test.ts` and T-028's `test/e2e/land.test.ts`: the quick chat now waits for `settled()` before its first click (see the rough edges).

Probe results (the glitch hunt's probes, before → after):

- B1, wheel ticks of 15 px, Chrome's screencast: 16 of 70 painted frames had the frame 15 px off its element → 0 of 71. Smooth `scrollBy`: 0 of 53. The sticky sidebar: a selected link's outline stayed at y = 268 in all 67 frames over a 320 px scroll.
- The document's size: after a route change to a shorter page, 1179 px, the same as a fresh load. The width stayed 1280.
- B6: a selected cell in the team's table at 420 px wide. Scrolled 60 px sideways, the outline stops at the wrap's edge; fully out, it hides. Before, it went past the wrap's edge.
- B12: the wheel over the thread at its end, the card, the composer, Changes and the Export prompt leaves the page at 0. Over the page it scrolls 500 px.
- B7: Alt held, five wheel ticks with no move: the hover names the element under the pointer after each tick. Before, it named the first element (`Invoices.tsx:18`) while `InvoiceFilters.tsx:33` was under the pointer.
- The `selfscroll` probe: the overlay never scrolls the page itself in 24 steps.

### Tests

- `packages/overlay/src/space.test.ts` (new, 8 tests): scroll areas cut on their axes, an absolutely positioned box escapes, fixed and stuck sticky containers, a sticky box in its own scroll area, the body's overflow and the root's, and `within()`.
- `packages/overlay/src/styles.test.ts`: the scroll areas that keep the wheel.
- `packages/overlay/dev/overlay.test.ts`: the host is absolute now.
- `test/e2e/scroll.test.ts` (new, real Chrome, 4 tests): B1 reads painted frames from Chrome's screencast. A stamped block that the test adds is selected, the page scrolls by wheel ticks, and in every frame its outline must sit at the same place on it. B6 (the team's table), B12 (the thread) and B7 with B8 (no transition while the page scrolls). All four fail on the code before this change.
- `test/e2e/harness.ts`: `settled()` waits until an overlay part has played its entrance.

### Rough edges

- A scroll area inside the page, such as a list, a wide table, a modal or a drawer, moves its drawings from the scroll listener, one frame late, as before. So does an app that scrolls in an element and not in the window.
- A bar, tag, card or label that is clamped to the viewport's edge moves with the page for one frame, then goes back to the edge. So does a comment pin held at the top edge.
- The quick chat is placed by its element's whole box, not the part a scroll area shows (`placeQuick` belongs to T-033).
- The tooltip of the composer's buttons and the stale-take question stay fixed. They lag one frame on a scroll.
- A sticky container counts as stuck at its `top` or `bottom` offset only. Left and right offsets are not read. A short parent that pushes it off the edge switches it on the next placement.
- An app with `direction: rtl` on its root has page to the left of the document's corner; the clip box does not cover it yet.
- Each placement does one more small layout, for the clip boxes.
- The wheel over the thread or the card does not scroll the page even when they have nothing to scroll: Chrome stops at a scroll area with `overscroll-behavior: contain`.
- Playwright clicks a moving part only after it rests. While it waits, it calls `scrollIntoView` with other alignments, and a part in page space then scrolls the page. Before, a fixed part did not. People never see this: the browser scrolls a part into view only when it is out of view. Tests in `placement.test.ts` and `land.test.ts` that scroll the page first failed this way, more often under load. They now wait for `settled()`. The tests of T-033 and T-035 may need it too after a merge.
- The app's own hover lift on `.stat` (a CSS transition) is followed only by the 500 ms safety net (T-033).
