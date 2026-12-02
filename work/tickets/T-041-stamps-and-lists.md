---
id: T-041
title: Selections and frames on lists stay with their own item, and never leave outlines behind
status: done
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

- [x] Each selection maps to its own element: two selections never map to one; a selection whose element is not back stays gone (hidden, its chip kept) instead of taking another item. A selection re-found on a list takes the item at its own place only when the list has the same items around it, or it stays gone; say the rule in ADR 0015.
- [x] No outline is ever left behind: a pinned box key is unique per selection, and an e2e test runs the D2-1 steps and counts `.box.pinned` after each step.
- [x] A frame on a list stamp frames every element with the stamp after a filter, sort or reload of the list, in the frame the elements appear.
- [x] Alt keys reach a focused text field: no hover, no climb while typing. Alt over the page (no text field focused) still shows the hover at once.
- [x] The quick chat follows the selection that still has an element; a new selection shows it with the focus.
- [x] The bar of a gone frame hides when the page under it changes (a modal closes, the route changes).
- [x] Frames follow CSS keyframe animations of their elements' ancestors; following stops when only unrelated elements animate (no placing at 60 per second for an unrelated looping transition); a long transition is followed to its end.
- [x] Tests in `npm run check`, offline.

## Notes

### What changed

The rules are in ADR 0015's amendment (lists, T-041).

- **The selection holds its spot (D2-1, D2-2).** Each selection has a mark: a number, and a `ListSpot` (layer.ts, `listSpot`): its stamp, its place among the elements with that stamp, how many have it, and the words of the item before it, its own item and the item after it. An item's words are the text of the largest box around the element that holds no other element of the list, such as its table row. `refindPins()` brings the spot up to date at each placement while the element is on the page (a sort moves it), and finds a gone element again with `foundAgain(spot, host, taken)`: the same count, and the same words in its own item or in both items around it. One element with the stamp is found on its own, as before. `taken` holds the elements of the other selections, so two selections never map to one element. Else the selection stays gone: its outline hides, its chip stays.
- **One outline per selection (D2-1).** `LayerState.pins` carries each selection's number; the outline's key is `pin:<number>`, not the element. A draw removes the older drawing when two have one key. The old `idOf` and `stampPlace` went. `togglePin` finds a selection by its mark too: a chip drawn before its selection was found again holds the old element.
- **The quick chat (D2-5).** `quickEl()` is the first selected element that is on the page and laid out. `placeQuick` and the quick chat's page space use it, so a new selection shows the quick chat while the first one is gone, and the focus comes back with it. A placement after `destroy()` places nothing.
- **Frames on lists (D2-3).** A drawn frame keeps its selected stamps and how many elements had them. `framesStale()` also counts the elements with those stamps at each placement; a new count draws again in the same frame.
- **Alt in a text field (D2-4).** While an input, a textarea, a select or an editable element has the focus (`typing()`, in the app or the overlay), Alt does not call `hoverUnder()`, and `climb()` leaves ↑ and ↓ to the field, also with Alt. Over the page, Alt hovers at once, as before.
- **The gone bar (D2-8).** At each placement of a shown bar, `setGround` keeps the stamp of the nearest stamped element around its main element. `placeGone` keeps the open bar of a gone frame only while an element with that stamp is on the page (`grounded`), besides the address rule. Where it sits did not change.
- **What the layer follows (D2-9, D2-10, D2-11).** `listen()` also passes `animationstart`, `animationend` and `animationcancel` to `follow()`. `follow()` follows a motion only when `moves()` says it can move a drawing: its element is drawn on, holds a drawn element, or holds an element with the stamp of a gone drawing or of a gone frame's marks (the drawer brings them back). Elsewhere, only a motion of a layout property counts (`shiftsLayout`: not transform, opacity, colours and the like). `timeLeft()` follows each transition or animation to its end, with no 3 s cap; an endless animation counts one round. Any end or cancel still places once.
- D2-7 is not done (see Rough edges).

Functions that other tickets also touch, each changed a little:

- overlay.ts: the quick chat's page space takes `() => this.quickEl()` in place of `() => this.pins[0]` (T-040's page-space placement of the quick chat: one arrow). `listen()`: the event list only. `onKey`'s Alt branch: one line.
- layer.ts: `draw()` (the pool loop and the pins), `drawFrames` (two fields in `frames.push`, T-031), `positionFrames` (the `lastAt` line also calls `setGround`, T-040), `placeGone` (only its `stay` condition, T-040), `dropCtls`.

Probes of the round-2 hunt, before → after, in this worktree under a load average of 15 to 50. The `.cbars` rows of `repdup` are gone from the example app; `repdup2` runs the same steps on the Reports breakdown rows (`table.breakdown tbody tr`). `misc` looks for `.callout` in place of the gone `.overdue`.

