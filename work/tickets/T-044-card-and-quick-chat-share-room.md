---
id: T-044
title: The card and the quick chat share the room, and the quick chat never covers a frame bar
status: done
owner: agent
adr: 0013
---

## Why

The round-3 glitch hunt (2026-12-03, report https://claude.ai/artifact/QvMaTgUf7JHQxfuwxytdek) found one high finding, and it comes from T-042: the card and the quick chat each avoid the other's old box.

- **B3-1 and A3-2 (high, regression from T-042):** with the card and the quick chat both open, every scroll tick moves both of them. The quick chat goes left, below, above and left; the card answers each move (44 px up, 252 px down for one frame, up again). In the b1 probe at 100 px ticks the card took 7 places and was off in 25 of 54 painted frames (round 2: 2 places, 2 off), and the quick chat took 5 places, off in 21 of 54. An Alt-click on "Company name" near a take's card at 1000 × 620 sends the card 517 px from the right to over the sidebar, and back on Escape. Cause: `positionCard` (layer.ts ~1522-1611) runs before the quick chat places itself (`this.act.positioned?.()`, layer.ts ~1167) and reads the quick chat's box from the last frame, transform included (`quickNow()`, overlay.ts ~1604). `placeQuick` (overlay.ts ~1000) avoids `cardBox()` from the last placement. When no side of the quick chat is clear of the card, `spotNear` takes its usual side anyway (quick.ts:86). T-042's side memory (`keptSpot`) keeps the last move.
- **B3-2 (medium):** the quick chat covers the frame bar completely (228 × 40 px), so Keep and Skip cannot be reached. A 40 px scroll uncovers it; scrolling back covers it again. With the card open, the layout at one scroll position differs going down and coming back. `placeQuick` avoids only the card, never the bars.
- **B3-3 (medium):** the quick chat jumps 318 px sideways in one frame when a tall element's top reaches the top edge, and the card bounces 16–56 px after it. `spotNear`'s order is below, above, right, left, with no edge rule like the bar's B5 rule (frames.ts `barSpot`).
- **A3-6 (low):** opening the chat sends the card across the screen (266 px right and 103 px down on the dashboard's "Create invoice" at 1280 × 720, and back when it closes). ADR 0013 says the chat no longer moves the card.
- **A3-7 (low, from the code):** nothing keeps the card off the dock: `cardSpot`'s obstacles are bars, frames, the panel and the quick chat (card.ts:457-459).
- Still open: **B11** (600 × 500: card and panel overlap 152 × 108 px, the bar 30 × 40 px under the panel) and **B14** (390 px wide with the chat open: the least-cover card lands on the bar and covers Keep and Skip, 165 × 40 px; 320 × 568: the bar is fully under the panel). Fix B14's cover of the bar; the rest of B11/B14 only if it falls out of the shared placement.

Probes and data: `/private/tmp/claude-502/-Users-victornielsen-Documents-onsite/01e98fd7-9104-407b-ad38-1537f19378d7/scratchpad/qa3/b/probes/` (b1 with the quick chat, cq, cqrest, quickbar, release-t40) and `qa3/a/probes/` (qq, q3, ql, qe-right, qe-top, qe-600, qe-390).

## Owns

`packages/overlay/src/card.ts` (`cardSpot` and its obstacles), `quick.ts`, the placement parts of `layer.ts` (`position()`'s order, `positionCard`, `cardAt`, `keptSpot`) and of `overlay.ts` (`placeQuick`, `quickSpot`, `quickNow`), their tests, `test/e2e/` for new checks, ADR 0013 (amend it).

## Done when

- [x] The card and the quick chat are placed in one pass from the same boxes: neither reads the other's box from an earlier frame. With both open, a scroll of 6 ticks down and 6 up (60 and 100 px) keeps each in one place next to its element (screencast check: at most the frames where the element itself leaves room).
- [x] An Alt-click near a take's card does not move the card when the quick chat fits elsewhere; when it does not fit anywhere, the quick chat takes the spot that covers least and the card stays.
- [x] The quick chat never covers a frame bar's buttons when another spot exists.
- [x] The quick chat keeps its side while its element's top is above the screen (like the bar's B5 rule): no sideways jump at the edge.
- [x] Opening or closing the chat does not move the card when its spot is still free of the panel.
- [x] The card avoids the dock.
- [x] At 390 px with the chat open, the card does not cover the bar's Keep and Skip.
- [x] Tests in `npm run check`, offline.

## Notes

### What changed

ADR 0013 has a third amendment with the choice. In short: the card goes first and never moves for the quick chat; the quick chat comes last in the same placement and keeps off the card and the bars as placed in that pass.

- `card.ts` `cardSpot`: the quick chat is no longer in `CardRoom` (the T-042 rule "the card counts the quick chat as a bar" goes). `CardRoom.dock` (new): the dock is a hard box, and a covered pixel of it counts as much as one of the panel (A3-7). In the least-cover pick, a spot that covers a bar counts only when every spot covers one (B14).
- `quick.ts` `spotNear`: `avoid` boxes carry a weight. The kept side (`prefer`) comes first, with its spots past the boxes in the way; then each other side's own spot; then their spots past the boxes, within `QUICK_REACH` (120 px): above moves up, below moves down, beside moves up or down. So the quick chat sits above the bar that sits above its element. When no spot is clear, the spot that covers the least by weight, not the usual side. An element too tall for the viewport and the quick chat keeps the kept side at the viewport's edge, over the element, or just past the bar there, like the bar's B5 rule (B3-3).
- `quick.ts` `quickSpot`: takes a `QuickRoom` (`bars`, `card`) and the kept side. `QUICK_COVER`: a bar counts 4, the card 1.
- `layer.ts`: `LayerState.quick` goes, `LayerState.dock` comes. `positionFrames` keeps the bars that show, as placed, with whether each stays put (`barsPlaced`). `quickRoom()` (new) gives the bars and the card from that pass, moved by `dy` for the held check unless they are fixed. `cardBox()` now reads the card's style, in viewport pixels, not its box on screen: in `position()` the page spaces are fit after the quick chat is placed, so the box on screen was still off by the scroll since the last fit. That was the last cause of the quick chat's jumps to the right side while the page scrolled fast.
- `overlay.ts` `placeQuick`: uses `quickRoom()` and keeps the side it opened on per element (`quickSide`, cleared when the quick chat closes). `quickNow()` goes. `layerState()` passes the dock's box at its anchor (`dockBox`) in place of the quick chat's box.
- README: where the quick chat sits, and what the card keeps clear of.

Probe results (round-3 probes, before → after, 1280 × 860 unless named):

- B3-1, `b1` (100 px ticks, quick chat open): card 7 places, off in 29 of 61 painted frames → 3 places, off in 2 of 63; quick chat 5 places, off in 24 of 61 → 3 places, off in 2 of 63; bar off in 24 → 2. The 2 left are the frames at the top edge where the bar goes below the block.
- B3-1, `cq` (6 ticks down and 6 up, 60 px): 8 layout changes (the card in 3 rows, the quick chat on 3 sides) → 3, all at the top edge where the block's bar goes below it. At 100 px: the same; the changes left are at the top edge and the one-tick release of parts held there (T-040).
- B3-2, `cqrest`: the quick chat covered the bar (228 × 40 px) at 7 of 13 scroll positions, and the layout at one position differed going down and coming back → 0 covers, the same layout both ways. `quickbar`: 228 × 40 px covered → 0; the quick chat goes right of the block.
- A3-2, `qq` (1000 × 620, Alt-clicks near the card): the card moved 517 px on "Company name" and the second field, and 194 px on the select → it does not move.
- B3-3, `release` (40 px ticks, tall block, 1 × DPR): quick chat off in 4 of 35 frames, up to 318 px sideways; card off in 6, up to 56 px → quick chat off in 3 of 33, up to 96 px, on its side (one hop past the bar when the bar reaches the top edge, and the one-tick release of T-040); card off in 1, 40 px.
- B14, `qe-390` (390 × 844, chat open): the card covered the bar, 165 × 40 px with Keep and Skip → it sits at the top-left, off the bar, its head above the panel.
- A3-6, `qe-right` (dashboard "Create invoice", 1280 × 720): no change, 266 px right and 103 px down when the chat opens. The panel (at the top center, x 440 to 840) lands on the card's spot left of the button, and the strip between them is too narrow for the card, so the spot is not free; see rough edges.

### Tests

- `packages/overlay/src/quick.test.ts` (+4): the quick chat keeps off a bar when another side is clear (B3-2); sits above the bar above its element when no side's own spot is clear; covers the card rather than a bar when nothing is clear; keeps the kept side at the viewport's edge over a tall element, and just past the bar there, while a short element still changes sides (B3-3). The T-042 test now passes the card as `{ card }`.
- `packages/overlay/src/frames.test.ts`: the T-042 test "keeps off the quick chat" goes (the rule went). New: the card keeps off the dock (A3-7); covers a bar only when every spot covers one, at 390 × 844 with the panel (B14).
- `test/e2e/share-room.test.ts` (new, real Chrome, 4 tests): screencast with the card and the quick chat open, 6 ticks down and up at 60 and 100 px: the bar, the card and the quick chat each keep one place from the block while the block is clear of the top edge (B3-1); Alt-clicks on four fields near a tall card leave the card's box the same and keep the quick chat off it and off the bar (A3-2); over a tall block, the quick chat sits above the bar and stays over the block's left edge in every painted frame of a 14-tick scroll, never on the bar (B3-2, B3-3); at 390 × 844 with the chat open, the card is off the bar (B14). All 4 fail on the code before T-044.
- `test/e2e/placement-panel.test.ts` B2-6 (the quick chat and the card do not overlap) passes unchanged: the quick chat keeps off the card now.
- `npm run check` on the branch with main merged (2c6629b), twice, at a load average of 60 to 85: the first run had 800 tests pass and `page-space.test.ts` fail to start, because Chrome did not launch (a library of a Chrome update was missing); that file passes alone (5 of 5). The second run: 805 tests pass, 1 skipped. Before the merge, one run had `beforeAll` hook timeouts in 9 e2e files and no failed test; the 9 files pass when run again (30 tests).

### Rough edges

- A3-6 is not fixed where the panel lands on the card's spot: the panel's place comes from the target check (`avoid()`, `chooseAnchor`), which counts the frames and the bars, not the card. A fix would let the target check count the card. Where the card's spot stays free of the panel, opening and closing the chat do not move it (the T-032 tests).
- A card that shows while the quick chat is open, such as an earlier ask's take that lands, can push the quick chat to another side once.
- Over a tall element, the quick chat hops on its side by the bar's height and a gap once, when the bar reaches the top edge and there is no room above it.
- With no clear spot, the quick chat covers the card. With the card right of a narrower element, a quick chat wider than the element can cover the card's left edge by a few pixels (39 px in `release`).
- At a phone's width with the chat open, the card goes under the panel with only its head showing. B11 at 600 × 500 is not changed. At 320 × 568 the bar is still under the panel (the panel's place).
- A past spot above or below with a tab: the tab sits on the quick chat's edge but no longer touches the frame (the bar is between).
- `cardBox()` reads the card's style: it holds viewport pixels as of the last placement. A call between a scroll and the next placement reads it one scroll old; the placement in the same frame corrects it.
