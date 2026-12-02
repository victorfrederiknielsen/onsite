---
id: T-037
title: The dock morphs into the toast and folds back when it goes
status: doing
owner: agent
adr:
---

## Why

The person: "The toast updates I think should come from the logo instead." They compared four versions in the mock `design/mocks/toast-from-logo.html` (artifact https://claude.ai/artifact/SqH4V8CPcBvgMQfwjc2CXA) and picked one: "The dock morphs into the toast for sure."

Today a toast slides up at the bottom centre (top centre when the dock sits at bottom centre), far from the dock. The person cannot tell that it comes from Onsite.

## Owns

`packages/overlay/src/` (overlay.ts `showToast` and the toast state, views.ts `renderToast` and `renderDock`, styles.ts, dock.ts for the direction, and their tests), `test/e2e/` for a new check, the README's toast lines.

## Done when

- [ ] A toast grows out of the dock: the round dock stretches into a pill with the logo at the end that stays at the dock's place. The words and Undo fade in once the pill has room. When the toast goes, the words fade out and the pill folds back into the round dock. Timings as in the mock "Morph" at 1×: width 260 ms, words fade in 200 ms after 120 ms; out: words 100 ms, then width 220 ms; `EASE` from styles.ts.
- [ ] The pill grows away from the nearest screen edge: to the left for a dock at the right, to the right for a dock at the left, and to the right for a dock at the top or bottom centre. It never leaves the viewport: at most the viewport's width less the edge gap, and a long message wraps to two lines (the pill grows taller, rounded) and then ends with "…". The full text stays in the toast for screen readers (`role="status"`).
- [ ] The logo, its pulse while a run works, the badge and the dock's place do not move while the pill shows. The badge and the "⋯" beside the dock hide while the pill shows. The dock's tooltip does not show over the pill.
- [ ] Undo on the pill works. A click on the pill's logo does what a click on the dock does. A drag on the dock first folds the pill at once.
- [ ] A new toast while one shows changes the words in the pill (the pill grows or shrinks to the new width); it does not fold and grow again.
- [ ] The toast lasts 4 s, as today. Hover or focus on the pill keeps it until the pointer or the focus leaves.
- [ ] The panel can be open: the pill grows along the dock's row and does not cover the panel. Where the pill would cover the panel, it is capped at the panel's edge.
- [ ] With the icon hidden (Settings), the toast shows as today at the bottom centre.
- [ ] Reduced motion: the pill shows and goes with a fade, with no width change.
- [ ] Unit tests for the pill's direction and width cap, and an e2e test in real Chrome that samples the dock's logo position on every frame through a toast (it must not move) and checks Undo.
- [ ] Tests in `npm run check`, offline.

## Notes

### What changed

### Tests

### Rough edges
