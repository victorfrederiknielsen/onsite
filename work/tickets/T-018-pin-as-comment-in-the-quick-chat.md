---
id: T-018
title: The quick chat can pin its text as a comment, and Comment mode goes
status: next
owner: unassigned
adr:
---

## Why

Proposed on 2026-11-29 with the quick chat; mock in the artifact "Onsite pin as comment". The person, 2026-11-29: "Correct, and I like the comment bubble. It makes it clear there is text to see." Decided: the quick chat and the panel's composer get **Pin as comment** (the speech-bubble icon) beside Send; Comment mode, its button in the panel's modes row and the C key go; the shortcut is ⌥↵ (⌘↵ stays Send, ⌘⇧↵ stays Open in the chat).

## Owns

`packages/overlay`, `README.md`.

## Done when

- [ ] The quick chat and the panel's composer have Pin as comment (speech-bubble icon, ghost button) beside Send. ⌥↵ pins. It needs text; it starts no run, so it also works while a run works.
- [ ] With more than one element selected, the comment pins on the first one, and the hint says which.
- [ ] Comment mode, its button in the panel's modes row, the C key and the comment-only composer state go. The README, the keyboard table and the dock's tooltip follow.
- [ ] The comment keeps today's behaviour: a numbered pin, its card (Add to the ask, Resolve), the Comments list in Changes, the export.
- [ ] Tests in `npm run check`, offline.

## Notes

### What changed

### Tests

### Rough edges
