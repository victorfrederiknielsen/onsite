---
id: T-020
title: The panel's take bar switches between asks, and every take name says its ask where it matters
status: backlog
owner: unassigned
adr:
---

## Why

Found with T-017. The panel's take bar shows one ask's takes; the person reaches another ask's takes only through its frame on the page. The comment card says "on Take 2" without the ask.

## Owns

`packages/overlay`.

## Done when

- [ ] The take bar has a small control to move to the previous or next ask with open takes.
- [ ] A comment made on a take names its ask when more than one ask has takes: "on Take 2 · ask 3".
- [ ] Tests in `npm run check`, offline.

## Notes

### What changed

### Tests

### Rough edges
