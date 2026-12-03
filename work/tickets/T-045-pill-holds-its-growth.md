---
id: T-045
title: The toast's pill finishes its growth and keeps off the card, the quick chat and the selection
status: doing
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

- [ ] A layout change during the growth (the panel opens or closes, the window resizes) aims the running animation at the new box: the pill never changes width by more than one frame's growth, and the words never jump from 0 to 1.
- [ ] The pill keeps off the card, the quick chat and the selected element when a spot or a shorter width exists (wrap, or grow the other way); when none exists it keeps its place and shows over them, as now.
- [ ] A centre anchor grows to the side with more room, so a short message fits on one line at 390 px.
- [ ] Reduced motion still only fades.
- [ ] Tests in `npm run check`, offline.

## Notes

### What changed

### Tests

### Rough edges
