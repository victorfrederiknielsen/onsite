---
id: T-046
title: A list selection survives a typed filter, and Alt selects the item its hover box shows
status: done
owner: agent
adr: 0015
---

## Why

The round-3 glitch hunt (2026-12-03, report https://claude.ai/artifact/QvMaTgUf7JHQxfuwxytdek) checked T-041 (ADR 0015). Lists keyed by id hold through sort, reverse, pages and renames, but:

- **D3-1 (medium, regression from T-041):** on `#/customers`, select "Okafor Legal LLP", type "make this bold" in the quick chat, type `o`, `k`, `a`, `x` in the filter (no rows), then clear it: the selection never comes back, and the quick chat stays hidden with its text. A second Alt-click on Okafor adds selection #2 beside the dead #1 (chips "1 · CustomerRow" and "2 · CustomerRow"); the ask carries one. With two selections in one list, a filter that keeps one and then removes both, then a clear: one comes back, the other never does, even after a reset. Cause: while the element shows, each placement overwrites the spot (overlay.ts:927), so it holds the narrowed list; `layer.ts:253` then refuses the full list on its count.
- **D3-6 (medium):** with Alt held and the pointer still over item C, the app adds an item at the top or sorts: the hover box stays on C (which moved away), and the click selects B (after the add) or M (after the sort). The hover is checked again only on a scroll (overlay.ts:780-792); a DOM change only schedules a placement (overlay.ts:731); the click selects `stamped(e.target)` (overlay.ts:853-854).
- **D3-2 (low):** in a list keyed by index, a page change or sort keeps the element, React changes its text, and the selection moves to another item (B → G, B → N); an ask then sends that item's HTML. A connected element always keeps its selection (overlay.ts:926-928). ADR 0015 says the selection stays on its own item through a sort.
- **D3-3 (low):** filter to "Item G" only (selected), then to "Item H" only, then clear: the selection moves to H and stays. `layer.ts:256` `if (spot.count === 1) return el;` treats a list of one as a single element.
- **Cap (low):** a frame on a list stamp outlines at most 30 items (`MAX_PER_MARK`, layer.ts:67): on a 40-item list, items 31–40 never get an outline. Decide: raise the cap with a cost check, or outline the ones in view.
- **D2-7 (low, still open):** a take that removes the selected element frames its neighbour. Needs a core change; not in this ticket.

Probes and data: `/private/tmp/claude-502/-Users-victornielsen-Documents-onsite/01e98fd7-9104-407b-ad38-1537f19378d7/scratchpad/qa3/d/probes/` (custfilter, relost, qalists with the `#/qa` test page `qa-page.tsx` copied into the app copy only, hovershift, cap).

## Owns

The selection parts of `packages/overlay/src/overlay.ts` (pins, the spot, `refindPins`, the Alt hover and click handlers), the finding parts of `layer.ts` (`foundAgain`, the spot check, `MAX_PER_MARK`), their tests, `test/e2e/lists.test.ts` and new checks, ADR 0015 (amend it). Do not change `placeQuick` or `positionCard` (T-044) or the ResizeObserver (T-048).

## Done when

- [x] A typed filter that narrows the list, removes the item and then clears brings the selection back on its item, with its quick chat and text; a second Alt-click on that item does not add a second selection.
- [x] With two selections in one list, both come back after a filter that removes them and a clear.
- [x] With Alt held and a still pointer, a DOM change that moves items moves the hover box to the item under the pointer, and the click selects what the box shows.
- [x] In a list keyed by index, a page change or sort does not move the selection to another item: it hides until its own item shows again (its words and its neighbours' words decide).
- [x] A list filtered to one other item does not take the selection.
- [x] Every item of a 40-item list with a frame is outlined, or the choice and its cost are written in the ADR.
- [x] Tests in `npm run check`, offline.

## Notes

### What changed

The rules are in ADR 0015's second amendment (list identity, T-046).

- **One spot for each length of the list (D3-1).** A selection's mark now holds `spots`: at most 8 `ListSpot`s, one for each length of its list (`keepSpot`, layer.ts). While the element shows its item, each placement replaces only the spot for the list's length now. `foundAgain` takes the spots and uses the one for the list's length now. So "oka", then "x", then a clear finds the full list's spot. Two selections in one list come back the same way.
- **An element that shows another item (D3-2).** `refindPins` compares the element's spot with its spot at the last placement (`otherItem`). The element shows another item when its own words and both neighbours' words changed and it is at the same place. An end of the list counts as changed, and digits do not count. Then the selection keeps a copy of the element with no children (`cloneNode(false)`), which is never on the page. So every existing "gone" path applies: the outline and the quick chat hide, an ask leaves it out, and the chip stays. `foundAgain` brings it back on its own item, also on the same element. This applies only to a selection whose stamp had more than one element (`PinMark.list`).
- **A list of one (D3-3).** `listSpot` keeps the own words of a list of one too. `foundAgain` finds a list item in a list of one only by its own words. Only a stamp that never had more than one element finds its one element on its own (D7). With no neighbours, an item's box climbed to the whole page. `ListSpot.depth` now keeps how many parents up the item's box is, and a list of one uses the depth of a longer list (`depthOf`).
- **The gone selection's item takes it back.** An Alt-click on an element with a gone selection's stamp and own words moves that selection there (`ownItem` in `togglePin`). It adds no second selection.
- **The hover under a still pointer (D3-6).** `rehover()` (taken out of `onScroll`) runs at each placement of the layer, in the `positioned` callback. A DOM change, a motion and a scroll all place the layer, so the hover box goes to the item under the pointer, and the click selects it.
- **Chips after a change.** When `refindPins` changes a selection, the overlay renders, not only draws, so each chip names its selection's element now.
- **The cap.** `MAX_PER_MARK` is 200 (before 30). `position()` reads every box before it writes any: one line before its loop. Before, each outline's read laid the page out again. The cost is in the ADR.
- D2-7 is not done (see Rough edges).

Functions that other tickets also touch:

- layer.ts `position()` (T-044): one line, a read of every drawn box before the loop that places them. Nothing else in it changed.
- overlay.ts: the `positioned` callback (render in place of draw on a change, then `rehover()`), and `onScroll` (its rAF body is now `rehover()`). `placeQuick`, the ResizeObserver and `listen()` did not change.

Probes of the round-3 hunt, before → after (load average 7 to 60):

- D3-1 (custfilter): typed `oka`, `x`, cleared: the selection gone for good (C5), and also after Fjord (C10) and Portland (C13) → back on Okafor with the quick chat and its text in C5, C7, C10 and C13. relost: a second Alt-click added #2 beside the gone #1 → the selection is back (R0), and the Alt-click leaves it out (R1).
- D3-1, two in one list (qalists L4): B and D, filter Open, then Late, then clear: B back, D gone for good → both back. After a rename and a reset in one render (L4.6): both stay.
- D3-6 (hovershift): add at top: the box on C, the click selected B → the box on B, the click selects B. Sort: the box on C, the click selected M → the box on M, the click selects M.
- D3-2 (qalists L7): key by index, next page: the selection moved to G; sort: moved to N → hidden on both; back on B when page 1 or the order is back (e2e test).
- D3-3 (qalists L8): filter "Item G", then "Item H": the selection moved to H and stayed after the clear → hidden on H, back on G after the clear.
- Cap (cap): 30 of 40 items framed, also after a sort and a clear → 40 of 40.
- Placement cost while a scroll places 30 times a second: 30 outlines before: 784 layouts a second, 19 ms of layout, 37 ms of script. 100 outlines after: 120 layouts, 6 ms, 37 ms. 200 outlines: 8 ms of layout, 62 ms of script. 500 outlines: 14 ms, 133 ms.

### Tests

- `test/e2e/lists.test.ts`: 6 new tests (15 in all). They add a list page at `#/t046` to the test's app copy only (`addList`, `src/pages/T046List.tsx`). The tests cover:
  - D3-1: a typed filter on the customers, with the quick chat, its text and the second Alt-click.
  - D3-1: two selections in one list.
  - D3-3: a list of one other item.
  - D3-2: a list keyed by index, after a page change and a sort.
  - D3-6: the hover and the click after an add at the top and a sort, with Alt held and a still pointer.
  - The cap: a frame on a 40-item list outlines 40.

  All 6 fail on the old `layer.ts` and `overlay.ts`, each at its own check.
- `packages/overlay/src/refind.test.ts`: 4 new tests: `keepSpot` (lengths, newest first, a new stamp, the cap of 8), the depth of a list of one, a list item in a list of one, and `otherItem` (next page, own write, an item added beside it, a moved element, the ends, digits). The single-element test now expects own words.
- `packages/overlay/dev/overlay.test.ts`: 5 new tests in "on a list": D3-1 with two selections and the second Alt-click, D3-3, D3-2 (hidden, the quick chat hides, a new selection on the element, back on page 1), a clock in every row, and the Alt-click that takes a gone selection back.
- `npm run check`, on the branch with main merged: 812 tests, 811 pass, 1 skipped. Under a load average of 37 to 80, other agents' runs and mine made `beforeAll` and `afterAll` hooks time out: frame, lists, reset-playground, showing, steady-panel, thread-view, working-logo and page-space. Each of those files passed when run again alone. A hook that times out leaves its `.tmp-app-*` copy behind, and the next lint fails until the copy is removed.

### Rough edges

- A take or a data change that rewrites the words of every item of a list in place, such as a new label in every row, hides a selection on that list while it shows. It comes back with the old words, such as on Alt+O to the original.
- In a list keyed by index, an item added or removed above the selection shifts every item's words: the selection hides until the list is as it was. A search of the whole list for the item's three words would find it; that is not done.
- Items that differ only in their digits, such as invoice numbers, are not told apart in a list keyed by index: the selection moves with the element, as before.
- A selection made while its list has one item has no depth from a longer list: its item is the element itself until the list grows.
- A list longer than 200 items is outlined up to its 200th item. `framesStale()` counts at most 200 too, so a filter that keeps more than 200 does not draw again.
- A selection that keeps changing lengths keeps the newest 8 spots; an older length is forgotten.
- The hover follows a CSS motion only at the placements that the layer makes for it (`follow`). In the hovershift probe, a 50 px height transition above the item did not move it out from under the pointer, so that case is not checked.
- The custfilter probe's step C11 never selects Tidewater: the quick chat covers the row below Okafor. qalists L4 and the e2e test cover two selections.
- D2-7 is still open: a take that removes the selected element frames its neighbour. It needs a core change.