- D2-1 (repdup2): `.box.pinned` in the DOM after a one-customer filter and three Alt hovers: 17 → 2 (both hidden). After both chips are left out and the page changes: 16 → 0.
- D2-2 (lists): Okafor selected, filter "Portland": the outline on Harbor & Pine, and still there after the filter clears → hidden, quick chat hidden; back on Okafor when the filter clears. Fjord the same.
- D2-3 (grow): Overdue → All: 3 of 24 badges framed, 0 draws in 1.2 s → 24 of 24 in the first sample, 1 draw. Paid → All: 17 → 24.
- D2-4 (altkeys): the app's field: the hover showed on Alt and Alt+↑/↓ never reached the field → no hover, both keys reach it. The quick chat: Alt+↑ climbed the hover → no hover, the caret moved.
- D2-5 (quickgone): after an Alt-click on the heading: quick chat hidden, focus on the body → shown, focus in its text, the typing lands there.
- D2-8 (gone, C): after the modal closed, the bar stayed at 428,206 → hidden.
- D2-9 (gone, D): the drawer opens again: the frame 3 to 20.4 px off for 330 ms → 0 px (one first frame with no box).
- D2-10 (cpu): an unrelated looping transition: 67.3 → 6 placements a second on the dashboard, 66.7 → 6 on the invoices with 24 frames (script 70 → 3 ms a second).
- D2-11 (misc): a 6 s transition: up to 19.3 px off from 3 s on → at most 0.1 px all the way.
- D10 still holds (gone A0, gone2 A0): a take that removes the selected link keeps its open bar.

### Tests

- `test/e2e/lists.test.ts` (new, 9 tests, real Chrome): D2-1 counts `.box.pinned` after each step (two rows, a one-customer filter, three Alt hovers, every customer again, both left out, another page); D2-2 the selection stays gone during a filter and comes back on its own row; D2-5 the quick chat and its focus with a new selection; D2-4 Alt and Alt+↑/↓ in the app's field and in the quick chat, and the hover at once over the page; D2-3 every badge framed in each painted frame after Overdue → All (a ResizeObserver reads each frame just before its paint); D2-8 the open bar hides when its modal closes and comes back with it; D2-9 the outline moves with the drawer's keyframe animation; D2-10 fewer than 25 placements a second while a transition loops elsewhere (the cpu probe measured 6); D2-11 a 4 s transition followed to its end. All 9 fail on the old `layer.ts` and `overlay.ts`.
- `packages/overlay/src/refind.test.ts`: `listSpot` and `foundAgain` (9 tests): React's replacement, a write that changes the item's words, shorter, longer and other lists, rows that tell badges apart, `taken`, one element, no stamp, the overlay's host.
- `packages/overlay/dev/overlay.test.ts`: on a list, two selections never share one element and stay gone, with one outline each over five draws, until their list is back; a sort and an other list with as many rows; the quick chat follows the selection that has an element. The arrows stay with a text field also with Alt, in the app and in the quick chat (the test "unless Alt is held" changed: D2-4 changes that rule).
- `npm run check`, on the branch with main (T-036) merged: 757 tests pass, 1 skipped. Under a load average of 50 to 76, earlier runs failed only on `beforeAll` and `afterAll` timeouts (placement, scroll, showing, steady-panel, recovery, lists) and on lint of a `.vite/deps_temp_*` folder left in a removed `.tmp-app-*`. Those files passed when run again.

### Rough edges

- **D2-7 is not done.** A take that removes lines above or at the selected element moves the next element onto the selected stamp, and the frame outlines that neighbour (gone probe A0). A fix needs the stamps mapped through the take's edit, which the core knows; that is outside this ticket's files.
- A take that changes the words of every item of a list, and makes React put new elements in their place, leaves a selection on that list gone. So does a list that gained or lost an item while the selection was gone. The person selects the item again.
- A take that removes the selected element together with its nearest stamped parent hides the open bar until an element is back. The ground is a stamp: a modal that another modal of the same component replaces keeps the bar.
- A looping motion of a layout property elsewhere, such as a height, still makes the layer place on every frame. An endless animation of a drawn element is followed for one round only.
- Each placement runs one query for each selection (its spot) and one for each frame with selected elements.
- While the first selected element is gone, the quick chat sits beside the next one on the page, and goes back when the first returns.
- views.ts (T-043's file) keys the chips of two selections on one list stamp both `p-<stamp>`. Morph keeps them in order, so they work; a key by selection number would be cleaner.
- The probes: `repdup` looks for `.cbars` rows, from a component that is no longer in the example app; `repdup2` runs the same steps on the Reports breakdown. Under load, Vite can write `.vite/deps_temp_*` into a `.tmp-app-*` folder after the test removed it; the next lint fails until the folder goes (as T-033 noted).
