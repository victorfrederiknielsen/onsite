---
id: T-021
title: An ask that waits in the queue can refine a take of a finished run
status: done
owner: lead
adr:
---

## Why

Found with the queue (T-016). An ask that waits always starts from the files on disk. If the person shows a take of a finished run and asks while another run works, they mean "build on this take", but the core drops the base.

## Owns

`packages/core`, `packages/overlay`.

## Done when

- [x] An ask that waits keeps its base when the base is a take of a finished run, not of the working run.
- [x] (Changed) When it starts, the base is still open, it builds on it. When the base was kept meanwhile, it starts from the disk, which holds the take. When the base was skipped, the run fails with a plain reason.
- [x] The composer says which take a queued ask builds on.
- [x] Tests in `npm run check`, offline.

## Notes

### What changed

- Core: an ask that waits keeps its base (the named take, else the shown take) when that take is open and its run is neither the working run nor a waiting ask. Else it starts from the disk, as before.
- To keep the base valid, the core refuses a keep or a skip of a take that the working run or a waiting ask builds on: "an ask in the queue builds on this take; keep it after it starts, or cancel it". So the base is always open when the ask starts, and the log's `asked.base` stays true. This replaces the plan's "kept meanwhile" and "skipped meanwhile" cases: they cannot happen.
- The same guard now covers a plain refine: while a run builds on a take, that take cannot be kept or skipped.
- Overlay: `baseTake()` sends the base with a queued ask by the same rule. The composer says "⌘↵ to queue · it builds on Take 1".

### Tests

- `core.test.ts`: a queued refine builds on a finished run's take, which stays open until the refine ends; a base of a run that is not done is dropped.
- `dev/overlay.test.ts`: the composer names the take a queued ask builds on, and not the working run's take.

### Rough edges

- A base that goes stale (T-014) while the ask waits still serves as the base; the new take is then stale too.
