---
id: T-016
title: An ask sent while a run works waits in a first-in, first-out queue
status: done
owner: lead
adr:
---

## Why

The person, 2026-11-29: "Imagine I select a card, ask for some change, then before that is done, I select a graph and ask something else." Then: "Queue is okay for now, parallel is future, FIFO". The design is in the artifact "Onsite quick chat". Today `POST ask` fails with `busy` while a run works, and keep, skip and undo are refused too.

## Owns

`packages/core` (through the lead for `contracts.ts`), `packages/vite`, `packages/overlay`, `test/e2e`.

## Done when

- [x] One run works at a time. An ask sent while a run works joins the queue, up to 3, first in, first out.
- [x] The ask is fixed when it is sent: message, selection, page context, take count.
- [x] A queued element shows a faint dashed frame and a "Queued · next" tag with × to cancel. The thread lists it with Cancel.
- [x] When a run ends (done, failed or stopped), the next queued run starts from the files on disk at that moment.
- [x] While a run works, the takes of other runs can be switched, kept and skipped. Keep waits only for a file that the working run read or wrote.
- [x] The quick chat and the panel say that the ask will wait, and the button reads Queue.
- [x] The dock shows how many runs work and wait.
- [x] A restart keeps the queue, or fails the queued asks with a plain reason.
- [x] Tests in `npm run check`, offline.

## Notes

Planned contracts: `ThreadState.queue: RunId[]` and a route `POST cancel`. No new log entry was needed: a waiting ask is an `asked` entry with no outcome, and the core holds the queue in memory. Showing one take per run at once (`shown` as one take per run) is a separate step; until then, showing a take of one run shows the original for the others.

### What changed

- Contracts: `MAX_QUEUE` (3), `ThreadState.queue`, `AskResponse.queued`, `POST cancel` and the error `not_queued`.
- Core: an ask while a run works logs `asked` and waits in memory. `finish` starts the next one. `cancel` fails a waiting ask with `CANCELED_REASON`. `close` fails the waiting asks with `CLOSED_REASON`; after a crash, recovery fails them with `STOPPED_REASON`. Keep, skip and undo no longer refuse every change while a run works: they refuse a take of the working run, and a file that the working run has read or written. A keep no longer sets the working run's takes aside.
- Fold: `state(live, queue)`. The running run is the newest open run that does not wait.
- Plugin: the `POST cancel` route.
- Overlay: the composer shows Stop and Queue while a run works. A waiting ask's element gets a still dashed frame and a "Queued · next" tag with ×. The thread shows the place and Cancel. The dock's badge counts the runs that work and wait. The fake server queues too.

### Tests

- `core.test.ts`, "the queue": first in, first out with no base; a full queue; cancel; keep of a free file while a run works and a refused keep of a used file; a refused keep or skip of the working run's take; close fails the waiting asks.
- `frames.test.ts`: queued frames and `barRun` with waiting asks.
- `dev/overlay.test.ts`, "the queue": Queue from the quick chat, the queued frame and tag, the next run starts; cancel from the tag and from the thread.
- e2e `frame.test.ts`: a second ask from the quick chat waits with a dashed frame, then runs and writes on its own, with no layout change.

### Rough edges

- An ask that waits never refines a take: it starts from the disk. To refine a take, ask when no run works.
- One take shows at a time across runs. Showing a take of one run shows the original for the others. One take per run at once is a later step.
- Parallel runs are future work, as the person said.
