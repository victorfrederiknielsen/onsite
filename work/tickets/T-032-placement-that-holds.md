---
id: T-032
title: The take card and the frame bar keep their side, and cover nothing they should not
status: next
owner: agent
adr:
---

## Why

The glitch hunt of 2026-12-02 (report: https://claude.ai/artifact/Wte8TRNWnME6VyNBx1hVWW) found that the placement rules ignore what is around them. `cardSpot` puts the card at the frame's right edge (card.ts:355). The bar above the frame is often wider than the element, so that spot overlaps the bar and fails, and a small width change flips the card to another side. The fallbacks (card.ts:375-399, frames.ts:245-249) do not avoid the frame itself, the frames of other asks or the panel. The bar remembers only the "below" side (layer.ts:830, frames.ts:242).

Findings (ids from the report):

- **A1 (high):** the card flies to another side when the element's width changes, such as on slider release or [O]: 519 px right and 87 px down, 39 ms after release.
- **A6:** a bar or tag covers the element of another ask (`barSpot` and `clearOf`, frames.ts:232-276).
- **A6b:** when a second ask queues, the running ask's open bar is pushed 309 px off its element (layer.ts:817-833 places the newest run first).
- **A5, B4:** the bar flips from above to below its element when the chat opens or during a scroll, and stays there.
- **A8, B5:** in a short window or on a tall element, the card lands on its own frame, then jumps 536 px; the bar jumps 236 px over the logo.
- **C6:** opening the panel makes the card jump twice. `setOpen` draws the card against the panel's old place, then `avoid()` moves the panel with no redraw (overlay.ts:1037-1041).
- **B11:** at small window sizes the card stays under the panel (card.ts:398-399 ignores the boxes to avoid).
- **A2:** a card in the narrow strip jumps 44–52 px after it appears: `narrow` stays on while the card is measured (layer.ts:883-887).
- **A7:** the card covers the element of another ask (layer.ts:878-881).
- **A10:** the row of tags shifts 34 px when the chat opens or closes, because expand comes and goes on a right-anchored bar.
- **A4:** the card slides sideways after an option click, as the element changes width.
- **B14:** at phone width the panel covers the selected element, its frame and its bar.

## Owns

`packages/overlay/src/card.ts`, `frames.ts`, the placement parts of `layer.ts` (`positionFrames`, `positionCard`, the side memory) and of `overlay.ts` (`setOpen`, `avoid`), their tests, and `test/e2e/` for new checks.

## Done when

- [ ] The card's right spot starts right of both the frame and its bar. A width change of the element by up to the bar's overhang does not move the card to another side.
- [ ] Every fallback spot for the card avoids its own frame, the frames of other asks, the bars and the panel. When nothing fits, the card goes where it covers the least, never inside its own frame.
- [ ] A bar avoids the elements of other asks when it has room. An open bar keeps its place when a queue or fold tag appears.
- [ ] A bar keeps the side it opened on, above or below, while that side still fits; it does not flip because the status line comes or goes.
- [ ] The card is measured without the `narrow` class, so a strip card is placed once.
- [ ] Opening or closing the panel places the card once, against the panel's final place.
- [ ] The row of tags does not shift when the chat opens or closes.
- [ ] Unit tests for `cardSpot` and `barSpot` cover the cases above.
- [ ] Tests in `npm run check`, offline.

## Notes

### What changed

### Tests

### Rough edges
