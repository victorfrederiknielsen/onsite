---
id: T-010
title: The hold-Alt labels never cover each other or the element they name
status: done
owner: agent
adr: 0001
---

## Why

Found in the T-005 real run. After two runs on the project cards (Take 1, then Takes 2 and 3 that refine it), holding Alt drew four labels. Three of them sat on the first card, stacked over its budget block: "ProjectCard.tsx · 2 versions", ".budget-primary · 2 versions", "ProjectCard.tsx · 4 versions". They hid the amounts they were about. See `11-hold-alt.png` in the T-005 shot folder.

Each group of takes puts its label on its own first element on screen. When several groups start in the same card, their labels pile up there.

## Owns

`packages/overlay/src/layer.ts`; `packages/vite/src/alt.ts` if the grouping changes.

## Done when

- [x] Labels that would overlap move apart (for example, along the outline's top edge, or onto the group's next element on screen).
- [x] A label never covers the text of the element it names; it sits outside the outline when there is room.
- [x] A real-Chrome test with three groups that start in one card checks that no two labels overlap.

## Notes

### What changed

- New pure helper `labelSpots` in `packages/overlay/src/frames.ts`, next to `barSpot` and `clearOf`. It takes, for each label, the outline of the group's first element on screen, the outlines of all the group's elements on screen, and the label's size. It returns one box per label.
- Each label tries spots in this order: above the outline, lined up with its right edge; above, lined up with its left edge; beside a label already placed on that row (it slides along the edge); the same below the outline; the outline's left and right sides; then rows further out. The inside of the outline, at the bottom edge, is the last spot.
- A spot that hits a label already placed is never used. Each other spot gets a cost: 1000 when it covers an element of its own group, 100 for each element of another group it covers, 20 for each element of another group that holds the label's element (a card around it), plus its distance from the outline. The cheapest spot wins. Every spot stays inside the viewport.
- `positionAlt` in `packages/overlay/src/layer.ts` now uses `labelSpots`. It reads the viewport without the scroll bar, as the frames do. The version menu still opens under its label. The grouping in `packages/vite/src/alt.ts` did not change.

### Tests

- `packages/overlay/src/frames.test.ts`: seven new unit tests for `labelSpots`. Three labels on one element do not overlap and stay off it. A label keeps off another group's element when a near spot is free. A label stays near its element inside a card that holds it. A label goes below when there is no room above, and inside only when nothing else fits. A label keeps off every element of its own group.
- `test/e2e/layout.test.ts`: a new real-Chrome test on the projects page. It answers `GET marks` with three groups that start in the first card (two on the budget block, one on its amounts). It holds Alt and checks that no two labels overlap and that no label covers its group's first element. The test fails with the old placement.
- `npm run check`: the type check and the lint pass; 360 tests pass, 1 is skipped, 1 fails. The failing test is the T-016 queue test in `test/e2e/frame.test.ts` ("expected 'Send' to be 'Queue'"). It fails on the base commit 801bf68 too, without this ticket's changes, and passes when its file runs alone. The overlay has not yet heard that the first run started when the test reads the button.

### Rough edges

- A label can sit over app content that no group outlines, such as the tags under the budget block, or the area left of a card. That content is not named by any label, so the placement allows it.
- With many groups on one small element and no free room, the fallback (`clearOf`) can still put a label over an outline. Labels still never overlap each other there.
- Labels do not keep clear of the panel. The panel is drawn above the page layer, so a label under it is hidden.
- The labels do not move onto the group's next element on screen. Sliding along the edge and going below were enough for the T-005 case.
- The real-Chrome test fakes `GET marks` with `page.route` rather than three real runs. The layout and the label placement are real; the grouping of takes is not under test here.
