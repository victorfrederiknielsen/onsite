---
id: T-034
title: The overlay scrolls with the page, stays inside scroll areas, and keeps the wheel to itself
status: backlog
owner: agent
adr:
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

- [ ] Frames, marks, bars and the card move with the window scroll in the same painted frame. Check with painted frames from Chrome's screencast, not with DOM rects.
- [ ] Boxes of elements in a scroll area are clipped to that area.
- [ ] The wheel over the thread, the card body and code blocks does not scroll the page.
- [ ] After a scroll, the hover box shows the element under the pointer, with no glide while the page scrolls.
- [ ] Tests in `npm run check`, offline.

## Notes

### What changed

### Tests

### Rough edges
