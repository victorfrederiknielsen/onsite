# 0008. Each take carries a note from the agent, through a sixth tool

- **Status:** Accepted. Amends ADR 0001 (four tools) and ADR 0003 (the fifth tool, skill_read). ADR 0012 makes the note a card with options, in place of the text and the pin.
- **Date:** 2026-11-29
- **Deciders:** the person ("I would actually like if any take we have leaves a comment with the idea we have in mind. Not too long not too short. No technical details, except files names/component names. Never include long paths."); the lead for the tool and the checks.

## Context

A take shows its change in the page and a short label ("Take 2: a progress ring", T-009). The label names the concept but not why it helps. The person wants each take to say its idea in a few plain sentences, and liked the speech-bubble pin of comments: "It makes it clear there is text to see."

Three ways to get the text:

1. **Parse the reply,** as the labels are parsed. The reply is free text: a parse cannot hold a length, refuse code or shorten paths, and the agent gets no chance to fix a bad note.
2. **A field on `src_write` and `src_edit`.** A take often has several writes, and the idea is clear only after the last one.
3. **A tool of its own.** The agent calls it once per take, after the writes. The tool checks the text and refuses a bad note with a plain reason, so the agent writes it again.

## Decision

- **A sixth tool, `take_note({ take, text })`,** in every run. `take` is needed in a run of 2 or 3 takes, as for the writes. It writes nothing to disk and reads nothing.
- **The check** (core, `cleanNote`): drop control characters and backticks, collapse white space, and shorten each path-like token to its last part (`src/components/ProjectCard.tsx` becomes `ProjectCard.tsx`). A token is path-like when it has two or more slashes, starts with a slash, `~` or `.`, or ends in a file name, so "and/or" stays. Then refuse a code block (three backticks or tildes) and a text out of 60 to 320 characters (`NOTE_MIN`, `NOTE_MAX`). A refusal is a tool result with the reason, never a throw.
- **A second note for a take replaces the first.**
- **A note may come before the take's first write.** The fold holds it and puts it on the take when the take exists. Why not refuse it: the agent may plan its notes first, a refusal costs a tool call and a retry, and a take that never gets a write never shows, so its note never shows either. The tool result says "It shows once take N has a write."
- **The log** gets a `noted { run, take, n, text }` event. It folds into `TakeView.note`. Old logs have no `noted` event and fold unchanged.
- **The note is untrusted agent text.** The overlay shows it with text nodes only. The export fences it (`kind="note"`) as the take's idea, in place of the drafting agent's summary. An ask that refines a take gets the take's note, fenced.
- **The prompt** asks for one note per take after its writes: the idea and why it helps, for a designer, in one to three sentences, short names only, no code, no paths, no class names.
- **The SDK lockdown stays:** `allowedTools` lists exactly the run's tools, and the init check refuses any other.

## Consequences

- Each take says its idea in the page: a speech-bubble pin on the frame, and the note in each take button's tooltip.
- A run costs one more tool call per take, within its tool call limit (`CALLS_PER_TAKE` for each take since 2026-12-01).
- The check holds the form, not the content: a note can still be vague or technical in words that pass. The prompt is the only guard there.
- A run that the person stops before a take's note, and every run in an old log, shows no bubble for that take.
