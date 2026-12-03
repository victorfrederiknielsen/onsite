---
id: T-044
title: The card and the quick chat share the room, and the quick chat never covers a frame bar
status: next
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

- [ ] The card and the quick chat are placed in one pass from the same boxes: neither reads the other's box from an earlier frame. With both open, a scroll of 6 ticks down and 6 up (60 and 100 px) keeps each in one place next to its element (screencast check: at most the frames where the element itself leaves room).
- [ ] An Alt-click near a take's card does not move the card when the quick chat fits elsewhere; when it does not fit anywhere, the quick chat takes the spot that covers least and the card stays.
- [ ] The quick chat never covers a frame bar's buttons when another spot exists.
- [ ] The quick chat keeps its side while its element's top is above the screen (like the bar's B5 rule): no sideways jump at the edge.
- [ ] Opening or closing the chat does not move the card when its spot is still free of the panel.
- [ ] The card avoids the dock.
- [ ] At 390 px with the chat open, the card does not cover the bar's Keep and Skip.
- [ ] Tests in `npm run check`, offline.

## Notes

### What changed

### Tests

### Rough edges
