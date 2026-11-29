---
id: T-008
title: The reply shows the agent's final answer once, not every turn's narration
status: done
owner: agent "reply" (T-008 and T-009)
adr: 0001
---

## Why

Found in the T-005 real run (`claude-haiku-4-5`). The reply is every text block of every turn, joined (`Reply` in `packages/agent/src/claude.ts`). The model opened two turns with nearly the same sentence, so the thread showed:

> I'll improve the project budget display to make it easier to scan at a glance by enhancing the visual hierarchy and emphasis.
>
> I'll improve the budget display by making the spent amount more prominent and creating a better visual hierarchy.
>
> I've reorganized the budget display …

The streamed text while the run works is useful. The stored reply (`took.reply`) should read as one answer.

## Owns

`packages/agent/`, maybe `packages/overlay/src/views.ts` (how the live text and the final reply show).

## Done when

- [x] The stored reply is the last turn's text (or the result text), and the live text still streams each turn while the run works.
- [x] The overlay shows the final reply once after the run; the turns' narration stays visible under "N steps", or goes.
- [x] Tests in `npm run check`, offline, with the fake SDK `query`.

## Notes

### What changed

- `Reply` in `packages/agent/src/claude.ts` now keeps each text block with the turn (message id) that wrote it. `text()` still joins every turn, so the live text streams as before.
- New `finalReply(turns, count, result)` builds the stored reply:
  1. The last turn's text.
  2. If that is empty, the result text.
  3. If that is empty too, the newest turn that has text (for example a run that stopped during a tool call).
- A run of more than one take keeps its concept lines. The prompt asks for "Take N: ..." lines before the first tool call, and for nothing after the last write, so the last turn is often empty. `finalReply` puts the concept line of each take that the answer does not name above the answer. The fold reads the take labels from these lines (`took.reply`), so the labels still work. Lines for take numbers outside 1 to `count` are left out.
- The turn-limit note and Stop use the same final answer.
- `@onsite/core` now exports `labels` (from `fold.ts`) so that the runner reads the concept lines with the same rule as the fold. No change to `contracts.ts`.
- The overlay needed no change: `views.ts` already shows the live text while the run works and only `took.reply` after it. The narration goes when the run ends; the steps stay under "N steps".
- The prompt for a takes run now also says "Do not write the take lines again" in the last message.

### Tests

- `claude.test.ts`: the T-005 narration as a fixture (three turns, two with nearly the same opening). The live text holds all three; the stored reply is the last turn only.
- `claude.test.ts`: a takes run whose last turn has no text stores the concept lines.
- `claude.test.ts`: `finalReply` unit cases: the fallbacks, the concept lines first, an answer that names a take in bold, an unknown take number, and one take.
- The first stream test now expects the reply "Done." instead of both turns.

### Rough edges

- The narration is not stored. After a reload, or after the run ends, the earlier turns' text is gone; only the steps remain. Keeping it under "N steps" would need a new field in `took` (contracts) and a change in `core.ts`.
- If the model writes its real summary in an earlier turn and ends with a short last turn, the stored reply is only that short text.
- The live text still shows `**bold**` as raw asterisks while the run works; only the final reply renders Markdown.
- Not checked with the real SDK in this ticket (`ONSITE_REAL_AGENT=1` was not run).
- `npm run check` has one failure that is not from this ticket: `test/e2e/frame.test.ts` "queues a second ask while a run works" (T-016). It fails on the base commit `801bf68` too, in the full run only; it passes when the file runs alone.
