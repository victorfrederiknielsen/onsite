---
id: T-038
title: A render never turns one button into another, so Send never becomes Stop under the focus
status: done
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

- [x] Each icon button has a key that names what it does, so Send, Queue and Stop are different nodes. A button that changes what it does is a new node and does not keep the focus by accident.
- [x] After Send (keyboard or mouse), the focus goes where it went before T-031 (the new Queue button), or to the textarea. One more Enter or Space never stops the run.
- [x] When a queued ask starts, the focus does not land on Stop.
- [x] Other sibling lists that share a first class without a key are checked, and get keys where a node can change its meaning (for example the take bar's buttons and the menu's items).
- [x] A unit test for the morph of the tools row, and an e2e test in real Chrome: send with Enter, press Enter again, the run goes on.
- [x] Tests in `npm run check`, offline.

## Notes

### What changed

**Where the focus goes.** After Send, the focus goes to the new Queue button, as before T-031. Queue with no draft cannot act, so one more Enter or Space does nothing. When a render drops a focused control, the focus goes to its like (the element with the same `data-tip-key`), else to the textarea. Before, it fell out of the panel to the page. Queue and Send are likes: both send the draft. Stop has no like, so the focus never moves onto a Stop.

- `views.ts` `iconButton`: a new required `key` names what the button does, and its ask where it has one. It is the button's `data-key`. `data-tip-key` is now `like ?? key`, not the hook. Keys: `select`, `changes`, `close`, `back`, `menu`; in the composer `takes`, `pin`, `send`, `queue` (like `send`) and `stop-<run>`. Stop names its run: when a queued ask starts, Stop is a new node, and a focused Stop gives the focus to the textarea.
- The take bar: `ptag-<run>-<no>` on the tags, `orig-<run>` on [O] (its tip key was `porig`), `skip-<run>` and `keep-<run>` on ✕ and ✓. When the bar moves to another ask, ✓ does not keep the other ask's take. ‹ and › have the keys `prev` and `next`, not the ask's, so the focus stays on them while the bar moves.
- Other sibling lists that `views.ts` morphs: the composer's chips (`p-<stamp>`, `c-<comment>`), the thread's Cancel and "N steps" links (they share a place), the Changes view's groups, file cards, comment cards, their take buttons, both `.actions` rows and Add/Resolve, and the Export view's take picks, comment picks and its three buttons.
- `layer.ts`: the versions menu of the Alt view is patched from the last draw's menu, which may belong to another group. Its items have keys by take, and Original by its group.
- `overlay.ts` `renderMover` and `renderQuick`: the fallback to the textarea, when the dropped element was in the panel or the quick chat. The `data-tip-key` selector uses `CSS.escape`.
- `dom.ts` `twins(root)`: a check for tests. It lists sibling controls that share a tag and a first class and have no key, so a render can turn one into the other.

Checked, with no change needed:
- `frames.ts`: a frame's bar is not morphed. `keepCtl` (layer.ts) puts in new children at each draw, and `draw()` gives the focus back by `data-fkey`, which names the run (`keep:f:<run>`).
- `menu.ts`: `draw()` uses `replaceChildren` and gives the focus back by `data-mkey`, which names the item (`preset:<id>`, `delete:<id>`).
- `card.ts`: the card of a take's note is built again only when `cardKey` changes; otherwise `sync()` sets its values. Nothing is morphed.
- `question.ts`: `replaceChildren`, then the focus goes back by `data-fkey` or `data-mkey`.
- The layer's own drawings (outlines, comment pins, Alt labels) are matched by the layer's pool keys, not by `morphChildren`.

Probe results (`test/e2e/.tmp-t038/focus.probe.ts`, from the round-2 probes k1, k2, q2 and k5; before → after):

- K1, Tab to Send and Enter: focus on Stop, a second Enter stopped the run → focus on Queue, the run goes on.
- K2, a click on Send, then Space: focus on Stop, Space stopped the run → focus on Queue, the run goes on.
- Q2, Queue had the focus when the queued ask started: focus on Stop, Enter stopped the run → focus stays on Queue, the run goes on.
- K5, Enter on Stop: focus on Send → focus on the textarea.
- New, Stop had the focus when the run ended on its own and a queued ask started: focus would stay on the next run's Stop → focus on the textarea, and Enter types a new line.

**Running e2e from a worktree.** A worktree without its own `node_modules` resolves `@useonsite/vite/internal` and `@onsite/*` through the main checkout's `node_modules`, so Chrome runs the main checkout's overlay. Run `npm ci --offline` in the worktree first. The probe prints where `@onsite/overlay` resolves, from `packages/vite`, to confirm.

### Tests

- `packages/overlay/src/dom.test.ts` (3 new): the tools row with keys (Send → Stop and Queue are new nodes, Takes and Pin stay, the focus does not go to Stop); the same row without keys, which turns Send into Stop (the bug); `twins()`.
- `packages/overlay/dev/overlay.test.ts`, "a render never turns one button into another (T-038)" (4 new): after a click on Send, Stop and Queue are new nodes and the focus is on Queue, and pressing it again leaves the run going; Queue keeps the focus when a queued ask starts, and a focused Stop gives it to the textarea when the next queued ask starts; ✓ gives the focus to the textarea when the take bar moves to another ask; `twins()` finds nothing in the panel (thread with a take bar, chips and a queue; Changes with an open diff; Export), the quick chat while a run works, or the versions menu.
- `test/e2e/send-focus.test.ts` (new, real Chrome, FakeAgent with gates, 2 tests): Tab to Send, Enter, then Enter and Space: the focus is on Queue and the run goes on. A click on Send, then Space; a queued ask starts, then Enter: the focus is on Queue and no run stops.
- All three groups fail on the old keyless buttons (checked by taking the key off `iconButton`): the e2e test gets "Stop" where it expects "Queue".
- `npm run check`: 704 tests pass, 1 skipped (after the merge of T-037).

### Rough edges

- A removed chip, a resolved comment or a file that leaves the Changes list now gives the focus to the textarea. Before, the focus stayed on the next item's control by accident: a second Enter on Resolve resolved the next comment.
- After Stop, the focus goes to the textarea. Before T-031 it fell out to the page; with T-031 it went to Send.
- ✕ in the take bar keeps its node within one ask: a second Enter skips the next chosen take, as a second click does. Its label says which take ("Skip take 2").
- Two selected elements with one stamp give two chips with one key. `morphChildren` matches them in order, so this works, but the key does not tell them apart.
- `twins()` ships in the overlay bundle, though only tests call it (about 20 lines).
- The toast's pill from T-037 was not audited: it has one button, and T-037 owns it.
