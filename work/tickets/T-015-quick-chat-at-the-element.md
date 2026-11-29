---
id: T-015
title: An Alt-click with the panel closed opens a quick chat beside the element
status: done
owner: lead
adr:
---

## Why

The person, 2026-11-29: "When just alt + selecting an element, instead of opening the main chat, we should have a quick chat mode … just open a textarea (can borrow exactly the component from the chat), we don't even have to open the chat then. Chat can be expanded for more information optionally." The mock is the artifact "Onsite quick chat". The person approved it: "quick chat is great", "quick chat first".

## Owns

`packages/overlay`, `test/e2e`, `README.md`.

## Done when

- [x] With the panel closed, an Alt-click opens the quick chat beside the element, not the panel. It is the panel's composer: the same textarea, chips, takes control and Send.
- [x] The card sits below the element, else above, else outside its right or left side, else inside its bottom edge. It follows the element on scroll.
- [x] More Alt-clicks add or leave out elements. The card closes with the last one.
- [x] ⌘/Ctrl+Enter sends. The card closes and the frame (T-012) shows the run.
- [x] ↗, ⌘/Ctrl+Shift+Enter or a double tap of Alt moves the draft, the selection and the take count into the panel.
- [x] Escape or a plain click on the page closes the card. The click goes to the app. The draft stays.
- [x] With the panel open, an Alt-click adds to the panel's composer, as before.
- [x] Tests in `npm run check`, offline.

## Notes

### What changed

- `src/quick.ts`: `quickSpot` and `quickWidth`.
- `src/views.ts`: `renderQuick`. `renderComposer` puts the chips, ↗ and × in one row when the quick chat is open.
- `src/overlay.ts`: `quick`, `closeQuick`, `expandQuick`, `placeQuick` and `renderQuick`. `togglePin` opens the quick chat when the panel is closed. The page layer calls `positioned` after each move, so the card follows its element.

### Tests

- `src/quick.test.ts`: the placement rules.
- `dev/overlay.test.ts`, "the quick chat": open, add and leave out, send, expand, Escape and a plain click, double tap of Alt.
- The e2e flow test opens the quick chat and expands it. The frame and layout tests ask from the quick chat.

### Rough edges

- While a run works, the card shows Stop, as the panel does. A second ask waits for the queue (T-016).
- The quick chat has no "Pin as comment" yet. Comment mode stays in the panel.
