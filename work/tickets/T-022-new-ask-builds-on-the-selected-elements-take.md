---
id: T-022
title: A new ask builds on the take that serves the selected element, not on the take shown last
status: done
owner: agent (worktree-agent-a93fd04fdaaf3fec5)
adr: 0007
---

## Why

Found with T-019. With two asks showing a take each, a new ask builds on the take shown last. If the person then asks about the first ask's element, the new take starts from the wrong take and covers the first ask's file.

## Owns

`packages/core`, `packages/overlay`.

## Done when

- [x] The overlay picks the base from the selected elements: the shown take that serves their files.
- [x] With elements of two asks selected, it builds on the newer one and says so in the composer.
- [x] The README's rough edge about the base goes.
- [x] Tests in `npm run check`, offline.

## Notes

The design is in ADR 0007.

### What changed

- **The rule.** A file's take is the newest shown take that holds it; a covered take serves nothing. A new ask builds on the take that serves the selected elements' files, the newest when they show takes of more than one ask. When no shown take holds those files, it builds on the take shown last, as before. A queued ask builds only on a finished run's take (T-021): the newest finished take that serves the selection. When only the working run or a waiting ask serves it, the ask starts from the disk, not from the take shown last.
- **Overlay:**
  - `base.ts` (new): `pickBase(thread, stamps)` returns the base and the number of asks whose shown takes serve the selection. `baseWords` gives the composer's words.
  - `overlay.ts`: `basePick()` reads the stamps of `pins`; `baseTake()` and so `ask()` use it.
  - `views.ts` `renderComposer`: the hint and the placeholder name the base, not the take shown last. With the selection across asks: "On Take 1 of ask 2, the newer ask"; queued: "⌘↵ to queue · it builds on Take 2 of ask 1".
- **Core** (`core.ts`): when an ask names no base, `submit` picks by the same rule from `context.selection`. A named base still wins. `servers(files)` gives the shown takes that serve files; a comment uses it too. I chose to pick in the core as well, so an overlay that sends no base gets the base that the composer named, and the core never falls back to an unrelated take for a queued ask. An overlay from before T-022 sends the take shown last as its base, so it keeps the old rule.
- **Contracts** (comments only): `AskRequest.base` and `ThreadState.shown` say the new default.
- **README**: "Ask again while the agent works", "Compare, keep or skip" and "Limits".
- **ADR 0007**, and a pointer to it in ADR 0006's consequences.

### Tests

- `overlay/src/base.test.ts` (new): the take that serves the element, not the take shown last; the newer ask's take with two asks selected; the take shown last when no shown take holds the file, with no selection and with an empty stamp; a covered take serves nothing; a file name with a colon; a queued ask: a finished take, none when only the working run serves the selection (also with a finished take shown last), the finished take when the selection spans both, none when the finished take is covered, and the fallback only to a finished take. `baseWords` for one ask and across asks.
- `overlay/dev/overlay.test.ts`, "a new ask (T-022)": the composer's hint and placeholder, and the base that `POST ask` names, for an element of ask 1, elements of both asks, an element that no take holds, and a queued ask.
- `core/src/showing.test.ts`, "a new ask while two asks show a take each (T-022)": the base in the log for an element of ask 1 (the new take holds the card and leaves the chart), both asks, no take, a named base, and a queued ask (finished take, the disk, and the finished take when the selection spans both).
- e2e `test/e2e/showing.test.ts`: a third ask on the first ask's heading shows "On Take 1 · ask 1", its edit finds the first ask's heading, and the second ask's button stays.
- The T-019 Alt view test now waits for its switch to end. Before, the switch went on after the test and rendered into a removed overlay, which failed a later test with an unhandled error.

### Rough edges

- With elements of two asks selected, the new take holds only the newer ask's change. If it changes a file of the older ask, it covers that ask's change. A base of every shown take needs a merge.
- The rule is written twice, in `overlay/src/base.ts` and `core/src/core.ts`: the overlay bundle imports only `contracts.ts` from the core. Change both together.
- An element whose own file no shown take holds, while its styles do, gets the take shown last. The stamp names only the JSX file, so the overlay cannot tell which take holds the element's styles.
- The composer reads the state that the overlay holds. If a switch lands between the render and the send, the overlay sends the base that it showed, and the core uses it.
