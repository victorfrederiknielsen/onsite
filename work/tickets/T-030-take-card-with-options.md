---
id: T-030
title: A take's note is a card outside the frame, with Markdown, options that tune the take live, and a line to refine it
status: doing
owner: agent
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

- [ ] `take_note` takes structured input instead of one text:
  - `title`: a short name for the idea, at most about 60 characters.
  - `why`: one sentence on why it helps, at most about 160 characters.
  - `points`: two to four short bullets on what changed, each at most about 100 characters. `**bold**` is allowed for a lead word.
  - Plain words for a designer: no code, no paths, no class names, as today. The core's check cleans and limits each field, and refuses a code block, with clear tool errors.
- [ ] The prompt and the tool description say the same. The take's label from the "Take N: …" line stays as it is.
- [ ] Old logs with a plain-text note still show: as one paragraph, with the take's label as the title.

### Options

- [ ] The agent may give a take 0 to 4 **options**, with the note. It adds them only when the request has a feel to tune, such as motion, speed, size, spacing or strength. The prompt says when, and says most takes have none.
- [ ] An option is either a **choice** (2 to 4 labelled values) or a **range** (min, max, step, unit). Each has an id, a label and a default.
- [ ] Each option points at **one value in the take's own files**. The agent writes the value with a marker comment right after it, such as `320ms /* onsite:speed */` in CSS or `"rise" /* onsite:enter */` in TS. The marker form is yours to settle in ADR 0012, within these rules:
  - The marker must be in one of the take's files when the option is given, or `take_note` fails with a clear error.
  - A choice value or a number with its unit, and its quotes, must survive a rewrite.
- [ ] **Moving an option** in the card rewrites that value in the take, through a new route. The core logs the write as the person's, not the agent's. HMR updates the page as for any take. There is no agent call. Nothing is set on the app's elements.
- [ ] **Keep** writes the take with the chosen values and **without the markers**. The export names each option and its chosen value.
- [ ] A refine (an ask with this take as its base) sees the current values in the files, and the prompt tells the agent to keep the markers.

### The card

- [ ] The note is a **card outside the frame**, next to the bar, as in the mock. The note pin on the element goes. The card is 320 px wide, with 14 px text, and scrolls inside when it is taller than the viewport allows.
- [ ] **Where it goes,** in this order:
  1. Right of the frame.
  2. Left of the frame.
  3. Below the frame.
  4. Above the frame.
  5. Beside the bar, only when none of the four has room.
  
  It stays clear of the bar, the other bars and the panel, as the bars do today. It follows the frame on scroll and resize.
- [ ] **It opens on its own** for the shown take once the take is ready. It switches with the take. With [O] on, it stays, but its options are off.
- [ ] **Closable.** ✕ in the card's corner closes it. A note icon at the end of the frame's bar, after a divider, opens and closes it. The icon is pressed while the card is open. The choice holds for every bar until the person opens a card again, and it lasts across reloads in the tab.
  - The bar's order with the chat closed is: `[O] | [1] [2]  ✕ ✓ | note expand`.
- [ ] **Content** draws from the structured note, as in the mock:
  - the title;
  - the why line, muted;
  - the bullets, with orange markers and `**bold**`;
  - then "Options", with a choice as small buttons and a range as a slider with its value. A moved option shows its value in orange.
- [ ] **Refine line** at the bottom: chips for the moved options, an input "Refine take N" and a send icon. Send makes an ask with the take as its base, whose text is `Refine take N. Label: value, Label: value.` and then the person's words. It shows in the thread like any ask, and the queue rules hold. It sends with only chips, or only words; with neither, it does nothing.
- [ ] Escape in the card closes it. Text in the card never goes in as HTML.

### The rest

- [ ] ADR 0012: the structured note, the options, the marker form, the person's write, keep without markers. Cover the options weighed for the marker, and why not CSS variables set on the page (rule 10).
- [ ] README: the card, the options, ✕ and the note icon, and refine from the card. Update the T-024 text that the card replaces.
- [ ] Tests in `npm run check`, offline:
  - core: the note check, option validation, the rewrite (choice, range, quotes, units), keep without markers, the export;
  - agent: the tool's input and errors, and the prompt;
  - overlay: the card's content, its place outside the frame, close and reopen, options moving a value, refine text.
  - An e2e test in real Chrome with a FakeAgent script that gives a take a note with one choice and one range. It moves both, sees the page change, sends a refine from the card, keeps, and reads the kept file without markers.

## Notes

### What changed

### Tests

### Rough edges
