---
id: T-022
title: A new ask builds on the take that serves the selected element, not on the take shown last
status: backlog
owner: unassigned
adr:
---

## Why

Found with T-019. With two asks showing a take each, a new ask builds on the take shown last. If the person then asks about the first ask's element, the new take starts from the wrong take and covers the first ask's file.

## Owns

`packages/core`, `packages/overlay`.

## Done when

- [ ] The overlay picks the base from the selected elements: the shown take that serves their files.
- [ ] With elements of two asks selected, it builds on the newer one and says so in the composer.
- [ ] The README's rough edge about the base goes.
- [ ] Tests in `npm run check`, offline.

## Notes

### What changed

### Tests

### Rough edges
