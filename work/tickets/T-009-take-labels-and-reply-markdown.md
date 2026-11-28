---
id: T-009
title: Take labels are short concepts, and the reply's bold text shows as bold
status: backlog
owner: unassigned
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

- [ ] The first "Take N:" line wins; the label drops Markdown marks and stops at " — ", a period or 80 characters.
- [ ] The overlay renders `**bold**` as bold (still as text nodes, never HTML).
- [ ] Tests in `npm run check`, offline, with this reply as a fixture.

## Notes

### What changed

### Tests

### Rough edges
