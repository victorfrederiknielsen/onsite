---
id: T-008
title: The reply shows the agent's final answer once, not every turn's narration
status: backlog
owner: unassigned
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

- [ ] The stored reply is the last turn's text (or the result text), and the live text still streams each turn while the run works.
- [ ] The overlay shows the final reply once after the run; the turns' narration stays visible under "N steps", or goes.
- [ ] Tests in `npm run check`, offline, with the fake SDK `query`.

## Notes

### What changed

### Tests

### Rough edges
