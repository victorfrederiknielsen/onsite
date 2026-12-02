---
id: T-042
title: The take card keeps its side with the panel open and while the page scrolls
status: done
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

- [x] With the panel open, the narrow strip measures to the panel's edge, and a width change or take switch keeps the card on its side (narrowed if needed).
- [x] While the page scrolls, the card does not change sides; it changes only when its side has had no room for a moment (hysteresis), never back and forth.
- [x] A press on a card option holds the card's place and its top: the chips row has its room reserved, so release does not move it.
- [x] The card tries more rows before it narrows over the sidebar; a nearby second ask does not send it across the page.
- [x] A take that removes its element shows its note card beside the last place of the element (or of its bar).
- [x] The quick chat and the card avoid each other.
- [x] A take switch places the card against the new element, not the old one.
- [x] The round-1 items B5, B10, B11, B14 and A4 are fixed or written down in the notes with why not.
- [x] Tests in `npm run check`, offline.

## Notes

### What changed

ADR 0013 has an amendment with the new rules. In short:

- `card.ts` `cardSpot`:
  - The narrow strip ends at the panel's edge when the panel is on that side of the frame, else at the window's edge (A2-2).
  - More rows: after the block's top, the frame's top and just under the bar, the card tries the rows just past the other bars, tags, frames and the quick chat, nearest first, within `CARD_REACH` (120 px) of the block. Right and left try them after below and above, and before a narrow strip (A2-6). They do not go past the panel: the panel stays put, and a card lined up with it stays put while the page scrolls.
  - `CardRoom.quick`: the quick chat counts as a bar (B2-6).
- `card.ts` `keptSpot` and `nextCardMemory` (new, pure): the memory holds the spot the card opened on (`at`, T-032) and the spot where it is now (`cur`). While the page scrolls, `cur` comes first, so the card does not go back to its first spot and away again. When that side has no room, the card holds its place beside its frame for `CARD_HOLD` (300 ms), then changes sides once (B2-2). When the scroll rests, the layer places it once more, and the first spot comes first again. In the first `CARD_SETTLE` (600 ms) after a card shows, a change of its frame's size gives it a fresh spot, so a take switch places it against the new element (A2-7).
- `card.ts` `DrawnCard.chipsRoom()`: the height that one row of chips adds. The layer places the card at that height while no option has moved, so a moved option fills room that is there already (A2-5).
- `layer.ts` `positionCard`: uses the memory above; reserves the chips row; reads the quick chat's box from the state; holds the card while the page scrolls. A frame whose elements the shown take removed: the card goes beside the element's last place, kept as an offset from the bar, which `placeGone` keeps at its last place (A2-8). `cardBox()` (new) gives the card's box to the quick chat. `scrolled()` places once more when the scroll rests, if the card is not on its first spot.
- `layer.ts` `LayerState.quick` (new, optional): the quick chat's box.
- `quick.ts` `spotNear` and `quickSpot`: an `avoid` list. A side that fits but covers a box in it gives way to the next side that fits and covers none (B2-6). `overlay.ts` `placeQuick` passes the card's box.
- `frames.ts` `barSpot`: an element too tall for the viewport and its bar keeps its bar at the viewport's edge, over the element, when the side it keeps has no room, as a sticky header does. The bar leaves with the element's other edge. A shorter element still flips (B4) (B5).
- `overlay.ts` resize: while a resize has not rested, `resizeAnchor` holds the anchor that the target check will choose, and the layer's `avoid` is the panel's box there. So the card goes to its final place at once, and does not move again when the panel glides (B10). `avoid()` now uses `chooseAnchorNow()`; `panelBox()` takes an anchor.

Probe results (the round-2 probes, before → after):

