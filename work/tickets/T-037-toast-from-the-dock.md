---
id: T-037
title: The dock morphs into the toast and folds back when it goes
status: done
owner: agent
adr:
---

## Why

The person: "The toast updates I think should come from the logo instead." They compared four versions in the mock `design/mocks/toast-from-logo.html` (artifact https://claude.ai/artifact/SqH4V8CPcBvgMQfwjc2CXA) and picked one: "The dock morphs into the toast for sure."

Today a toast slides up at the bottom centre (top centre when the dock sits at bottom centre), far from the dock. The person cannot tell that it comes from Onsite.

## Owns

`packages/overlay/src/` (overlay.ts `showToast` and the toast state, views.ts `renderToast` and `renderDock`, styles.ts, dock.ts for the direction, and their tests), `test/e2e/` for a new check, the README's toast lines.

## Done when

- [x] A toast grows out of the dock: the round dock stretches into a pill with the logo at the end that stays at the dock's place. The words and Undo fade in once the pill has room. When the toast goes, the words fade out and the pill folds back into the round dock. Timings as in the mock "Morph" at 1×: width 260 ms, words fade in 200 ms after 120 ms; out: words 100 ms, then width 220 ms; `EASE` from styles.ts.
- [x] The pill grows away from the nearest screen edge: to the left for a dock at the right, to the right for a dock at the left, and to the right for a dock at the top or bottom centre. It never leaves the viewport: at most the viewport's width less the edge gap, and a long message wraps to two lines (the pill grows taller, rounded) and then ends with "…". The full text stays in the toast for screen readers (`role="status"`).
- [x] The logo, its pulse while a run works, the badge and the dock's place do not move while the pill shows. The badge and the "⋯" beside the dock hide while the pill shows. The dock's tooltip does not show over the pill.
- [x] Undo on the pill works. A click on the pill's logo does what a click on the dock does. A drag on the dock first folds the pill at once.
- [x] A new toast while one shows changes the words in the pill (the pill grows or shrinks to the new width); it does not fold and grow again.
- [x] The toast lasts 4 s, as today. Hover or focus on the pill keeps it until the pointer or the focus leaves.
- [x] The panel can be open: the pill grows along the dock's row and does not cover the panel. Where the pill would cover the panel, it is capped at the panel's edge.
- [x] With the icon hidden (Settings), the toast shows as today at the bottom centre.
- [x] Reduced motion: the pill shows and goes with a fade, with no width change.
- [x] Unit tests for the pill's direction and width cap, and an e2e test in real Chrome that samples the dock's logo position on every frame through a toast (it must not move) and checks Undo.
- [x] Tests in `npm run check`, offline.

## Notes

### What changed

**The choice: the pill lies under the dock.** The mock hides the dock and draws a pill with a copy of the logo at the same place. I did it the other way: the pill is a new element under the dock, and it starts as the dock's own circle. While it shows, the dock only drops its circle (background, border and shadow). So the logo, its pulse, the badge and the dock's place cannot move: they are the same element as before. A click on the logo is a click on the dock, and the pill has no logo of its own, so T-039's animated mark shows at the pill's end with no change.

- `pill.ts` (new): `DockPill`. `sync()` takes the toast's words and returns the pill to draw before the dock in the mover; it is one element from the growth to the end of the fold (key `dockpill`). `place()` measures the words on one line, gets the box from `pillBox()`, and plays the motion with the Web Animations API: width 260 ms, the words fade in 200 ms after 120 ms; out, the words fade 100 ms, then the width folds 220 ms (all `EASE`). Words too long for the room wrap at the widest pill, to two lines at most with "…" (`-webkit-line-clamp`); the pill grows taller, centred on the dock. A new toast gives the same pill new words: it grows or shrinks from where it is, and the words fade in. Under reduced motion (`reducedMotion()`, which also sets `data-motion`) the pill fades in and out at its width. `drop()` takes it away at once. The pill's side sits from the dock's end (`right` for a pill that grows left), so a change of width moves only the far end.
- `dock.ts`: `pillSide()` and `pillBox()`. Right anchors grow left; left and centre anchors grow right. The width is at least the dock's and at most the room from the dock's end to the edge gap. The height is at least the dock's, centred on it, inside the viewport. The open panel above or below the dock limits the height; a panel on the dock's row limits the width at its edge.
- `overlay.ts`: `renderMover()` draws the pill under the dock. `place()` places it, with the open panel's box. `showToast()` keeps 4 s (`TOAST_MS`). The pointer on the pill or the dock, or the focus in the pill, keeps the toast; when they leave, it goes at the end of its time, and not sooner than 1 s from then (`holdToast()`). The pointer hold is one listener pair on the mover, so `renderDock` did not change. A drag of the dock, or a snap to another anchor, drops the pill at once; after the snap, a toast that still has time grows a pill at the new anchor. The tooltip never shows while the pill shows. With the icon hidden, the toast shows at the bottom centre as before. A pill that goes with the focus in it gives the focus to the dock. `MountOptions.toastMs` lets tests shorten the 4 s.
- `styles.ts`: the pill's look; `.mover[data-pill]` drops the dock's circle and hover scale, and hides the badge and the ⋯. The bottom-centre toast's rules are now `[data-toast] > .toast`, so they do not reach the words in the pill. `MOTION` has the pill's times. When the pill goes, the dock's circle comes back in the same frame, with no fade.
- `views.ts`: only the docstring of `renderToast()`: the same words go in the pill or at the bottom centre.
- README: a "Messages" section.

Probe in Chrome (1280 × 860, bottom right): the pill showed at 48 px in its first frame, reached 262 px 267 ms later; the words started to fade in about 130 ms after the growth started and were whole at 280 ms. The fold: words 0 after 100 ms, width back to 48 px 220 ms later, and the pill went with the dock's circle back in that frame. The logo stayed at x = 1219 on every frame. The first probe found a bug that the e2e test now checks: the words were measured before the pill's side was set, so their padding was missing and the last word was cut ("…it starts no").

**The e2e tests run this worktree's overlay.** The worktree had no `node_modules`, so Node resolved `@useonsite/vite/internal` and `@onsite/overlay` to the main checkout. `npm ci` in the worktree fixed that: `node_modules/@onsite/*` and `node_modules/@useonsite/vite` now link into the worktree's `packages/`. Checked with `import.meta.resolve` from `test/e2e` and `createRequire` from `packages/vite/src`.

### Tests

- `packages/overlay/src/dock.test.ts`: 4 new tests: the side for all six anchors and the dock's end that stays; the width cap in four viewports; the two-line height, centred and inside the viewport; never over the open panel (above, below, or on the dock's row).
- `packages/overlay/dev/overlay.test.ts`: a new group "the toast grows out of the dock (T-037)", 9 tests: the pill under the dock with the words and `role="status"`; right at a centre anchor; a click on the logo opens the panel and Undo on the pill calls undo; the fold and the dock's circle back; the pointer hold on the pill and the logo; the focus hold; no tooltip; a drag drops the pill and it grows again at bottom-left; the bottom-centre toast while the icon is hidden. The old test "slides a toast in once" now checks that a new toast keeps the same pill.
- `test/e2e/toast.test.ts` (new, real Chrome, 5 tests): a sampler reads the dock's logo and the pill on every frame. (1) The logo never moves (< 0.01 px) through the growth, the 4 s and the fold; the pill's right end stays at the dock's edge; the width grows, holds and folds; the words fit; the ⋯ stays hidden. (2) A comment's toast and then a keep's toast use one pill with no fold between, and the width changes; the badge hides; the pointer on the pill keeps it past 4 s; no tooltip or ⋯ over the logo; Undo on the pill undoes the keep on disk; a click on the logo opens the panel, and the pill does not cover it. (3) Reduced motion: one width from the first frame to the last, a fade in and out. (4) A long message at 390 px: two lines, "…", the full text in the toast. (5) A drag folds the pill in the next frame; at bottom-left it grows to the right.
- `npm run check`: 695 tests pass, 1 skipped.

