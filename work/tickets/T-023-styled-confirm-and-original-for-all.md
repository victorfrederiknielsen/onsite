---
id: T-023
title: Showing a stale take asks in Onsite's own style, and one control shows the original for every ask
status: done
owner: agent (worktree-agent-acecdca1467bac3f6)
adr: 0002, 0005, 0006
---

## Why

Found with T-014 and T-019. Showing a stale take asks first with the browser's own confirm dialog, which blocks the page and does not look like Onsite. With many asks showing takes, nothing in the overlay shows the original for all of them at once. The route `POST show { take: "" }` still does.

## Owns

`packages/overlay`.

## Done when

- [x] The stale question is a small card in the overlay, with Show anyway and Cancel, and it works with the keyboard.
- [x] The menu or the panel has "Show the original everywhere", and one more press undoes it.
- [x] The hold-Alt version menu's Original hides every shown take of its group with one press.
- [x] Tests in `npm run check`, offline.

## Notes

### What changed

- **The question card** (`packages/overlay/src/question.ts`, new): a small card in the overlay's UI layer, above the panel, with the look of the other cards (`.question` in `styles.ts`, Graphite tokens, `os-pop` or `os-drop` in `MOTION.step`, no animation under reduced motion). It says "Take 2 was made on an older version of styles.css. Showing it may break the page." (`staleQuestion` in `words.ts`; `STALE_CONFIRM` is gone), with **Cancel** and **Show anyway** (primary). It is a `role="alertdialog"` named "Show a take made on older code?".
  - Place: next to the control that asked (below it, else above, as the quick chat sits, through `quickSpot`), or in the middle of the panel when that control is in the panel, else in the middle of the viewport. The control that asked is the one the person pressed or typed in last inside the shadow root; a press does not focus a button in every browser, so the focus is only the fallback. When a render replaces that control while the card is open, the card stays where it was.
  - Keys: the focus moves onto Show anyway. Escape cancels. Enter answers with the focused button only (Show anyway confirms, Cancel cancels); a held Enter does not answer. Tab and Shift+Tab move between the two buttons. A press outside the card cancels, and the page still gets that press.
  - Focus back: after the answer, the focus goes back to the control that asked. When a render has put a new element in its place, its `data-fkey` (take switch, frame bar) or `data-mkey` (menu) finds the new one.
  - `Overlay.askFirst` is now a method that returns a promise; `show` awaits it, and stops when another switch started meanwhile. No native dialog is left in the overlay.
- **Show the original everywhere** (`menu.ts`): an item in the menu on the Onsite button, after Export, while a take shows. Its hint counts the asks ("2 asks"). One press shows the original for every ask (`POST show { take: "" }`), and the overlay remembers what showed (`Overlay.beforeOriginal`). The menu stays open, and the same item becomes **Show the takes again**: one more press shows each ask's take again, with the take that showed last at the end, so the next ask builds on the same take as before. The memory goes when the person shows a take. A take that went stale meanwhile stays hidden, and the toast says why.
  - Why the menu and not the panel: the action is for the whole page, not for one ask. The panel's take bar shows one ask at a time, and the menu opens with the panel closed too. It also keeps this ticket out of `views.ts`, which T-022 edits.
- **The hold-Alt version menu's Original** (`layer.ts`): it hides every shown take of its group in one press (`Overlay.hideTakes`, new layer action `hideTakes`). When the group holds every shown take, that is one switch; else one switch per ask that shows a take of the group.
- **Icon**: `ICONS.original`, a sheet with a folded corner, for the menu item. "Show the takes again" uses `ICONS.undo`.
- **README**: the Compare section names "Show the original everywhere" and the Alt view's Original; the keyboard table lists it in the menu; the limits say how the stale question works and use the new item to start an ask from the disk.

### Tests

- `packages/overlay/src/question.test.ts` (new): where the card sits (below the control, above it near the bottom and inside the viewport, in the middle of the panel, in the middle of the viewport), and the card's style with a still fallback.
- `packages/overlay/dev/overlay.test.ts`, "a stale take": `window.confirm` now throws in every test of the group. The question is the card (no, then yes). A new test runs the card by keyboard: the focus on Show anyway, Escape cancels and gives the focus back to the take, Tab to Cancel and Enter cancels, a press outside cancels, Enter on Show anyway shows the take and the new take button gets the focus. Another test asks before the frame bar's Original goes back to a stale chosen take.
- `packages/overlay/dev/overlay.test.ts`, "two asks that show a take each": the Alt view's Original hides both asks' takes in one `POST show { take: "" }` and is then checked; `hideTakes` with a group that holds one ask's take hides that ask only.
- `packages/overlay/dev/menu.test.ts`, "Show the original everywhere": no item while no take shows; one press hides both asks, the menu stays open and the item becomes "Show the takes again", the next press brings back both takes with the same take shown last; the memory goes when the person shows a take; a take that went stale stays hidden with the toast.
- e2e `test/e2e/stale.test.ts`, real Chrome: after the take went stale, choosing it in the panel opens the card in the middle of the panel with the focus on Show anyway; Escape keeps the original and gives the focus back; Enter shows the take on the newer code; no native dialog opened, and the console has no error.
- e2e `test/e2e/showing.test.ts`, real Chrome: with two asks' takes shown, the menu's "Show the original everywhere" brings back both original texts, and "Show the takes again" brings back both takes.
- `npm run check`: 436 passed, 1 skipped, twice in a row before the last commit (about 12 s a run). Two earlier runs failed with time-outs only (3 and 8 tests, in `core`, `vite` and e2e too, at about 120 s a run instead of 11 s) while another worktree ran its own check at the same time. They passed alone, untouched.

### Rough edges

- "Show the takes again" and the Alt view's Original for part of the shown takes make one `POST show` per ask, so one HMR round per ask. One round would need a route that switches many runs at once: a contract change.
- The menu draws again only on its own state, as before. When a server state changes what shows while the menu is open (a run ends and shows its take 1), the item's label can be one state behind until the next press or the next open.
- The focus starts on Show anyway, the primary button, as the native dialog did. Showing a stale take is undone by Original, so the default is not risky; Cancel is one Tab away.
- A control without `data-fkey` or `data-mkey`, such as the Changes view's "Show Take 2" button, does not get the focus back when a render replaced it.
- The card is not modal: `aria-modal="false"`, and the page still works. Tab stays in the card, but a click elsewhere cancels it.
