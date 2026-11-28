---

id: T-005
title: The overlay, the plugin, the core and the agent work together on the example app, with the fake agent and one real run
status: backlog
owner: the lead
adr: 0001
---

## Why

The bootstrap prompt's integration phase: the four streams (T-001 to T-004) built against fakes and contracts. This ticket wires them and proves the milestone flow.

## Done when

- [ ] Merge T-001 and T-002, then T-003, switching the plugin from the stand-in to the real core and agent. Then T-004, and turn on T-003's skipped e2e scripts.
- [ ] The milestone flow runs end to end in real Chrome with the fake agent: ask, stream, flash, switch, keep, skip, undo, crash recovery (kill the dev server mid-run and mid-keep, start it again), comments, changes, export.
- [ ] One real run on the example app with the real agent: screenshots and the cost in the notes.
- [ ] What the integration finds becomes new tickets.

## Notes