### Rough edges

- When the dock snaps to another anchor (a drag, the panel moving off a target, the way back when the panel closes, Settings > Dock position), the pill goes at once and grows again at the new anchor when the snap ends. It does not glide with the dock.
- A toast held by the pointer or the focus goes 1 s after they leave, or at the end of its 4 s if that is later. The 1 s is my choice; the ticket only says "until the pointer or the focus leaves".
- The pointer resting on the dock keeps the toast too, because the logo is part of the pill. After a click on the dock, the toast stays until the pointer moves off it.
- After Undo on the pill, the pill folds while the server answers. The "Undone" words then take the same pill, which grows back from where the fold is. If the answer comes after the fold ends, a new pill grows.
- Under reduced motion, the dock keeps its circle until the pill has faded in (200 ms), so the circle's ring shows through the fading pill.
- While the pill shows, the ⋯ beside the dock hides also when the menu is open.
- At a right or left anchor, a long message can make the pill as wide as the viewport less the edge gaps (1232 px at 1280 px).
- The e2e test samples the logo while no run works. During a run the dock's mark keeps its pulse because the pill never touches it, but no test samples that.
- The pill measures its words when it lays out. If a font loads later, the width stays until the next layout (a new toast, a resize, the panel, or another anchor).
- In happy-dom every box is 0 px, so the unit tests check the structure and the e2e test checks the geometry.
- Under load, one full check failed in `steady-panel.test.ts`: the header moved 15.6 px on the first frames, the panel's own entrance still playing when the sampler started. No toast shows in that test. It passed 3 of 3 alone and in the next full checks.
