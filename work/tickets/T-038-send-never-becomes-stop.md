---
id: T-038
title: A render never turns one button into another, so Send never becomes Stop under the focus
status: doing
owner: agent
adr:
---

## Why

The round-2 glitch hunt (2026-12-02, finding C2-1, high) found a T-031 regression. After Send, the focus sits on Stop, with the Stop tooltip. One more Enter or Space stops the run: 3 of 3 tries (keyboard, mouse and Space, a queued ask). When a queued ask starts, the focus also moves from Queue to Stop.

Cause: every icon button's first class is `ib`, with no key (views.ts `iconButton`, ~932). `same()` (dom.ts ~83) matches elements by tag, key and first class, so `morphChildren` turns the old Send node into the new Stop node in the composer's tools row (`takes, pin, stop, send`, views.ts ~1105). `renderMover` keeps the focus because the focused element stayed (overlay.ts ~2279). Before T-031, `data-tip-key` put the focus back on the new Queue button.

The same risk holds for any list of siblings that share a first class and have no key.

## Owns

`packages/overlay/src/` (dom.ts, views.ts, overlay.ts and their tests), `test/e2e/` for a new check.

## Done when

- [ ] Each icon button has a key that names what it does, so Send, Queue and Stop are different nodes. A button that changes what it does is a new node and does not keep the focus by accident.
- [ ] After Send (keyboard or mouse), the focus goes where it went before T-031 (the new Queue button), or to the textarea. One more Enter or Space never stops the run.
- [ ] When a queued ask starts, the focus does not land on Stop.
- [ ] Other sibling lists that share a first class without a key are checked, and get keys where a node can change its meaning (for example the take bar's buttons and the menu's items).
- [ ] A unit test for the morph of the tools row, and an e2e test in real Chrome: send with Enter, press Enter again, the run goes on.
- [ ] Tests in `npm run check`, offline.

## Notes

### What changed

### Tests

### Rough edges
