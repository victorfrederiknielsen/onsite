---
id: T-046
title: A list selection survives a typed filter, and Alt selects the item its hover box shows
status: doing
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

- [ ] A typed filter that narrows the list, removes the item and then clears brings the selection back on its item, with its quick chat and text; a second Alt-click on that item does not add a second selection.
- [ ] With two selections in one list, both come back after a filter that removes them and a clear.
- [ ] With Alt held and a still pointer, a DOM change that moves items moves the hover box to the item under the pointer, and the click selects what the box shows.
- [ ] In a list keyed by index, a page change or sort does not move the selection to another item: it hides until its own item shows again (its words and its neighbours' words decide).
- [ ] A list filtered to one other item does not take the selection.
- [ ] Every item of a 40-item list with a frame is outlined, or the choice and its cost are written in the ADR.
- [ ] Tests in `npm run check`, offline.

## Notes

### What changed

### Tests

### Rough edges
