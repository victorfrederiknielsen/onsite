---
id: T-040
title: Page space never holds the page at an old height, and parts held at the edge stay still while the page scrolls
status: done
owner: agent
adr: 0014
---

## Why

The round-2 glitch hunt (2026-12-02, report https://claude.ai/artifact/BBJrPhe2tatTan7idWjob4) checked T-034's page space (ADR 0014). The window scroll now moves drawings in the same painted frame, but:

- **B2-1 (high, regression):** a page that collapses with a CSS transition and no DOM change keeps its old height while Onsite has nothing drawn. The person sees a blank screen; the next wheel tick jumps the scroll 1500 px. It hits people who have Onsite installed but are not using it. Cause: the page spaces are sized only during a placement (space.ts:236-245); with nothing drawn, `follow()` returns before placing (layer.ts:1328), and the 500 ms safety net does not run (overlay.ts:644-646).
- **A2-4, B2-3 (medium):** a bar, card, quick chat or label held at the viewport's edge (beside a tall element) moves with the page for one painted frame on every wheel tick, then snaps back: 100 px off in 8 of 8 ticks. They keep viewport pixels inside page space (layer.ts:1170-1171, 1274-1275; overlay.ts:855-856; card.ts:438).
- **A2-3, D2-6 (medium):** the bar of a gone frame shakes the same way: 40 px off in 11 of 27 painted frames (`placeGone`, layer.ts:1186; `stayPut`, layer.ts:1023).
- **B2-4 (low):** drawings in a sticky container overshoot by 39–61 px for one frame when it sticks or unsticks: `stuck()` reads the state of the last placement (space.ts:111-120).
- **B2-7 (low):** with `overscroll-behavior: contain`, the wheel does nothing over parts that have nothing to scroll (the quick chat's one-line field, an empty card body, an empty thread) (styles.ts:495).
- **B2-5 (low, known):** scroll areas inside the page still move drawings one frame late. Leave as is unless a cheap fix appears.

Probes and data: `/private/tmp/claude-502/-Users-victornielsen-Documents-onsite/01e98fd7-9104-407b-ad38-1537f19378d7/scratchpad/qa2/b/probes/` (shrink, clamp, sticky, wheel probes; screencast-based) and `qa2/a/probes/` (q11 with `GONE=1`, q14).

## Owns

`packages/overlay/src/` (space.ts, layer.ts `position()` and the page-space parts, overlay.ts `listen()` and the quick chat's placement, styles.ts, and their tests), `test/e2e/` for new checks, ADR 0014 (amend it).

## Done when

- [x] The page spaces never hold the document larger than its content: with nothing drawn they take no size (or are sized on every layout change), so a CSS collapse with no DOM change shrinks the page as it would without Onsite. An e2e test runs the collapse with nothing drawn and checks the page height and that the screen is not blank.
- [x] A part held at the viewport's edge, and the bar of a gone frame, do not move on a wheel tick: in Chrome's painted frames they stay at their place in every frame (screencast check).
- [x] Drawings in a sticky container stay on it in the frame where it sticks or unsticks, or the overshoot is under 4 px.
- [x] The wheel over an overlay part with nothing to scroll scrolls the page; a part that can scroll still keeps the wheel.
- [x] The B1 check of T-034 still passes: outlines, bars, the card and the quick chat move with the window scroll in the same painted frame.
- [x] Tests in `npm run check`, offline.

## Notes

### What changed

The choices are in ADR 0014's amendment.

- **B2-1, `space.ts` `fit()` and `inUse()`:** a page space where nothing shows (no child without `hidden` or `visibility: hidden`, a lane counts by its own drawings) gets a clip box of 0 × 0. `layer.ts` has a ResizeObserver on `<html>` and `<body>`: while something shows, a size change places the drawings again in the same frame. `position()` now calls `positioned()` (the quick chat's placement) before it fits the spaces, so each space knows whether its part shows.
- **B2-3, A2-4, A2-3, D2-6, `space.ts` `held()` and `lower()`:** a part is held when its placement, run again with every box that scrolls 1 px lower or higher, leaves it where it is. A held part takes `position: fixed` at the same viewport pixels (`stayPut`'s new `hold` set). It covers the bars and tags (`positionFrames`: `placeBar` and `clearOf` again with the boxes moved; a bar placed before counts as moved unless it is held), the card of a take's note (`positionCard`: `cardSpot` again, heights measured once and shared), the Alt labels and the version menu (`positionAlt`), the comment pins and the comment card (their clamps), the hover and flash labels (`fitTag`) and the quick chat (`placeQuick`, two lines). The bar of a gone frame (`placeGone`) is always held.
- **B2-4, `space.ts` lanes:** `seat()` also returns the sticky container when the element is in exactly one that sticks in the viewport. `stayPut` puts the drawings of its elements in that container's lane, inside the layer's origin box. A lane's box has the place and size of the container's parent's content box; in it, a gap and a sticky box with the container's size, margins, `top` and `bottom`, at its normal place. The browser then sticks the lane's box in the same frame as the container. The normal place is read while the container does not stick; before that, the lane takes the container as the first thing in its block. After the spaces are fit, `fitLane()` puts the lane's origin box on the viewport, so the drawings are in place at rest even with a wrong guess. A lane with no drawn element goes. A moved control keeps the focus. In `draw()`, the hover box goes back to the layer only when it is not in it (it may be in a lane).
- **B2-7, `wheel.ts` (new):** on each axis where a scroll area of the overlay has nothing to scroll, its own style sets `overscroll-behavior` to `auto`, so the wheel goes on to the page. The check runs on `pointerover` and on each `wheel` in the shadow root (one line in the overlay's constructor). `styles.ts` takes the list of areas from `SCROLL_AREAS`.
- **B2-5:** not changed (scroll areas inside the page still move drawings one frame late).

Where this touches other tickets' code: `overlay.ts` `placeQuick` (a few lines; T-041), the constructor (one line), nothing in `listen()`. In `layer.ts`: `draw()` one condition for the hover box, `position()`, `positionFrames`, `placeGone`'s caller, `positionCard`, `positionAlt`, `stayPut`, `watchSizes`, `fitTag`, and a new `cardFixed()`.

The merge of main (T-041, T-042) had conflicts in `placeQuick` and `positionCard`. `placeQuick` keeps T-042's room for the card of a take's note; the held check moves that card by the same pixel unless it is fixed (`cardFixed()`). `positionCard` keeps T-042's gone-frame spot, the chips' room and the memory of the side while the page scrolls; the held check runs `cardSpot` with the frame, the bars, the other frames and the quick chat moved, and the panel in place. A frame of a gone element counts as fixed, as its bar is. A card that T-042 holds beside its frame for a moment is not held at the edge.

Probe results (round-2 probes, before → after):

- B2-1, `shrink2` (accordion of 1500 px, collapse by a transition at the page's end): page height 2679 → 1179 (the same as with the overlay removed), scroll 1819 → 319 in the same frames as without Onsite. The next 100 px wheel tick: a jump of 1500 px → 100 px. With an element selected (`busy`): the same. `shrink` (keyframes): the page spaces are 0 × 0 with nothing drawn.
- B2-3, `clamp` (100 px ticks, tall block, bar, card and quick chat at the top edge): bar 8 off and 8 missing of 33 frames → 0 of 17; card 16 off of 33 → 0 of 17; quick chat 8 off and 8 missing → 0 of 17. (Now one painted frame per tick, not two.)
- A2-3, `q11` with `GONE=1` (40 px ticks): the gone bar at 9 viewport places in 27 frames, 40 px off in 11 → 1 place in 15 frames. The `q11` control (an ordinary bar) is the same as before.
- B2-4, `sticky stepper 40`: outline and bar off by 39 px in 2 frames and 1 px in 2 frames of 37 → 0 of 33.
- B2-7, `wheelover`: the quick chat's field, a short thread and the composer's text 0 px → 300 px of page scroll. The other parts as before.
- B1, `b1` (40 px with the panel; 100 px with the quick chat): 0 off frames for the outline, the bar, the card and the quick chat, except the 2 frames where the bar changes sides at the top edge, as before T-040.

### Tests

- `packages/overlay/src/space.test.ts` (+7): `held()` at an edge, beside its element, where the edge starts to hold, on a side change; `lower()`; `fit()` with nothing shown and with a part shown. The sticky test checks `seat().sticky`.
- `packages/overlay/src/wheel.test.ts` (new, 3 tests): the axes that let the wheel through, the check on `pointerover` and `wheel`, the list of areas.
- `test/e2e/page-space.test.ts` (new, real Chrome, 5 tests): B2-1 (the collapse with nothing drawn: page height as without Onsite, scroll at the new end, the app in the middle of the screen, spaces 0 × 0, one tick moves 100 px), B2-3 (screencast: the bar, the card and the quick chat at the top edge stay at one place in every frame), A2-3 (screencast: the gone bar), B2-4 (screencast: the outline and the bar within 4 px of their place on a block in the stepper in every frame), B2-7 (the wheel over the quick chat's field scrolls the page). `test/e2e/scroll.test.ts` (B1, B6, B12, B7/B8) passes unchanged.

The new e2e tests fail on the overlay before T-040 (5 of 5) and pass after it. The final `npm run check` after the merge of main (f54801d), twice, at a load of 40–60: 793 of 794 tests passed and 786 passed, with no failed assertion of T-040's. The other failures were hook timeouts (flow, reset-playground, frame, recovery) and one load-bound count in T-041's `lists.test.ts` D2-10 (25, limit under 25). Each passed when run alone (`lists.test.ts` twice: 9 of 9).

### Rough edges

- A part held at the edge is fixed on both axes: a horizontal window scroll moves its element, not the part, for one frame.
- The switch between held and not held comes at a placement. On the tick that brings a part away from the edge, it is off by how far the tick went past that point.
- A size change that neither the root nor the body shows (content in an absolutely positioned box) waits for the 500 ms safety net while something is drawn. With nothing drawn, nothing is held.
- Lanes: only one sticky container around an element; nested ones and the quick chat of an element in a sticky container use the old choice at the placement. The lane copies the parent's content box: a grid item in a grid with more rows sticks in its grid area. A container that is stuck when first drawn is taken as the first thing in its block until it is seen not stuck. A drawing in a lane is in the lane's stacking context.
- The first wheel tick over an area whose content changed under a still pointer can still go the old way.
- B2-5 is not changed.
- The probes from round 2 are flaky under load: Vite reloads the page late, and an added block is gone. The e2e test waits 1.5 s with no reload and repeats an Alt-click that did not select.
