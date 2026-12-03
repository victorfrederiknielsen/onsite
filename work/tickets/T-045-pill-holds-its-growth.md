---
id: T-045
title: The toast's pill finishes its growth and keeps off the card, the quick chat and the selection
status: done
owner: agent
adr:
---

## Why

The round-3 glitch hunt (2026-12-03, report https://claude.ai/artifact/QvMaTgUf7JHQxfuwxytdek) checked T-037's pill (the dock morphs into the toast). It holds at all six anchors, but:

- **C3-1 (medium):** open the panel while the pill grows and it jumps to full size, its words at full opacity in one frame. Opened 60 ms in: 156 → 266 px in one frame; 20 ms in: no growth at all; 120 ms in: the words go 0 → 1 in one frame. Cause: `place()` (pill.ts:117-122) sees a new layout key (the panel's box), calls `stop()`, which cancels the running animations, and `play` is already empty. The same path probably runs when the panel closes or the window resizes mid-growth.
- **A3-3 and C3-3 (medium):** the pill covers other parts for 4 s or longer (while hovered). At 1000 × 620 with a card near the bottom right, it lies on the card's refine field and Send (151 × 39 px). At the top-left or top-right anchor, a long message (1213 × 48 px) covers the selected search field, its outline and the top 8 px of the quick chat. `pillBox()` (dock.ts:166-186) avoids only the panel.
- **C3-8 (low):** at a centre anchor in a 390 px window, "Could not pin: the element moved" wraps to two lines with an ellipsis although 147 px are free on the left: `pillSide()` (dock.ts:145) always grows centre anchors to the right.

Probes and data: `/private/tmp/claude-502/-Users-victornielsen-Documents-onsite/01e98fd7-9104-407b-ad38-1537f19378d7/scratchpad/qa3/c/probes/` (toast-dyn, the P1 panel-mid-growth probe, cv, ta) and `qa3/a/probes/` (qt, ql).

## Owns

`packages/overlay/src/pill.ts`, `dock.ts` (`pillSide`, `pillBox`), the toast parts of `overlay.ts` (`holdToast`, the code that shows the pill), the pill's styles in `styles.ts`, their tests, `test/e2e/toast.test.ts` and new checks. Read the card's, the quick chat's and the selection's boxes through existing getters on the layer; do not change their placement (T-044 owns it).

## Done when

- [x] A layout change during the growth (the panel opens or closes, the window resizes) aims the running animation at the new box: the pill never changes width by more than one frame's growth, and the words never jump from 0 to 1.
- [x] The pill keeps off the card, the quick chat and the selected element when a spot or a shorter width exists (wrap, or grow the other way); when none exists it keeps its place and shows over them, as now.
- [ ] A centre anchor grows to the side with more room, so a short message fits on one line at 390 px. The first half is done. The second half cannot be done while the logo stays at the dock's place at the pill's end: see Rough edges.
- [x] Reduced motion still only fades.
- [x] Tests in `npm run check`, offline.

## Notes

### What changed

- **The growth goes on through a layout change** (pill.ts `place()`, new `move()`). Before, every new layout called `stop()`, which cancelled the growth and the words' fade, so the pill showed its end state in the next frame. Now a new layout with nothing new to play keeps the words' fade as it is. Only the box's motion (`boxAnim`) is cancelled, and a new one runs from where the box is now to the new box, for `MOTION.pillGrow`. With no motion in play, a resize still sets the box at once (the pill follows the window's edge). A change of the panel or of a part moves the box with the same motion. Under reduced motion the box never moves; the pill only fades, as before.
- **The pill keeps off other parts** (dock.ts `pillBox()`, pill.ts `choose()` and `fit()`). `pillBox()` takes the side and a list of parts. A part on the pill's row (with `PILL_GAP`, 8 px) and on its side of the dock's end stops the pill 8 px short of it. A part that reaches the dock leaves the pill the dock's size. The pill measures its words on each side that it can take (`pillSides()`: both for a centre dock, one for a dock at the side) and ranks them: one line, two whole lines, cut with "…" but at 200 px or wider (`MIN_WORDS`) or cut the same as with no parts, or cut narrower. It takes the best rank, then the widest pill, then the first side. When every side is cut narrower than 200 px, it lays out as if the parts were not there and shows over them, as before. A taller two-line pill is checked once more against the parts, because it can meet a part that the one-line pill missed.
- **A centre dock grows to the side where the words show best.** The side is chosen when the pill grows. After that the pill keeps its side until it goes, so new words or a new layout never make it jump across the dock.
- **The parts** (overlay.ts, new `placePill()`): the card of a take's note (`layer.cardBox()`), the quick chat (`quickNow()`) and each selected element (`pins`), widened by its outline (4 px) and its number (11 px more at the top-left corner). `place()` no longer lays out the pill. `render()` calls `placePill()` after `layer.draw()`, and the resize handler calls it after `layer.position()`, so the card's box is the one that shows. No placement code of the card, the quick chat or the selection changed. The pill's layout key now has the parts' boxes, rounded to whole pixels.

### Tests

- `packages/overlay/src/dock.test.ts`: a new group "the toast's pill keeps off other parts (T-045)", 4 tests: the sides per anchor and a centre pill grown to the left; a part on the row and side stops the pill at the gap, a part off the row or on the far side does not, and the nearest part wins; a two-line pill meets a part that a one-line pill misses; a part that reaches the dock leaves the dock's size, at all six anchors.
- `test/e2e/toast.test.ts`, 2 new tests in real Chrome:
  - The panel opens 30 ms into the growth, and in a second run the window gets narrow (1280 → 300 px) 40 ms in. A sampler reads every frame: no width step over 70 px, no rise of the words' opacity over 0.5, frames later than 25 ms not counted. The panel opened while the pill was still 20 px or more short of its width, and the words end at 1. Against the old code it fails: "width step at 67 ms: 114 px".
  - At the top-left anchor, the long message with the search field selected and the quick chat open: no overlap with the field, the selection's number or the quick chat; the pill starts at 24 px, the words wrap with "…" and are wider than 150 px. At the top-centre anchor with the "/" key in the search field selected: the pill grows to the left, on one line, with its right end at the dock's right edge, and covers neither the key nor the quick chat. Against the old code it fails: 11 592 px² over the selected field.
- `npm run check` (after the merge of main): 77 files, 802 tests passed, 1 skipped. Under a load average near 80 from other worktrees, two earlier full checks failed only in `beforeAll` hooks (HookTimeout, 10 s: 14 files, then layout, showing and steady-panel). Those three files passed alone, and the next full check passed. The harness leaves its `test/e2e/.tmp-app-*` copies behind when a hook times out, and biome then lints them; I deleted them.

**Probe numbers, before → after** (round-3 probes, 1280 × 860 unless named; "step" is the biggest width change from one frame to the next, "rise" the biggest rise of the words' opacity):

| Case | Before | After |
| --- | --- | --- |
| C3-1: the panel opens 20 ms into the growth | 48 → 274 px in one frame, words 0 → 1 | step 58 px, rise 0.29 |
| C3-1: the panel opens 60 ms in | 160 → 274 px, words 0 → 1 | step 59 px, rise 0.29 |
| C3-1: the panel opens 120 ms in | words 0 → 1 in one frame | step 59 px, rise 0.29 |
| The window resizes to 300 px 40 ms in | 48 → 252 px, words 0 → 1 | step 58 px, rise 0.29 |
| The panel closes 60 ms in | 198 → 274 px, words 0 → 1 | step 58 px, rise 0.29 |
| toast-dyn D2 (panel at 40 ms) | 97 → 237 px in one frame | 97 → 141 → 174 … 235 |
| C3-3: top-left, long message, field selected | pill 1213 × 48 over the field and 2880 px² of the quick chat | pill 255 × 54 at x 24, 0 over both |
| C3-3: top-right, same | pill 1213 × 48 over both | pill 556 × 54 at x 700, 0 over both |
| A3-3: card near the dock, 1100 × 700 and 1280 × 860 | — | 0 px² over the card (two whole lines at 1100) |
| A3-3: card near the dock, 1000 × 620 | 151 × 39 px over the card | the same: no spot (see Rough edges) |
| C3-8: centre, 390 px, "Could not pin: the element moved" | 195 × 54, two lines | the same (see Rough edges) |

toast-dyn D1, D3 to D6 and toast-anchors at 390 px gave the same numbers as before.

### Rough edges

- **C3-8 is not fixed.** At a centre anchor the dock sits in the middle, so both sides have the same room: 147 px for the words at 390 px. "Could not pin: the element moved" needs 226 px on one line. A pill to either side wraps it; only a pill that crosses the dock fits it, and then the logo is no longer at the pill's end, or it moves. T-037 says the logo stays at the dock's place at the pill's end, so I kept that. The pill does grow to the side with more room when a part takes room on one side. The lead decides whether a centre pill may cross the dock (for example the words on both sides of the logo, or the logo inside the pill).
- **A3-3 at 1000 × 620 shows over the card as before.** The card's lower 39 px lie on the dock's row and leave 123 px beside the dock: 74 px for words, which cut "Comment 1 pinned · it starts no run" to a few letters. The rule then shows the pill over the card. At 1100 × 700 and 1280 × 860 it keeps off. T-044 places the card; if the card keeps off the dock's row, this goes away.
- **A long message that keeps off a part ends with "…"** (C3-3: about a quarter of the text at the top-left). The whole text stays in the toast for screen readers, but a sighted person reads only the start. 200 px (`MIN_WORDS`) is my choice for the narrowest cut words worth showing; below it the pill covers the part instead.
- The pill lays out again on a render or a resize, not on a scroll. A scroll that moves a selected element under the pill leaves it there until the next render.
- The card can move in a later frame than the render (layer.ts draws some parts in `requestAnimationFrame`). The pill then lays out with the card's box from before until the next render.
- A layout change in the middle of the growth restarts the box's 260 ms from where it is, so a growth with a layout change takes up to 260 ms longer. A resize that fires on many frames keeps the box easing behind the window until the resize rests.
- When the panel opens 20 ms in, the pill can hold the dock's width for one more frame before it grows (toast-more P1 showed 48, 48, 104 px once).
