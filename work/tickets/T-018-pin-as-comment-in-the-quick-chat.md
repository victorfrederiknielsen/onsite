---
id: T-018
title: The quick chat can pin its text as a comment, and Comment mode goes
status: done
owner: lead
adr:
---

## Why

Proposed on 2026-11-29 with the quick chat; mock in the artifact "Onsite pin as comment". The person, 2026-11-29: "Correct, and I like the comment bubble. It makes it clear there is text to see." Decided: the quick chat and the panel's composer get **Pin as comment** (the speech-bubble icon) beside Send; Comment mode, its button in the panel's modes row and the C key go; the shortcut is ⌥↵ (⌘↵ stays Send, ⌘⇧↵ stays Open in the chat).

## Owns

`packages/overlay`, `README.md`.

## Done when

- [x] The quick chat and the panel's composer have Pin as comment (speech-bubble icon, ghost button) beside Send. ⌥↵ pins. It needs text; it starts no run, so it also works while a run works.
- [x] With more than one element selected, the comment pins on the first one, and the hint says which.
- [x] Comment mode, its button in the panel's modes row, the C key and the comment-only composer state go. The README, the keyboard table and the dock's tooltip follow.
- [x] The comment keeps today's behaviour: a numbered pin, its card (Add to the ask, Resolve), the Comments list in Changes, the export.
- [x] Tests in `npm run check`, offline.

## Notes

### What changed

- `src/overlay.ts`: `canPin` and `pinComment` take the place of `addComment`. `pinComment` pins the draft on the first selected element with `POST comment`, then clears the draft and the selection, closes the quick chat and shows "Comment 3 pinned · it starts no run". The panel stays open. With no element selected, ⌥↵ says to choose one first. `Mode` is "idle" or "select"; `commentTarget`, the C key and the comment branch in `onClick` are gone.
- ⌥↵ and the Alt key: the textarea's keydown pins on Enter with Alt and no ⌘/Ctrl, and calls `preventDefault`, so no new line goes in. `onKey` already counts a key pressed with Alt as no tap, so ⌥↵ never toggles the panel. In the composer, the Alt view now waits 400 ms (`ALT_WAIT_TYPING`) instead of 150 ms (`ALT_WAIT`), so ⌥↵ does not flash it. If Alt was held long enough to show it, ⌥↵ hides it (`dropAltView`).
- `src/views.ts`: `renderComposer` puts the hint first, then the buttons in an `.acts` group: Takes, **Pin as comment** (ghost, `ICONS.comment`, `data-pin-comment`, `aria-keyshortcuts="Alt+Enter"`), then Send or Queue. While a run works, Stop moves before the hint, so the buttons keep one row in the quick chat. The hint names both shortcuts: "⌘↵ send · ⌥↵ pin", "⌘↵ queue · ⌥↵ pin · it builds on Take 1", and "⌥↵ pins on ProjectCard" with more than one element. The hint has the full text as its title. The button's title says where the comment goes. The placeholder is "Say what to change, or leave a note". The modes row has Select and Changes only. The dock's tooltip row reads "Comment · type, then ⌥ + ↵".
- `src/layer.ts`: `commentTarget` and its box are gone.
- `src/styles.ts`: one block in the composer's styles. The bar wraps: the hint takes its own line when the buttons need the room. The quick chat hides the word "Takes" (the group keeps its label "Takes to make").
- `README.md`: the Comment section and the keyboard table.

### Tests

- `dev/overlay.test.ts`, "the overlay": no Comment mode and no C key; Pin as comment in the panel (needs text, sits left of Send, the page context, no run, the panel stays, the toast); the first of two elements and the hint "pins on ProjectCard"; both shortcuts in the hint, idle and while a run works; a pin while a run works never queues; ⌥↵ with no selection.
- `dev/overlay.test.ts`, "the quick chat": two ⌥↵ pins in a row close the card, and neither opens the panel nor shows the Alt view, even after its wait; ⌥↵ after a long hold of Alt hides the Alt view.
- The dock tooltip test checks the new Comment row. The T-022 hint tests read the words after the shortcuts.
- `test/e2e/flow.test.ts` pins from the quick chat with ⌥↵ in a real Chrome: the pin shows, no run starts, and the panel and the Alt view stay closed. Then the comment shows in Changes and in the export, as before. `test/e2e/showing.test.ts` checks the end of the quick chat's hint.

### Rough edges

- In the quick chat, the hint often ends in an ellipsis while a run works ("…it starts when the run before it ends"). Its title holds the full text.
- The bar now wraps in the panel too: the hint sits on its own line above the buttons. It no longer shares a row with Send.
- A hold of Alt to peek at the changes takes 400 ms when the textarea has the focus, which it has whenever the panel is open. The Changes button in the modes row still shows the view at once.
- The toast's number comes from the state when it has arrived, else from the count of comments plus one.
