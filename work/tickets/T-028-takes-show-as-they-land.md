---
id: T-028
title: Each take can be looked at, kept or skipped as soon as it is done, while the run works on the next
status: doing
owner: agent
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

- [ ] **One bar from the start.** A run's frame shows the same bar from the ask to the end: `[O] | [1] [2] [3]  ✕ ✓`. There is one tag per take that the ask asked for. The ask knows the count, so the tags are there before the agent names its takes. Nothing in the bar appears or goes away during the run; only the states change. The bar's width and the place of each tag and icon stay the same from the first step to the last. This bar replaces the work tag for the newest run. The fold tag, the queue tag and older bars keep working as today.
- [ ] **Take tags.** Small square tags, all the same size, with only the number. Their states:
  - **Waiting:** dashed, off.
  - **Being written:** an orange outline, with a small spinner on the tag's top-right corner. The spinner never changes the tag's size.
  - **Ready:** solid, clickable.
  - **Shown:** filled, as the chosen take is today.
  - **Skipped or stopped:** stays in place, struck through, off.

  A tag's tooltip and aria-label give the take's name from the agent's "Take N: …" line, or the current step for the take being written.
- [ ] **When a take is ready.** A take is ready when the agent calls `take_note` for it. At the end of the run, every take with writes counts as ready, so a missed note never hides a take. A take that becomes ready pulses once (no motion with reduced motion).
- [ ] **The page stays on your choice.** Take 1 still shows from its first write, as today. Later takes never take over the page on their own. You switch by clicking a ready tag, or with ← and → on the bar, which skip takes that are not ready.
- [ ] **[O] is the original,** a tag like the takes, before a thin divider. It is off and dashed until the first take is ready, and filled while the page shows the original. **⌥O** toggles it for the open bar's ask, anywhere on the page and in Onsite's composer. Match `e.code === "KeyO"`, so it works on every keyboard layout. In the app's own text fields (input, textarea, contenteditable outside Onsite), ⌥O types as usual. The plain O on a focused bar works as today.
- [ ] **✕ Skip and ✓ Keep are plain icons** with no background in any state. A colour change shows hover and focus, with the focus ring for the keyboard. They are always there, and off until the shown take is ready.
  - **✓ during the run:** keeps the shown take and stops the run. Its tooltip says "Keep take N and stop the rest". The takes that did not finish show as stopped.
  - **✕ during the run:** skips only the shown take, and the run goes on. The page moves to the next ready take, or to the original. The agent can no longer write into a skipped take: such a write is refused with a clear tool error.
- [ ] **The status line.** The agent's step ("Reading BudgetCard.tsx", "Writing take 1 · Card.tsx") shows on its own line, inside the bar's panel, until the first take is ready. Then the line goes, and the step lives in the spinning tag's tooltip.
  - The line is one line, and long text ends in "…".
  - The line never changes the bar's width.
  - The bar is anchored on the side next to the element, so the line comes and goes on the far side and the tag row never moves. Above the element, the line is on top; below it, the line is under the row.
- [ ] Core: Keep of a ready take of the working run stops the run, then keeps the take. Skip of a ready take of the working run drops that take and lets the run go on. The rules of T-021 still hold for the files that a working run uses, apart from these two. Write ADR 0011 for this change to T-021.
- [ ] README: the bar, ⌥O in the keyboard table, and keep or skip during a run.
- [ ] Tests in `npm run check`, offline. Include an e2e test in real Chrome. With a FakeAgent script that pauses between takes, it checks the following at each stage:
  - the bar's width and each tag's place;
  - that take 1 can be shown and skipped while take 2 is written;
  - that ✓ during the run stops it.

## Notes

### What changed

### Tests

### Rough edges
