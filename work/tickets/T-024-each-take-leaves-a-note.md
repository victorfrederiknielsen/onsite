---
id: T-024
title: Each take leaves a short note with its idea, shown as a comment bubble on its frame
status: done
owner: agent (worktree-agent-a1afcd836f27cbfa4)
adr: 0008
---

## Why

The person, 2026-11-29: "I would actually like if any take we have leaves a comment with the idea we have in mind. Not too long not too short. No technical details, except files names/component names. Never include long paths." They liked the comment bubble of T-018: "It makes it clear there is text to see."

## Owns

`packages/agent` (tools, prompt, fake), `packages/core` (contracts through the lead, log, fold, export), `packages/overlay` (the bubble on the frame), `README.md`.

## Done when

- [x] The agent has one more tool, `take_note({ take, text })`, and the prompt asks for one note per take after its writes: the idea and why, in plain words, one to three sentences.
- [x] The tool checks the text: about 60 to 320 characters, no code fences, no long paths. It shortens any path to its last part (`src/components/ProjectCard.tsx` becomes `ProjectCard.tsx`). A text out of bounds is refused with a plain reason, so the agent writes it again. A second note for one take replaces the first.
- [x] The note is in the log, survives a restart, and folds into `TakeView.note`. Text from the agent is untrusted: fenced in every prompt and export, shown as text only.
- [x] Each take's frame shows a speech-bubble pin with the chosen take's note; a click opens a card with "Take 2 · <label>" and the note. The bubble looks like a comment pin, in the take style (not numbered like the person's comments).
- [x] The panel's take switch shows the note in each take's tooltip. The export uses the note as the take's idea.
- [x] A run with no note (an old log, a stopped run) shows no bubble and breaks nothing.
- [x] Tests in `npm run check`, offline.

## Notes

### What changed

- **Contracts** (`packages/core/src/contracts.ts`): `NOTE_MIN` (60) and `NOTE_MAX` (320); the log payload `noted { run, take, n, text }`; `TakeView.note?`; `Workspace.note(take, text)`; `"take_note"` in `ToolName`; `AgentAsk.baseNote?`. `FenceKind` (`fence.ts`) gets `"note"`.
- **Core:** `note.ts` holds `cleanNote`, the check. It drops control characters and backticks, collapses white space, shortens each path-like token to its last part, and refuses a code block or a text out of 60 to 320 characters with a plain reason. `TakeWorkspace.note` runs the check inside the run's call queue (so it counts toward `MAX_CALLS` and is refused after the run ends) and logs `noted`. The log reader accepts `noted`; the fold keeps each take's newest note, also one that came before the take's first write. The export puts the note, fenced as `kind="note"` with the label as its title, in place of the drafting agent's summary. An ask that refines a take gets the take's note, fenced, in its prompt.
- **A note before the take's first write is accepted,** not refused. The agent may plan its notes first; a refusal costs a call and a retry. A take that never gets a write never shows, so its note never shows. The tool says "It shows once take N has a write." See ADR 0008.
- **Agent:** the `take_note` tool in `tools.ts` (take needed in a run of 2 or 3, as for writes); the prompt names five tools (six with skill_read) and asks for one note per take after its writes. The SDK lockdown needed no change: `allowedTools` is the run's tools.
- **Overlay:** `frames.ts` has `noteTake`, `renderNotePin`, `renderNoteCard`, `noteSpot` and `noteCardSpot`; each take button's tooltip holds the note on its own line. `layer.ts` draws the pin for the frame's chosen take (also while the run works, once a note arrives) and places it on a corner of the main element, the top left first, clear of the bars, tags and comment pins. The layer holds which card is open; a second click on the pin, <kbd>Esc</kbd> on the pin or card, or a press outside closes it. One block in `styles.ts`: `.notepin` (the comment pin's shape in the mark colour, with the speech-bubble icon) and `.notehead`.
- **Fake server:** each scripted take gets a note after its writes (`FAKE_NOTES`).
- **Docs:** ADR 0008; ADR 0003 points at it; the README tells how to read a take's idea, says the export holds it, and lists the agent's tools and the note check under Security.

### Tests

- `core/note.test.ts`: white space, backticks, path shortening with punctuation, Windows and absolute paths, words with one slash, code blocks, the bounds after shortening, control characters.
- `core/workspace.test.ts`: a note is cleaned and logged, also before a write; a run of 2 needs the take; a refused log logs nothing; no note after close.
- `core/fold.test.ts`: the newest note wins, a note before the write lands on the take, a log with no note folds to takes with no note.
- `core/core.test.ts`: a run with take_note through the real tools: a short note is refused, the next lands; the note survives a restart; an ask that refines the take gets `baseNote`.
- `core/export/export.test.ts`: the note is the take's idea, fenced with its label, paths shortened, a fence closer stripped; a take without a note keeps the summary.
- `agent/tools.test.ts`, `agent/prompt.test.ts`, `agent/claude.test.ts`: the tool's schema and refusals; the prompt asks for notes and fences the base note; the lockdown allows take_note from `createTools`, serves it with its schema, and still refuses any other tool.
- `overlay/src/frames.test.ts`: which take's note shows, the pin's corner and its fallbacks, the card's place.
- `overlay/dev/notes.test.ts` (happy-dom, fake server): the pin and its card as text, the switch of take, Esc and a press outside, a take without a note, a log without notes, the tooltips in the panel, and the pin during a run.
- `test/e2e/note.test.ts` (Chrome): the fake agent writes a take and a note; the bubble sits on a corner of the heading's frame, off the bar; its card shows the note; nothing on the app's elements changes; the note survives a reload.

### Rough edges

- The check holds the form, not the content: a note can still be vague, or technical in words that pass. Only the prompt guards that.
- The path rule is a guess: a one-slash token without a file name ("src/components") stays as it is.
- The bar, the tags and now the pin redraw on every state, and the bar's fade-in plays again each time. That was so before; the pin itself has no animation.
- The card closes on <kbd>Esc</kbd> only while the focus is on the pin or the card; with the focus in the page, a click outside closes it.
- A stopped run keeps the notes it logged. A take stopped before its note shows no bubble.
- `overlay/dev/overlay.test.ts` changed in one line (the take tooltip now holds the note), which T-018 may also touch.
