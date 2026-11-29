---
id: T-016
title: An ask sent while a run works waits in a first-in, first-out queue
status: next
owner: unassigned
adr:
---

## Why

The person, 2026-11-29: "Imagine I select a card, ask for some change, then before that is done, I select a graph and ask something else." Then: "Queue is okay for now, parallel is future, FIFO". The design is in the artifact "Onsite quick chat". Today `POST ask` fails with `busy` while a run works, and keep, skip and undo are refused too.

## Owns

`packages/core` (through the lead for `contracts.ts`), `packages/vite`, `packages/overlay`, `test/e2e`.

## Done when

- [ ] One run works at a time. An ask sent while a run works joins the queue, up to 3, first in, first out.
- [ ] The ask is fixed when it is sent: message, selection, page context, take count.
- [ ] A queued element shows a faint dashed frame and a "Queued · next" tag with × to cancel. The thread lists it with Cancel.
- [ ] When a run ends (done, failed or stopped), the next queued run starts from the files on disk at that moment.
- [ ] While a run works, the takes of other runs can be switched, kept and skipped. Keep waits only for a file that the working run read or wrote.
- [ ] The quick chat and the panel say that the ask will wait, and the button reads Queue.
- [ ] The dock shows how many runs work and wait.
- [ ] A restart keeps the queue, or fails the queued asks with a plain reason.
- [ ] Tests in `npm run check`, offline.

## Notes

Contracts: `ThreadState.queue: RunId[]`, a log entry `queued`, a route `POST cancel`. Showing one take per run at once (`shown` as one take per run) is a separate step; until then, showing a take of one run shows the original for the others.

### What changed

### Tests

### Rough edges
