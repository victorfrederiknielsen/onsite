---
id: T-021
title: An ask that waits in the queue can refine a take of a finished run
status: backlog
owner: unassigned
adr:
---

## Why

Found with the queue (T-016). An ask that waits always starts from the files on disk. If the person shows a take of a finished run and asks while another run works, they mean "build on this take", but the core drops the base.

## Owns

`packages/core`, `packages/overlay`.

## Done when

- [ ] An ask that waits keeps its base when the base is a take of a finished run, not of the working run.
- [ ] When it starts and the base is still open, it builds on it. When the base was kept meanwhile, it starts from the disk, which holds the take. When the base was skipped, the run fails with a plain reason.
- [ ] The composer says which take a queued ask builds on.
- [ ] Tests in `npm run check`, offline.

## Notes

### What changed

### Tests

### Rough edges
