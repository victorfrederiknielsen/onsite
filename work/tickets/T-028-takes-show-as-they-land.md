---
id: T-028
title: Each take can be looked at, kept or skipped as soon as it is done, while the run works on the next
status: done
owner: agent (worktree-agent-a424dcf7695bbfd1c)
adr: 0011
---

## Why

The person, 2026-12-01: "We should not have to wait for all takes to finish before seeing them on screen." Today a run of three takes shows only a step tag on its frame until the whole run ends. The take bar, with the takes, Keep and Skip, comes only then. Take 1 already shows on the page from its first write, but you cannot switch, keep or skip until the end.

The data is there: the agent names its takes first, writes them one by one, and calls `take_note` when each take is done (T-024).

The design was made together in the artifact "Takes as they land" (https://claude.ai/artifact/95oaUMKRh2tMDDMYjjtoDJ, source `takes-as-they-land.html`, variant B). The person's rules from that session:
- "just do small tags [1] [2] ..."
- "skip and keep can just be icons", and "Don't like the buttons with bgs, just make them icons"
- "No reason to say 'original' when we're building/reading input", and "Maybe Original is just [O] like the takes"
- "Original should be togglable with kbd alt+O"
- "the spinner should not make the button larger"
- "buttons appearing/disappearing is bad"
- "The text updates from the agent will move things around too much, has to be on its own line. It's okay when we first ask the agent, but afterwards it's just kinda in the way"

## Owns

`packages/overlay` (frames.ts, layer.ts, overlay.ts, styles.ts, icons.ts, words.ts), `packages/core` (keep and skip during a run, readiness), `packages/agent` only if the prompt must say something new, `test/e2e`, `README.md`, `docs/adr/0011-*`.

## Done when

- [x] **One bar from the start.** A run's frame shows the same bar from the ask to the end: `[O] | [1] [2] [3]  ✕ ✓`. There is one tag per take that the ask asked for. The ask knows the count, so the tags are there before the agent names its takes. Nothing in the bar appears or goes away during the run; only the states change. The bar's width and the place of each tag and icon stay the same from the first step to the last. This bar replaces the work tag for the newest run. The fold tag, the queue tag and older bars keep working as today.
- [x] **Take tags.** Small square tags, all the same size, with only the number. Their states:
  - **Waiting:** dashed, off.
  - **Being written:** an orange outline, with a small spinner on the tag's top-right corner. The spinner never changes the tag's size.
  - **Ready:** solid, clickable.
  - **Shown:** filled, as the chosen take is today.
  - **Skipped or stopped:** stays in place, struck through, off.

  A tag's tooltip and aria-label give the take's name from the agent's "Take N: …" line, or the current step for the take being written.
- [x] **When a take is ready.** A take is ready when the agent calls `take_note` for it. At the end of the run, every take with writes counts as ready, so a missed note never hides a take. A take that becomes ready pulses once (no motion with reduced motion).
- [x] **The page stays on your choice.** Take 1 still shows from its first write, as today. Later takes never take over the page on their own. You switch by clicking a ready tag, or with ← and → on the bar, which skip takes that are not ready.
- [x] **[O] is the original,** a tag like the takes, before a thin divider. It is off and dashed until the first take is ready, and filled while the page shows the original. **⌥O** toggles it for the open bar's ask, anywhere on the page and in Onsite's composer. Match `e.code === "KeyO"`, so it works on every keyboard layout. In the app's own text fields (input, textarea, contenteditable outside Onsite), ⌥O types as usual. The plain O on a focused bar works as today.
- [x] **✕ Skip and ✓ Keep are plain icons** with no background in any state. A colour change shows hover and focus, with the focus ring for the keyboard. They are always there, and off until the shown take is ready.
  - **✓ during the run:** keeps the shown take and stops the run. Its tooltip says "Keep take N and stop the rest". The takes that did not finish show as stopped.
  - **✕ during the run:** skips only the shown take, and the run goes on. The page moves to the next ready take, or to the original. The agent can no longer write into a skipped take: such a write is refused with a clear tool error.
- [x] **The status line.** The agent's step ("Reading BudgetCard.tsx", "Writing take 1 · Card.tsx") shows on its own line, inside the bar's panel, until the first take is ready. Then the line goes, and the step lives in the spinning tag's tooltip.
  - The line is one line, and long text ends in "…".
  - The line never changes the bar's width.
  - The bar is anchored on the side next to the element, so the line comes and goes on the far side and the tag row never moves. Above the element, the line is on top; below it, the line is under the row.
- [x] Core: Keep of a ready take of the working run stops the run, then keeps the take. Skip of a ready take of the working run drops that take and lets the run go on. The rules of T-021 still hold for the files that a working run uses, apart from these two. Write ADR 0011 for this change to T-021.
- [x] README: the bar, ⌥O in the keyboard table, and keep or skip during a run.
- [x] Tests in `npm run check`, offline. Include an e2e test in real Chrome. With a FakeAgent script that pauses between takes, it checks the following at each stage:
  - the bar's width and each tag's place;
  - that take 1 can be shown and skipped while take 2 is written;
  - that ✓ during the run stops it.

## Notes

### What changed

- **Contracts** (`contracts.ts`): `Entry.count` on the person's entry of an ask of 2 or more takes, so the bar has its tags before any write. `ThreadState.live.labels`: the take names from the reply's "Take N: …" lines so far, so the tags have names while the run works. The doc of `TakeView.note` says that a note makes a take ready.
- **Core:** `takeReady` (`fold.ts`): a take of the working run is ready once noted; after the run, every take is. `keep` of a ready take of the working run stops the run, waits for its end, then keeps it; the queue holds (`holding`) until the keep is done, so the next ask reads the kept files. `skip` of a ready take of the working run skips it and the run goes on; when the page showed it, the run shows its next ready take (`nextReady`), else the original. A take that is not ready is still refused ("the agent still writes this take"). The workspace takes a `skipped` check and refuses a write or a note into a skipped take with a `not_open` tool error (`skippedTake`). The core's check reads the log, so an undo of the skip opens the take again. ADR 0011.
- **Agent:** `FakeAgent` has a `{ gate }` step, `open(gate)` and `waitsAt(gate)`, so a test can pause a run between takes. The prompt needed no change: it already asks for the note after a take's writes.
- **Overlay:**
  - `frames.ts`: `TakeTag` and `takeTags` give one tag per take of the ask, with its state (wait, writing, ready, gone), its name, and why a gone tag is off. `isReady` is the core's rule again: the browser gets only the contracts. `renderFrameBar` is the new bar: an optional status line (`.fstat`), then the row `[O] | [1] [2] [3] ✕ ✓ | hide`. `barRun` gives the newest working run its bar. `barSpot` takes a preferred side. `actTake`, `anyReady` and `readyTakes` answer what ✕, ✓, Enter and ←/→ act on. `stepTag` says "Writing take 2 · Card.tsx".
  - `layer.ts`: the running run gets the bar, so the same element stays from the ask to the end (`keepCtl` swaps only its contents). The layer remembers each run's ready takes and when each became ready, and passes the time since then, so a new tag pulses once and a redraw does not restart the pulse (`pulses`). It remembers the side of each bar, so a bar below an element stays below when its status line goes. ←/→ pass over takes that are not ready; O and Enter wait for a ready take.
  - `overlay.ts`: ⌥O (`originalKey`, matched by `e.code === "KeyO"`) toggles the original for the open bar's ask, anywhere and in the composer, but not in the app's own text fields. `toggleOriginal` goes back to a ready take.
  - `styles.ts`: the bar is a column. `.ftag` is a 28 px square tag in five looks (waiting dashed, writing orange with `.spin` on its top-right corner, ready solid, shown filled, gone struck and dashed). `.fib` is a plain icon with no background. The status line has `width: 0; min-width: 100%; contain: inline-size`, so it never widens the bar, and it sits above the row only when the bar is above or inside the element. `MOTION.ready` is the 900 ms pulse. Reduced motion turns off the pulse and the transitions.
  - `words.ts`: `tagTip`, `originalTip`, `keepTip` ("Keep take N and stop the rest"), `skipTip`. `icons.ts`: lucide x and check.
  - The frame's hide control stays, as an eye-off icon after a second divider: × now means Skip.
- **Fake server:** the ask's entry has its count; the run names its takes first and sets `live.labels`; it holds at the gates `after-read`, `after-1` and `after-2` (`hold`, `release`, `waitsAt`); keep and skip of a working run's take follow the core's rules; a write into a skipped take is dropped.
- **Docs:** README section "Look at each take as it lands", the keep and skip during a run in the queue section, ⌥O and the new ←/→ and Enter rows in the keyboard table. ADR 0011.

### Tests

- `core/core.test.ts`: ready at the note, and every take with a write at the run's end; the names in `live.labels`; ✓ during the run stops it, keeps the take, sets the rest aside, and the queued ask starts after the keep and reads the kept file; ✕ during the run lets it go on, moves the page to the next ready take, and the agent's write and note into the skipped take are refused; a skip with no other ready take shows the original, and a later take does not take over the page; a take that is not ready is still refused.
- `core/workspace.test.ts`: a write, an edit and a note into a skipped take are refused and log nothing; the other take goes on.
- `core/fold.test.ts`: `live.labels` from the reply so far, capped at the most takes; the count on the entry.
- `agent/fake.test.ts`: a gate holds the run until it opens, an open gate lets the next run pass, and a stop ends the wait.
- `overlay/src/frames.test.ts`: the tags at each stage, a skipped tag in its place, takes with no write after the run, names from `live.labels`, a log before T-028, the tooltips, `actTake`, `barRun` with a working run, `barSpot`'s preferred side.
- `overlay/dev/land.test.ts` (happy-dom, fake server with gates): tag states per stage, the spinner moves to the next take, the status line goes, [O] off then on, ✕ and ✓ off until the shown take is ready, the pulse, ⌥O on the page and in the composer and not in an app input, the plain O, ←/→ over ready takes only, ✕ during the run, ✓ during the run.
- `overlay/dev/overlay.test.ts`, `notes.test.ts`: the frame tests now expect the bar while the run works, the struck skipped tag, and ✓ off while the original shows.
- `test/e2e/land.test.ts` (Chrome): a FakeAgent run of three takes with a gate after each step. At 8 stages with the bar above the heading and 4 stages with the bar below the lead paragraph, the bar's left edge and width, the edge next to the element, and the box of each of the 9 controls in the row stay the same to 0.1 px. Take 1 shows and is skipped while take 2 is written; ✓ on take 2 stops the run and writes it. With `ONSITE_E2E_SHOTS=<folder>` it saves each stage as a screenshot, and `ONSITE_E2E_SCHEME=dark` paints the page dark. `frame.test.ts` follows the new bar.
- Measured (1280 × 860, light and dark the same): bar above the heading at x 264, width 262; its bottom stays at 112 while its height goes from 62 (with the status line) to 40. The row's controls sit at y 78: [O] x 270, divider x 305, tags x 313, 347 and 381, ✕ x 415, ✓ x 449, divider x 484, hide x 492, each 28 × 28. Below the lead paragraph (1280 × 520, scrolled): the bar's top stays at 79 and the row at y 85, with the same x places.
- Looked at in Chrome, light and dark, the bar above and below an element, at every stage.
- `npm run check`, twice in a row before the last commit: 571 passed, 1 skipped, both times. One earlier run had two older e2e files time out while Chrome started; see the rough edges.

### Rough edges

- The chat's take bar (`views.ts`, not this ticket's) keeps its old look, and still hides Skip and Keep for the run that works. The frame's bar is the place to keep or skip during a run.
- A note that comes before the take's first write makes the take ready at that write (ADR 0008 lets the agent note first). The prompt asks for the note after the writes.
- The ready rule lives twice: `takeReady` in the core and `isReady` in the overlay.
- Escape on the bar of the run that works closes it, and the run shows its step tag, which does not open the bar again. The bar comes back with the next ask, and after the run as the small tag.
- The names of the takes come with the next state, not with each text event, so a tag can wait a step for its name.
- The keep during a run waits for the agent to stop: up to 5 s for an agent that does not stop at once. The bar is busy until then.
- With many e2e files in parallel on a busy machine, Chrome sometimes takes more than the 10 s hook time to start. That was so before this ticket; this ticket adds one more file that starts Chrome.
