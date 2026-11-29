---
id: T-019
title: Each ask can show one of its takes at the same time as the other asks
status: backlog
owner: unassigned
adr:
---

## Why

Found with the queue (T-016). The page shows one take in total: showing a take of one ask shows the original for every other ask. With two asks on different elements, the person wants to see both changes at once.

## Owns

`packages/core` (contracts through the lead), `packages/vite` (takes.ts), `packages/overlay`.

## Done when

- [ ] `shown` becomes one take per run. The plugin serves the shown takes of all runs together, in run order.
- [ ] When two shown takes change one file, the newer one wins for that file, and the older frame says which ask holds the file.
- [ ] Keep, skip and the Original toggle act per ask.
- [ ] An old log folds into the new shape.
- [ ] Tests in `npm run check`, offline.

## Notes

### What changed

### Tests

### Rough edges
