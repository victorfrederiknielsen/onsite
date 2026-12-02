---
id: T-042
title: The take card keeps its side with the panel open and while the page scrolls
status: backlog
owner: agent
adr: 0013
---

## Why

The round-2 glitch hunt (2026-12-02, report https://claude.ai/artifact/BBJrPhe2tatTan7idWjob4) checked T-032 (ADR 0013). With the chat closed the card holds; with the panel open it does not.

- **A2-2 (high):** with the chat open, a small width change (an option, a take switch) sends the card to another side: 242 px left and 140 px up, under the pointer. The narrow strip measures to the window's edge and ignores the panel (card.ts:496-505), so "keep the side, narrowed" (card.ts:507) finds no room although a 295 px strip is free left of the panel.
- **B2-2 (medium):** with the panel open, the card switches sides 572 px again and again while the page scrolls (12 switches in two 400 px passes): each placement tries the opened side first (card.ts:506-510, `cardAt` in layer.ts:1270-1277), and the panel makes that side free or not by a few pixels.
- **A2-5 (low):** on slider release the card jumps 25 px up and the thumb leaves the pointer: the press holds the card's place but not its growth (the chips row) (layer.ts:1244).
- **A2-6 (low):** a second ask on a nearby full-width element sends the first card 539 px over the sidebar; free room exists right of the form. `rows()` tries three rows only (card.ts:452).
- **A2-8 (low):** a take that removes its element never shows its note card, only under [O] (layer.ts:1247, 1300).
- **B2-6 (low):** the quick chat lies on the card's refine field (120 × 32 px): `placeQuick`/`quickSpot` ignore the card (overlay.ts:820-859) and the card's obstacles have no quick chat (layer.ts:1259).
- **A2-7 (low, unconfirmed):** the same take's card lands in different places after different takes: it is placed against the old element one frame before the update and keeps that spot (layer.ts:1277).
- Round 1, still open: **B5** (the bar jumps 236 px onto the sidebar when a tall element's top scrolls off; frames.ts:245-249), **B11** at 600×500 (card and panel overlap 152 × 152 px), **B10** (on resize the card waits 215 ms then jumps 626 px while the panel glides), **B14** (at phone width the panel covers the bar and part of the card), **A4** (the card slides with the element's edge after an option click, 22–88 px; card.ts:355).

Probes and data: `/private/tmp/claude-502/-Users-victornielsen-Documents-onsite/01e98fd7-9104-407b-ad38-1537f19378d7/scratchpad/qa2/a/probes/` (q4 with `EXPAND=1`, q5, q3, q10, q1, q6, q12) and `qa2/b/probes/` (cardpanel, overlap, resize, tall).

## Owns

`packages/overlay/src/card.ts`, `frames.ts`, the placement parts of `layer.ts` (`positionCard`, `positionFrames`, `cardAt`) and of `overlay.ts` (`placeQuick`, `quickSpot`, resize), their tests, `test/e2e/` for new checks, ADR 0013 (amend it).

## Done when

- [ ] With the panel open, the narrow strip measures to the panel's edge, and a width change or take switch keeps the card on its side (narrowed if needed).
- [ ] While the page scrolls, the card does not change sides; it changes only when its side has had no room for a moment (hysteresis), never back and forth.
- [ ] A press on a card option holds the card's place and its top: the chips row has its room reserved, so release does not move it.
- [ ] The card tries more rows before it narrows over the sidebar; a nearby second ask does not send it across the page.
- [ ] A take that removes its element shows its note card beside the last place of the element (or of its bar).
- [ ] The quick chat and the card avoid each other.
- [ ] A take switch places the card against the new element, not the old one.
- [ ] The round-1 items B5, B10, B11, B14 and A4 are fixed or written down in the notes with why not.
- [ ] Tests in `npm run check`, offline.

## Notes

### What changed

### Tests

### Rough edges
