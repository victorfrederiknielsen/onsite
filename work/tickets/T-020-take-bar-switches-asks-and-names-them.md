---
id: T-020
title: The panel's take bar switches between asks, and every take name says its ask where it matters
status: done
owner: lead
adr:
---

## Why

Found with T-017. The panel's take bar shows one ask's takes; the person reaches another ask's takes only through its frame on the page. The comment card says "on Take 2" without the ask.

## Owns

`packages/overlay`.

## Done when

- [x] The take bar has a small control to move to the previous or next ask with open takes.
- [x] A comment made on a take names its ask when more than one ask has takes: "on Take 2 · ask 3".
- [x] Tests in `npm run check`, offline.

## Notes

### What changed

- `overlay.ts`: `barAsk`, `takeRuns` and `stepAsk`. `takeRun` puts the ask the person moved the bar to first. A new shown take, from any place, clears it, so the bar follows the page again.
- `views.ts`: the take bar's ask label is "‹ Ask 2 ›" when more than one ask has open takes. The step wraps around. Moving the bar shows nothing new on the page; the ask's Original toggle shows that none of its takes shows.
- The comment card on the page (`layer.ts`) and the comment list in Changes name the take with its ask when the open and kept takes span more than one ask: "on Take 1 · ask 2" (`takeRef`).

### Tests

`dev/overlay.test.ts`, "the take bar": ‹ and › move and wrap, nothing switches on the page, a show from elsewhere brings the bar back; a comment on a take of ask 2 says "on Take 1 · ask 2".

### Rough edges

- The steps have no keyboard shortcut of their own; they are buttons in the tab order.