- A2-2 (q4, `EXPAND=1`, 1280 × 620, chat open): Capitals sent the card from right to above, 242 px left and 140 px up → it stays right, narrowed to 294 px against the panel (22 px right, 44 px up: the narrow card is taller and meets the viewport's bottom). q5: a take switch sent the card right → below → it stays right.
- A2-5 (q4): the card jumped 25 px up on the slider's release, the thumb 25 px off the pointer → 0 px; the range stays at y 505.6 through press, drag and release.
- A2-6 (q3): the queued second ask sent the first card to the sidebar, 539 px left (8,72, 244 wide) → it stays right of the heading, under the lead (547,203, 320 wide), off both asks.
- B2-2 (cardpanel 1440 × 1000, two 700 px passes): 12 side switches, largest 572 px → 0 side switches, largest move 176 px (a row change on the right side, or a narrowing at the panel's edge). The probe counts 19 changes in place: rows and widths on the same side.
- A2-8 (q10): the card of a take that removes the lead never showed → it shows at 264,203, where it sat before the lead went.
- B2-6 (overlap): quick chat over the refine line, 120 × 32 px → 0; the quick chat goes left of the block.
- A2-7 (q1): take 1's card landed below after take 3 and right after take 2 → right after both. For 47 ms it shows against take 3's element, then moves (see rough edges).
- B5 (tall, 1280 × 520): the bar jumped 236 px onto the sidebar when the table's top scrolled off → it stops at y 8, over the table, at the same x.
- B10 (resize with the panel): at 800 × 600 the card sat at x 436 for 215 ms, then jumped to 31; back at 1280 it sat at 278 for 216 ms, then jumped 626 px → one place at each size, at once.
- q6 and q12: no change (the card in the strip left of the form stays; q12 below).

### Tests

- `packages/overlay/src/frames.test.ts`, 7 new tests. `barSpot`: the bar stops at the viewport's edge over a tall element and leaves with its bottom, a short element still flips, a bar kept below stays at the bottom edge (B5). `cardSpot`: the strip up to the panel's edge with the side it opened on (A2-2); the rows past another ask's frame before the sidebar (A2-6); off the quick chat (B2-6). `keptSpot`/`nextCardMemory`: the opened spot and the spot while scrolling; the hold, its end and the room that comes back within it (B2-2); a fresh spot when the frame changes size just after the card shows, not later (A2-7).
- `packages/overlay/src/quick.test.ts`: the quick chat keeps off the card when a side has room, else takes its usual side.
- `test/e2e/placement-panel.test.ts` (new, real Chrome, 4 tests): the card keeps its side with the chat open as the button grows, and its place when a dragged slider lets go (A2-2, A2-5); at most one side change in two scroll passes past the panel (B2-2); the quick chat and the card do not overlap (B2-6); the card of a take that removes its element shows beside the element's last place, off the bar (A2-8).
- `npm run check` on the branch with main merged (T-041): 769 tests pass, 1 skipped. A second run under heavy load (load average near 60) had hook timeouts in `beforeAll`/`afterAll` of flow, placement and reset-playground; those four files, with `placement-panel`, pass when run again (16 tests). The new e2e test was not run on the old code; the round-2 probes that it copies failed there (see the numbers above).

### Rough edges

- A4 is not fixed, by design: when an option widens the element past its bar, the card must move or cover the element. It moves on its side with the frame's edge (22 px in q4). With the panel open it narrows at the same time, so it can also move up when the narrow card is taller.
- B11 is not fixed: at 600 × 500 the panel (400 px) leaves 156 px left of it after the gaps, less than `CARD_MIN_W` (160 px). The card goes where it covers the least, and still overlaps the panel by 152 × 152 px. q12 at that size: the least-cover spot moves with each take's card height (59, 25, 46 px). A fix needs the panel to keep off the card, or a narrower card.
- B14 is not fixed: at 390 × 844 the panel covers the middle of the page, the bar and part of the card. No placement of the card or the bar is free; the panel's place belongs to the target check (`avoid()`), not to this ticket.
- A2-7: the new take's card still shows for one or two frames (47 ms in q1) against the old element, then moves to its place. Hiding it until the page updates needs a signal that the hot update landed.
- B2-2: while the page scrolls past the panel, the card can still change rows or narrow on its side (up to 176 px in the probe), and it can lie on the panel's edge for up to 300 ms.
- The rows past other boxes use the quick chat and the bars; the card can sit below a bar that is far left of it, as long as it is within 120 px of the block.
- B5: the bar over a tall element covers the element's top row on screen. It is clamped to the viewport, so it is one of the parts that T-040 may put in fixed space.
- The resize prediction uses the bar's place from the last placement, so a resize that moves the bar across the target check's line may still move the card once more after the rest.
- Overlap with other tickets: `layer.ts` `scrolled()` (one `schedule()` in its timer) and `LayerState` (a new optional field `quick`); `overlay.ts` `avoid()` (split into `chooseAnchorNow()`), `panelBox()` (an anchor argument), `layerState()` (two lines), the resize listener, and one argument in `placeQuick`.
