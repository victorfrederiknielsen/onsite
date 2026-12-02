---
id: T-033
title: Frames, bars and the selection come back when their element does, and follow every layout change
status: backlog
owner: agent
adr:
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

- [ ] When a framed element comes back (same stamp), its frame and bar are drawn again in the same frame.
- [ ] After a write replaces a selected element, the selection finds the new element by its stamp and the quick chat stays open with its text.
- [ ] A bar whose element is gone stays at its last place, so Keep, Skip and [O] stay in reach.
- [ ] A card and bar stay shown while most of the card is on screen. The quick chat hides when its element leaves the screen and comes back with it.
- [ ] A ResizeObserver on marked elements and the card, transition events, and the shadow root make the layer place again in the next frame. Dragging the slider does not move the card under the pointer.
- [ ] A resize places the panel and the card in the same frame.
- [ ] Pressing Alt shows the hover box for the element under the pointer at once.
- [ ] In source mode, frames follow a CSS take switch in the same frame as published mode.
- [ ] Tests in `npm run check`, offline.

## Notes

### What changed

### Tests

### Rough edges
