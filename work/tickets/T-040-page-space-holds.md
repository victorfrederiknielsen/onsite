---
id: T-040
title: Page space never holds the page at an old height, and parts held at the edge stay still while the page scrolls
status: next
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

- [ ] The page spaces never hold the document larger than its content: with nothing drawn they take no size (or are sized on every layout change), so a CSS collapse with no DOM change shrinks the page as it would without Onsite. An e2e test runs the collapse with nothing drawn and checks the page height and that the screen is not blank.
- [ ] A part held at the viewport's edge, and the bar of a gone frame, do not move on a wheel tick: in Chrome's painted frames they stay at their place in every frame (screencast check).
- [ ] Drawings in a sticky container stay on it in the frame where it sticks or unsticks, or the overshoot is under 4 px.
- [ ] The wheel over an overlay part with nothing to scroll scrolls the page; a part that can scroll still keeps the wheel.
- [ ] The B1 check of T-034 still passes: outlines, bars, the card and the quick chat move with the window scroll in the same painted frame.
- [ ] Tests in `npm run check`, offline.

## Notes

### What changed

### Tests

### Rough edges
