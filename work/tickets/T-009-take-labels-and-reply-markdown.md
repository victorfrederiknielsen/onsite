---
id: T-009
title: Take labels are short concepts, and the reply's bold text shows as bold
status: done
owner: agent "reply" (T-008 and T-009)
adr: 0001
---

## Why

Found in the T-005 real run (`claude-haiku-4-5`, Takes of 2). The reply held the concept lines twice: first `Take 2: Show remaining budget as a secondary stat below the total` at the top, then `**Take 2: Direct remaining focus** — Shows remaining budget ($10,500) as the primary number …` in the summary.

- `labels()` in `packages/core/src/fold.ts` lets the last match win and keeps the rest of the line, so the label became `Direct remaining focus** — Shows remaining budget ($10,500) as the primary number with "left" label, displays …`: a paragraph with a stray `**`. The take bar's tooltip and the export show it.
- The overlay renders replies as text with code spans only (`packages/overlay/src/text.ts`), so `**Take 2: …**` shows its asterisks.

Screenshots: `06-takes-done.png` and `09-switch-take-3.png` in the T-005 shot folder.

## Owns

`packages/core/src/fold.ts`, `packages/overlay/src/text.ts`, maybe the agent's prompt in `packages/agent/`.

## Done when

- [x] The first "Take N:" line wins; the label drops Markdown marks and stops at " — ", a period or 80 characters.
- [x] The overlay renders `**bold**` as bold (still as text nodes, never HTML).
- [x] Tests in `npm run check`, offline, with this reply as a fixture.

## Notes

### What changed

- `labels()` in `packages/core/src/fold.ts`:
  - The first "Take N:" line with a concept wins. A line with nothing after the colon does not count.
  - The line may open with a list mark (`-`, `*`, `+`, `>`, `1.`) or a heading mark (`###`), and "Take N" may be bold or italic.
  - The concept drops `**`, `__`, `~~`, `*` and backticks. It ends at " — " (also " – " and " -- "), at a period that ends a sentence (not a period inside "$10.50"), or at 80 characters (`MAX_LABEL`). A long label is cut at a word and ends with "…".
  - The pattern no longer reads across a line break (it used `\s`, which matched a newline).
- `renderReply` in `packages/overlay/src/text.ts` renders `**bold**` on one line as `<strong>`. Code spans inside bold stay code. `**` inside a code span stays code. `2 ** 3` with spaces stays text. Every part is still a text node; no reply text goes in as HTML.
- The takes prompt in `packages/agent/src/prompt.ts` asks for the concept lines as plain text with no Markdown, and says each concept becomes its take's label.

### Tests

- `fold.test.ts`: the T-005 reply as a fixture (concept lines at the top, bold lines with " — " in the summary). The first lines win. The summary alone gives "Direct remaining focus". Cases for a period, a period inside a number, Markdown marks, the 80-character cut, list and heading marks, and a line with no concept.
- `overlay.test.ts`: a reply with the T-005 bold line, bold that holds a code span and an HTML tag, `**` inside a code span, and `2 ** 3`. Bold shows as `<strong>`, the `<b>` tag shows as text, and no asterisks show around "Take 2".

### Rough edges

- Only `**bold**` renders. Italic (`*x*`), lists and headings still show as typed.
- Bold that spans a line break does not render.
- A concept with an abbreviation such as "e.g. a ring" ends at "e.g".
- The live text while the run works is plain text, so bold shows its asterisks until the run ends.
