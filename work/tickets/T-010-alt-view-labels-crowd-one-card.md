---
id: T-010
title: The hold-Alt labels never cover each other or the element they name
status: backlog
owner: unassigned
adr: 0001
---

## Why

Found in the T-005 real run. After two runs on the project cards (Take 1, then Takes 2 and 3 that refine it), holding Alt drew four labels. Three of them sat on the first card, stacked over its budget block: "ProjectCard.tsx · 2 versions", ".budget-primary · 2 versions", "ProjectCard.tsx · 4 versions". They hid the amounts they were about. See `11-hold-alt.png` in the T-005 shot folder.

Each group of takes puts its label on its own first element on screen. When several groups start in the same card, their labels pile up there.

## Owns

`packages/overlay/src/layer.ts`; `packages/vite/src/alt.ts` if the grouping changes.

## Done when

- [ ] Labels that would overlap move apart (for example, along the outline's top edge, or onto the group's next element on screen).
- [ ] A label never covers the text of the element it names; it sits outside the outline when there is room.
- [ ] A real-Chrome test with three groups that start in one card checks that no two labels overlap.

## Notes

### What changed

### Tests

### Rough edges
