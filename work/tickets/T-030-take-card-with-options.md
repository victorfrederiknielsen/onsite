---
id: T-030
title: A take's note is a card outside the frame, with Markdown, options that tune the take live, and a line to refine it
status: done
owner: agent (worktree-agent-ae4a8385922bd8dc6)
adr: 0012
---

## Why

The person, 2026-12-02:
- "I would like for the agent to produce a more structured comment, that isn't blocking the screen. Better structured markdown, slightly larger text, and make it open automatically."
- "Can it be its own 'beside the bar' type, but outside the frame?"
- "Like we've done before in artifacts, there are options for configuring say different animations/speed/options. For some types of requests that seems like a pretty good idea. It needs to be closable (like the comment), and we can use this to continue the conversation as well."

The design was made together in the artifact "Take notes" (https://claude.ai/artifact/TfrfWQk5wQ1VjiTBqMv7v8, source `design/mocks/take-notes.html`). Open the mock and use it: it is the spec for the look and the behaviour.

Today (T-024) the note is one to three plain sentences (60 to 320 characters). It opens from a pin on the element's corner, as a 13.5 px popover over the page.

## Owns

`packages/core` (contracts.ts as written below, note.ts, workspace.ts, core.ts, the routes, keep, export), `packages/agent` (tools.ts, prompt.ts, fake.ts), `packages/vite` (only to wire a new route, if the routes live there), `packages/overlay`, `test/e2e`, `README.md`, `docs/adr/0012-*`, `design/mocks/take-notes.html`.

The lead allows these contracts changes: the structured note, the take's options, the option route and the log payloads they need. Add fields at the end, optional, so old logs still read.

## Done when

### The note the agent writes

- [x] `take_note` takes structured input instead of one text:
  - `title`: a short name for the idea, at most about 60 characters.
  - `why`: one sentence on why it helps, at most about 160 characters.
  - `points`: two to four short bullets on what changed, each at most about 100 characters. `**bold**` is allowed for a lead word.
  - Plain words for a designer: no code, no paths, no class names, as today. The core's check cleans and limits each field, and refuses a code block, with clear tool errors.
- [x] The prompt and the tool description say the same. The take's label from the "Take N: …" line stays as it is.
- [x] Old logs with a plain-text note still show: as one paragraph, with the take's label as the title.

### Options

- [x] The agent may give a take 0 to 4 **options**, with the note. It adds them only when the request has a feel to tune, such as motion, speed, size, spacing or strength. The prompt says when, and says most takes have none.
- [x] An option is either a **choice** (2 to 4 labelled values) or a **range** (min, max, step, unit). Each has an id, a label and a default.
- [x] Each option points at **one value in the take's own files**. The agent writes the value with a marker comment right after it, such as `320ms /* onsite:speed */` in CSS or `"rise" /* onsite:enter */` in TS. The marker form is yours to settle in ADR 0012, within these rules:
  - The marker must be in one of the take's files when the option is given, or `take_note` fails with a clear error.
  - A choice value or a number with its unit, and its quotes, must survive a rewrite.
- [x] **Moving an option** in the card rewrites that value in the take, through a new route. The core logs the write as the person's, not the agent's. HMR updates the page as for any take. There is no agent call. Nothing is set on the app's elements.
- [x] **Keep** writes the take with the chosen values and **without the markers**. The export names each option and its chosen value.
- [x] A refine (an ask with this take as its base) sees the current values in the files, and the prompt tells the agent to keep the markers.

### The card

- [x] The note is a **card outside the frame**, next to the bar, as in the mock. The note pin on the element goes. The card is 320 px wide, with 14 px text, and scrolls inside when it is taller than the viewport allows.
- [x] **Where it goes,** in this order:
  1. Right of the frame.
  2. Left of the frame.
  3. Below the frame.
  4. Above the frame.
  5. Beside the bar, only when none of the four has room.
  
  It stays clear of the bar, the other bars and the panel, as the bars do today. It follows the frame on scroll and resize.
- [x] **It opens on its own** for the shown take once the take is ready. It switches with the take. With [O] on, it stays, but its options are off.
- [x] **Closable.** ✕ in the card's corner closes it. A note icon at the end of the frame's bar, after a divider, opens and closes it. The icon is pressed while the card is open. The choice holds for every bar until the person opens a card again, and it lasts across reloads in the tab.
  - The bar's order with the chat closed is: `[O] | [1] [2]  ✕ ✓ | note expand`.
- [x] **Content** draws from the structured note, as in the mock:
  - the title;
  - the why line, muted;
  - the bullets, with orange markers and `**bold**`;
  - then "Options", with a choice as small buttons and a range as a slider with its value. A moved option shows its value in orange.
- [x] **Refine line** at the bottom: chips for the moved options, an input "Refine take N" and a send icon. Send makes an ask with the take as its base, whose text is `Refine take N. Label: value, Label: value.` and then the person's words. It shows in the thread like any ask, and the queue rules hold. It sends with only chips, or only words; with neither, it does nothing.
- [x] Escape in the card closes it. Text in the card never goes in as HTML.

### The rest

- [x] ADR 0012: the structured note, the options, the marker form, the person's write, keep without markers. Cover the options weighed for the marker, and why not CSS variables set on the page (rule 10).
- [x] README: the card, the options, ✕ and the note icon, and refine from the card. Update the T-024 text that the card replaces.
- [x] Tests in `npm run check`, offline:
  - core: the note check, option validation, the rewrite (choice, range, quotes, units), keep without markers, the export;
  - agent: the tool's input and errors, and the prompt;
  - overlay: the card's content, its place outside the frame, close and reopen, options moving a value, refine text.
  - An e2e test in real Chrome with a FakeAgent script that gives a take a note with one choice and one range. It moves both, sees the page change, sends a refine from the card, keeps, and reads the kept file without markers.

## Notes

### What changed

- **Contracts** (`contracts.ts`), each new field at the end and optional: `NoteCard` (title, why, points); `OptionSpec`, `TakeOption` (the spec and the file of its marker), `OptionView` (with its value now), `ChoiceValue`, `OptionValue`; `noted.card` and `noted.options`; the new log event `tuned` (the person's write); `TakeView.card` and `TakeView.options`; `OptionRequest`, `OptionResponse` and the route `"POST option"`; `NoteInput` and the new `Workspace.note(take, input)`; `AgentAsk.baseCard` and `baseOptions`; `CoreEvent` `wrote.by: "person"`; `OnsiteCore.setOption`. The limits `NOTE_TITLE_MAX` 60, `NOTE_WHY_MAX` 160, `NOTE_POINT_MAX` 100, `NOTE_POINTS_MIN` 2, `NOTE_POINTS_MAX` 4 and `MAX_OPTIONS` 4 replace `NOTE_MIN` and `NOTE_MAX`.
- **Core:**
  - `note.ts`: `cleanCard` checks and cleans each field as `cleanNote` did (control characters, backticks, white space, paths shortened, code blocks refused); bold stays in the points only; a point loses a list mark. `cardText` is the card as plain lines.
  - `options.ts` (new): `cleanOptions` checks the shape and finds each marker `/* onsite:<id> */` in the take's files, once, right after its default. `valueAt` reads the value before a marker: a choice's value bare or in quotes, or a number with no unit or the option's unit, bare or in quotes. `writeOption` rewrites only the number or the text in the quotes. `checkValue` rounds a range to its step. `stripMarks` removes every marker and the space before it. `valueText` says "320 ms" or a choice's label.
  - `workspace.ts`: `note` takes the card and the options; the noted payload's `text` is the why line. `adopt` takes the person's write into a take between the agent's tool calls.
  - `fold.ts`: `putNote` puts the note, the card and the options on a view; `tuned` changes the take's file and the option's value, with no step and no write range.
  - `core.ts`: `setOption` checks the value, rewrites the file, logs `tuned`, and emits `wrote` with `by: "person"`; a take of the working run goes through `ws.adopt`. `keepTake` writes the files without the markers. A refine gets `baseCard` and `baseOptions`.
  - Export: a card is the fenced idea; a fenced `options` block names each option and its chosen value, with the draft's value when it moved; the diffs leave out the markers. New fence kind `options`.
- **Agent:** `take_note` takes `title`, `why`, `points` and `options`, with a JSON Schema for each, and answers "Noted take 1: <title>. Options: speed in src/hero.css." The prompt asks for the card, says when to give options and that most takes have none, shows the marker in CSS and TS, and gives a refine the base take's card and options with their values now, fenced, with the rule to keep the markers.
- **Vite:** the `POST option` route and its shape check; a person's write re-serves the shown take by HMR and sends no flash.
- **Overlay:**
  - `card.ts` (new): `renderTakeCard` draws the card from the mock: title, muted why line, points with `**bold**` as `<strong>`, then Options (a choice as buttons, a range as a slider with its value in orange once moved), then the chips and the refine line. Every text goes in as text. The card keeps local values while a request is out, and a slider that the person drags is not moved by a state update. `cardSpot` places it: right, left, below, above, else beside the bar, clear of the bars and the panel; beside the bar it moves off the panel when there is room. `refineText` builds "Refine take N. Label: value, Label: value." and the words. `optionText` repeats the core's `valueText`, as the overlay gets only the contracts.
  - `frames.ts`: `cardTake` picks the take of the card (the shown ready take, or with [O] on the chosen ready take with its options off). The bar ends `✕ ✓ | note` and then expand while the chat is closed. The note pin, `noteSpot` and `noteCardSpot` go.
  - `layer.ts`: the open bar's card lasts across draws while its take and content stay (`cardKey`), gets newer values by `sync`, follows the frame on scroll and resize (`positionCard`), and closes on Escape in it.
  - `overlay.ts`: `cardsClosed` in the tab's session storage (`onsite:cards`); `setCardsClosed`, `setOption` (`POST option`) and `refine` (`POST ask` with the take as base, count 1, the run's selected elements, queue rules as any ask).
  - `styles.ts`: `.tcard` 320 px, 14 px text, max height of the viewport less 16 px with the body scrolling; `.fib.note`; reduced motion. `icons.ts`: the note icon from the mock. `words.ts`: `noteTip`.
- **Fake server:** `FAKE_CARDS`, `FAKE_OPTIONS` (take 1 gets a choice and a range), `POST option`, and the records `moves` and `asks`.
- **Docs:** ADR 0012; ADR 0008's status names it. README: the bar with the note icon, the section "Read a take's card, tune it and refine it", and the security lines. The mock's text names the sides in the order built.

### Tests

- `core/note.test.ts`: a good card, the clean of each field, bold in the points only, code blocks, the limits, wrong types, `cardText`.
- `core/options.test.ts` (new): markers found after their defaults; choice values as strings; a missing, doubled or wrong marker; a wrong unit; every bad shape; the rewrite of a range (unit kept), a choice in quotes and bare, a number in quotes with no float noise; `checkValue` on the grid; `stripMarks`; `valueText`.
- `core/workspace.test.ts`: the card note and its payload; options need their marker in that take's files; `adopt` runs between tool calls and the agent's next write keeps the person's value.
- `core/fold.test.ts`: a card with options, `tuned` with no step or write, a state read before stays, a later plain note drops the card and options.
- `core/core.test.ts`: the T-024 note test with a card; `setOption` rewrites as the person's write (logged, no step, `wrote` with `by`, no flash), refuses bad values, keeps without markers, refuses after the keep; a move into a working run's take survives the agent's next edit; a refine gets `baseCard` and `baseOptions` and reads the moved value.
- `core/export.test.ts`: the card as the fenced idea; options with chosen values; diffs with no marker.
- `agent/tools.test.ts`, `claude.test.ts`, `prompt.test.ts`: the schema and errors of `take_note`, options through the SDK's MCP server, the prompt's card and options text, the refine's fenced card and options.
- `vite/server.test.ts`: `POST option` updates the shown file by HMR with no flash; bad values are refused at the route.
- `overlay/src/frames.test.ts`: `cardTake`; `cardSpot` on each side, clear of bars and the panel, beside the bar off the panel, and a tall card.
- `overlay/dev/notes.test.ts` (rewritten): the card's content and text safety, an old plain note, no card for a take with no note, close with ✕, Escape and the icon, closed after a reload, moving a choice and a range, options off with [O], refine with words, with chips only, and with neither; the card opens on its own during a run. `land.test.ts`: the bar has 9 controls.
- `test/e2e/note.test.ts` (rewritten, Chrome): a FakeAgent take with a choice and a range; the card opens right of the frame, off the bar, 320 px wide; both moves change the page by HMR with no agent call; a refine from the card sends "Refine take 1. Letter case: Capitals, Size: 40 px. Make it bolder" on the take, and the agent reads 40px in the file; keep writes `fontSize: "40px", textTransform: "uppercase", fontWeight: 800` with no marker. Then ✕, a reload, and the note icon. `land.test.ts`: the bar has 10 controls with the chat closed.
- Looked at in headless Chrome at 1280 × 860 with the chat closed and open, and at 900 × 600 with the chat open.
- `npm run check`, twice in a row before the last commit: 605 passed, 1 skipped (the real-SDK test), both times.

### Rough edges

- A range sends its value when the person lets go, or on each arrow key, so the page follows after the drag, not during it. Each move is one HMR round.
- The words in the refine line go when the card is built again: a switch of the take, the ⌥ view, or a new note from the agent.
- When no side of the frame has room, the card sits beside the bar and may cover the selected element. In a narrow window with the chat open it moves left off the chat.
- After a refine from the card, the new ask's bar opens, so the card goes until the new take is ready.
- Keep removes every `/* onsite:<id> */` comment in the kept files, also one that was there before the take. The Changes view's diff still shows the markers; only keep and the export leave them out.
- A marker inside a string that the page prints shows on the page until keep. The prompt asks the agent not to do that.
- `take_note`'s schema goes through the SDK's own check first, so a wrong id pattern or point count may come back in the SDK's words, not Onsite's.
- A move while the overlay waits for a keep, a show or a skip is dropped, and the card shows the take's value again.
- The person's moves are part of the take: Undo does not undo them; moving the option back does.
- One full check had `reset-playground.test.ts` time out once under load; it passed alone and in every later run.
