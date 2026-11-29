---
id: T-024
title: Each take leaves a short note with its idea, shown as a comment bubble on its frame
status: next
owner: unassigned
adr:
---

## Why

The person, 2026-11-29: "I would actually like if any take we have leaves a comment with the idea we have in mind. Not too long not too short. No technical details, except files names/component names. Never include long paths." They liked the comment bubble of T-018: "It makes it clear there is text to see."

## Owns

`packages/agent` (tools, prompt, fake), `packages/core` (contracts through the lead, log, fold, export), `packages/overlay` (the bubble on the frame), `README.md`.

## Done when

- [ ] The agent has one more tool, `take_note({ take, text })`, and the prompt asks for one note per take after its writes: the idea and why, in plain words, one to three sentences.
- [ ] The tool checks the text: about 60 to 320 characters, no code fences, no long paths. It shortens any path to its last part (`src/components/ProjectCard.tsx` becomes `ProjectCard.tsx`). A text out of bounds is refused with a plain reason, so the agent writes it again. A second note for one take replaces the first.
- [ ] The note is in the log, survives a restart, and folds into `TakeView.note`. Text from the agent is untrusted: fenced in every prompt and export, shown as text only.
- [ ] Each take's frame shows a speech-bubble pin with the chosen take's note; a click opens a card with "Take 2 · <label>" and the note. The bubble looks like a comment pin, in the take style (not numbered like the person's comments).
- [ ] The panel's take switch shows the note in each take's tooltip. The export uses the note as the take's idea.
- [ ] A run with no note (an old log, a stopped run) shows no bubble and breaks nothing.
- [ ] Tests in `npm run check`, offline.

## Notes

### What changed

### Tests

### Rough edges
