# 0012. A take's note is a card, and its options are values in the take's code, marked with a comment

- **Status:** Accepted. Amends ADR 0008 (the note's text and its check).
- **Date:** 2026-12-02
- **Deciders:** the person ("I would like for the agent to produce a more structured comment, that isn't blocking the screen." "Like we've done before in artifacts, there are options for configuring say different animations/speed/options. It needs to be closable (like the comment), and we can use this to continue the conversation as well."); the lead for the contracts and the marker.

## Context

Since T-024 a take's note is one to three plain sentences, read from a pin on the element. The person wants a structured card outside the frame, and for some asks a few options that tune the take live: a speed, a size, an entrance. The card is designed in `design/mocks/take-notes.html` (T-030).

An option must change the take on the page with no agent call, and Keep must write what the person sees. So each option needs one value in the take's code that Onsite can find and rewrite. The ways to point at that value:

1. **A CSS variable set on the page.** The card sets `--speed` on an app element, and the take's CSS reads it. Rule 10 forbids it: Onsite never sets a style, a class or an attribute on the app's elements. Keep would also write `var(--speed)` with no value to the disk.
2. **A position: file, line and column.** The agent's next write, or a write into another file of the take, moves it. It breaks silently.
3. **An options file** that the take imports, such as `onsite-options.ts`. The take's code reads the value from it; Keep must then inline each value and delete the file. The agent must write an import, and a refine must keep it. Much code for a small knob.
4. **A magic name**, such as `const ONSITE_SPEED = 320`. It works in TypeScript, not in CSS, and the name leaks into the kept code.
5. **A marker comment right after the value**: `320ms /* onsite:speed */`. Block comments work in CSS, JS, TS and between JSX attributes, so one form serves every file the agent writes. The value is the text right before the marker, so a rewrite changes only that value. Keep removes the comment.

## Decision

- **take_note takes a card**: `title` (at most 60 characters), `why` (at most 160), `points` (2 to 4, at most 100 each, `**bold**` allowed in a point). The core's check (`cleanCard`) cleans each field as before: no control characters, no backticks, white space collapsed, each path shortened to its last part. It refuses a code block and a field out of its limits, with a reason that the agent reads.
- **take_note takes 0 to 4 options.** A choice has 2 to 4 values, each the text in the code with a label. A range has a min, a max, a step and a unit (up to five letters, `%`, or none). Each has an id (`[a-z][a-z0-9-]*`), a label and a default.
- **The marker is `/* onsite:<id> */`, right after the value, on the same line.** The value before it is a choice's value, bare or in quotes, or a number with no unit or the option's unit, bare or in quotes. When the agent notes the take, the marker must be in exactly one place in the take's files, and the value before it must be the default; else take_note fails with a reason. The option records the file that holds it.
- **The person's write.** `POST option { take, option, value }` checks the value (a choice's value, or a number in the range, rounded to its step), rewrites only the number or the text inside the quotes, and logs a new `tuned` event: the person's write, not the agent's. It adds no step to the run. The plugin serves the new file by HMR and sends no flash. A take of the run that works takes the write between two tool calls, so the agent's next write keeps it.
- **Keep writes the take without the markers**: each `/* onsite:<id> */` and the space before it go. The export's diffs leave them out too, and the export names each option with its chosen value.
- **A refine** gets the base take's card and its options with their values now, fenced. The prompt tells the agent to keep each marker and to give the options again, with the value in the file as the default.
- **The log** gets `noted.card` and `noted.options`, and the new `tuned` event. `noted.text` holds the why line, so a reader of `TakeView.note` still gets a sentence. A log before T-030 has a plain note only: the card shows it as one paragraph, with the take's label as the title.
- **The card** replaces the note pin. It sits outside the frame: right, else left, below or above, else beside the bar, clear of the bars and the panel. It opens on its own for the shown take once the take is ready. ✕, Escape and the note icon on the bar close it for every bar; the tab remembers that. Its text goes in as text only.

## Consequences

- The person tunes a take in place, and Keep writes exactly what they saw.
- No style, class or attribute ever goes on the app's elements: the option moves the take's code, and the page follows by HMR.
- The agent must place the markers well. A marker after a value that the code computes has no value before it: take_note refuses it, and the agent tries again. A marker inside a string, such as `"all 320ms /* onsite:speed */"`, works when the string is CSS, as in an inline style; in a string that the page prints, the comment shows on the page until Keep removes it. The prompt asks for the marker right after the value, outside the text.
- A marker that the agent writes into a file the app already had a comment of the same form in is removed on Keep too. The form is specific enough that this is unlikely.
- A refine that drops a marker but keeps the option fails at take_note, not later.
- Moving an option makes an HMR round per move: a range sends its value when the person lets go, not on every pixel of a drag.
