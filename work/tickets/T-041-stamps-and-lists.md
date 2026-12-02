---
id: T-041
title: Selections and frames on lists stay with their own item, and never leave outlines behind
status: next
owner: agent
adr: 0015
---

## Why

The round-2 glitch hunt (2026-12-02, report https://claude.ai/artifact/BBJrPhe2tatTan7idWjob4) checked T-033 (frames and the selection follow the stamp, ADR 0015). Frames come back after Back and a filter, but lists, where many elements share one stamp, go wrong:

- **D2-1 (high):** two selections found again as one element leak a stale outline on every draw. After a Customer filter on Reports and a few Alt hovers: 18–27 `.box.pinned` in the DOM; 16 stay over the next page after the chips are removed. Causes: `refindPins` checks duplicates against the old list (overlay.ts:803); `foundAgain` falls back to `all[0]` (layer.ts:161); a pinned box is keyed by element (layer.ts:424), so `draw()`'s pool (layer.ts:403) never pools or removes the earlier box of a duplicated key.
- **D2-2 (medium):** the selection jumps to a different row when its row leaves (Customers: Okafor → Harbor & Pine after a filter, and stays there). `foundAgain` takes any element with the stamp; the stored place is never updated while the element stays.
- **D2-3 (medium):** a frame on a list stamp misses items that come back: Invoices, ask on a status badge (24 framed), filter Overdue then All → 3 of 24 framed, the bar on another row, 0 draws in 1.2 s. `framesStale()` (layer.ts:1203) notices only elements that left, not new ones with the stamp.
- **D2-4 (medium, a D11 regression):** Alt takes Alt+Up/Down from text fields (the app's inputs and the quick chat), and flashes the hover box during every Alt shortcut. `hoverUnder()` runs on every Alt keydown with no typing check (overlay.ts:910); `climb()` (overlay.ts:700, 927) then takes the arrows.
- **D2-5 (medium):** once the first selected element is gone, the quick chat stays hidden even after a new selection, and the focus falls to the page: `placeQuick` uses `this.pins[0]` (overlay.ts:823).
- **D2-8 (low):** the bar of a gone frame floats over the page after a modal closes (follows the address rule of ADR 0015).
- **D2-7 (low, from before):** a take that removes lines frames the neighbour element that now has the selected stamp (layer.ts:502).
- **D2-9 (low):** frames do not follow CSS keyframe animations (only transitions, overlay.ts:635-636): 24 px off for 230 ms on the board's drawer.
- **D2-10 (low, CPU):** any looping transition anywhere makes the layer place 66 times per second (`follow()`, layer.ts:1327).
- **D2-11 (low):** transitions longer than 3 s are followed for 3 s only (`FOLLOW_MAX`, layer.ts:1444).

Probes and data: `/private/tmp/claude-502/-Users-victornielsen-Documents-onsite/01e98fd7-9104-407b-ad38-1537f19378d7/scratchpad/qa2/d/probes/` (repdup, lists, grow, altkeys, quickgone, gone, gone2, cpu, misc).

## Owns

`packages/overlay/src/` (overlay.ts selection, `refindPins`, `placeQuick`, Alt keys, `listen()` triggers; layer.ts `foundAgain`, `framesStale`, `follow`, the pinned boxes; and their tests), `test/e2e/` for new checks, ADR 0015 (amend it).

## Done when

- [ ] Each selection maps to its own element: two selections never map to one; a selection whose element is not back stays gone (hidden, its chip kept) instead of taking another item. A selection re-found on a list takes the item at its own place only when the list has the same items around it, or it stays gone; say the rule in ADR 0015.
- [ ] No outline is ever left behind: a pinned box key is unique per selection, and an e2e test runs the D2-1 steps and counts `.box.pinned` after each step.
- [ ] A frame on a list stamp frames every element with the stamp after a filter, sort or reload of the list, in the frame the elements appear.
- [ ] Alt keys reach a focused text field: no hover, no climb while typing. Alt over the page (no text field focused) still shows the hover at once.
- [ ] The quick chat follows the selection that still has an element; a new selection shows it with the focus.
- [ ] The bar of a gone frame hides when the page under it changes (a modal closes, the route changes).
- [ ] Frames follow CSS keyframe animations of their elements' ancestors; following stops when only unrelated elements animate (no placing at 60 per second for an unrelated looping transition); a long transition is followed to its end.
- [ ] Tests in `npm run check`, offline.

## Notes

### What changed

### Tests

### Rough edges
