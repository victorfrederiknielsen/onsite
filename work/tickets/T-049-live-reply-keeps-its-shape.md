---
id: T-049
title: The live reply keeps its paragraphs, and the panel's small edges hold
status: done
owner: agent
adr:
---

## Why

The round-3 glitch hunt (2026-12-03, report https://claude.ai/artifact/QvMaTgUf7JHQxfuwxytdek) confirmed T-043 and T-038 (C2-1 to C2-10 fixed) and T-039 (the logo always ends formed, 0 animation frames after a run). What is left:

- **C3-2 (medium, since the first commit):** the live reply has no paragraph breaks. While it streams, `\n\n` paragraphs and "- item" lists run together into one block ("- item one - item two Paragraph 3:"). When the run ends, the Markdown reply is 45–103 px taller: with the reader at the bottom, paragraph 1 moves 103 px up; scrolled up 26 px, paragraph 5 moves 103 px down. Cause: `pre-wrap` is on `.reply p` only (styles.ts:336), and the live element is `p.reply` itself (views.ts:351-353).
- **C3-4 (low):** a wheel scroll during the 240 ms glide after Send makes the thread shake: 5 reversals of 45–120 px in about 230 ms, and it ends 120 px from its bottom. `glideDown()` (overlay.ts ~2611-2631) sets `scrollTop` on every frame.
- **C3-5 (low, from before):** Escape in the panel's textarea closes the panel, and the focus falls to `<body>`; Enter then does nothing. `overlay.ts` ~1118 calls `setOpen(false)` with no `focusDock()`.
- **C3-6 (low):** switching Working animation to Pulse during a Relay run shows the dot's pulse for 18 frames (about 300 ms) while the brackets still travel to their corners. `logo.ts` ~204 turns `pulse` on as soon as the rule changes.
- **C3-7 (low):** at 1280 × 340 in Export with a take bar, the composer's bottom 13 px are cut off (composer 202–269, panel ends at 256). The thread view at the same size fits.
- **C2-5 rest (low):** an ask from a preset in the menu, or from a take's card, does not glide into view (the ask sits at y 2357).
- **C2-6 rest (low):** a word selected in the live reply is lost when the run ends (the live `p.reply` becomes a new `div.reply`). Fix it if the C3-2 change makes it cheap.

Probes and data: `/private/tmp/claude-502/-Users-victornielsen-Documents-onsite/01e98fd7-9104-407b-ad38-1537f19378d7/scratchpad/qa3/c/probes/` (live, markdown, thread2 G1, escape, logo L1).

## Owns

The thread parts of `packages/overlay/src/views.ts` (the live and final reply), `styles.ts` (the reply and Export rules), the thread parts of `overlay.ts` (`renderLive`, `glideDown`, `send()` from presets and the card, the Escape handler), `logo.ts`, their tests, `test/e2e/thread-view.test.ts`, `working-logo.test.ts` and new checks. Do not change the toast (T-045) or placement code (T-044).

## Done when

- [x] The live reply shows paragraph breaks and list lines as they stream, and the switch to the Markdown reply moves a reader's line by less than 8 px (at the bottom and scrolled up).
- [x] A wheel or touch scroll during the glide stops the glide; the person's scroll wins.
- [x] Escape closes the panel and puts the focus on the dock.
- [x] A switch of the Working animation during a run shows the pulse only once the brackets sit on their corners.
- [x] At 1280 × 340 in Export with a take bar, the composer is not cut off.
- [x] An ask from a preset or from a take's card glides into view as an ask from Send does.
- [x] Tests in `npm run check`, offline.

## Notes

### What changed

**The choice: the live reply is the final reply, rendered as it grows.** The ticket offered two ways. `white-space: pre-wrap` on the live element keeps the line breaks, but a paragraph gap is still a blank line (21 px) and not the final reply's 8 px margin, and code spans and code blocks would still change shape at the end. So the live reply now goes through the same renderer as the final reply (`text.ts`, `renderReply`), on each piece of text. That renderer puts everything in as text nodes, so no text from the agent becomes HTML. The live reply and the final reply are both `div.reply` with the same blocks, so at the end of the run `morph()` keeps the element and its paragraphs. Only the caret goes.

- `views.ts`: `liveReply(text)` gives the live reply's blocks: the paragraphs, lines and code blocks of `renderReply`, with the caret at the end of the last block (or alone in a `p` before any text). While the run works, the turn shows `div.reply[data-live]` with them; after it, `div.reply` with `renderReply`.
- `overlay.ts` `renderLive()`: morphs the live reply's children to `liveReply()`. The paragraphs that stay stay, and a text that grows takes only its new piece (`appendData`, T-043), so a selection in it holds.
- `dom.ts` `morph()`, the text branch: a text that changes in another way now changes only after the start it keeps (`replaceData`). A reply that loses its last space at the end of the run keeps a selection before it (C2-6).
- `styles.ts`: the caret takes no room on its line (`margin-right: -9px`), so no line wraps for it, and none moves when it goes.
- `overlay.ts` `glideDown()` and the new `stopGlide()`: a `wheel`, `touchstart` or `pointerdown` in the thread stops the glide (C3-4). The listeners go when the glide ends or stops.
- `overlay.ts` `ask()` and `refine()`, the new `glideToNextAsk()`: the glide to the new ask is set here, not in `send()`, so an ask from a preset in the menu and from a take's card glide as Send does (C2-5). A refused ask clears it. With the panel closed, nothing waits.
- `overlay.ts`, the Escape handler: when Escape closes the panel, the focus goes to the dock (`focusDock()`), so Enter opens the panel again (C3-5).
- `logo.ts` `LogoMotion`: `pulse` is true only while no move runs. A new `rest` callback (third constructor argument) runs when the brackets come to rest and the dot should pulse; the overlay renders then (C3-6).
- `styles.ts`: in a window of 400 px or less, the panel's body has 4 px of padding at its top and bottom, not 14 px. The padding is the least the body can shrink to, so Changes and Export with the take bar leave the composer room (C3-7).

Probe results (the round-3 probes, 1280 × 860 unless named, before → after):

- C3-2 (live, markdown): the live reply 147 px tall with no breaks, the final reply 192 px → the live reply 192 px, paragraphs with `pre-wrap`. Reader at the bottom: paragraph 1 moved 103 px up and paragraph 3 66 px up → 0 px each. Reader scrolled up at paragraph 1: paragraph 3 moved 37 px and paragraph 5 103 px down → 0 px each. With steps above the reply, the same.
- C2-6 (new probe): "heading" selected in the live reply → "" after the run → "heading".
- C3-4 (thread2 G1): 5 reversals of 45–120 px, the thread ended 120 px from its bottom → the glide stops at the first wheel tick (0 → 83 → 92 → 0 px), and the thread ends at its top, where the wheel took it.
- C3-5 (keys K-d, new probe): the focus on `<body>`, Enter did nothing → the focus on the dock, Enter opens the panel.
- C3-6 (logo L1): 18 frames of the pulse while a bracket was off its corner → 0.
- C3-7 (markdown, thread2 X1, 1280 × 340, Export with the take bar): the composer at 202–269 px with the panel ending at 256 px → 188–255 px. The body is 14 px tall, from 28 px.
- C2-5 (thread2 P1, new probe): the preset's ask at y 2357 (body 270–708) → 521, the thread at its bottom. The card's ask at y 858 (body 270–657) → 547, the thread at its bottom.

### Tests

- `test/e2e/live-reply.test.ts` (new, real Chrome, FakeAgent with gates, 5 tests): the live reply has six paragraphs with `pre-wrap` and the list's two lines, and the end of the run moves paragraphs 1, 3 and 5 by under 8 px, at the bottom and scrolled up with six steps above; a wheel during the glide: the thread never goes down after the first wheel tick and ends over 300 px from its bottom; asks from a preset and from a take's card are in view with the thread at its bottom; Escape puts the focus on the dock and Enter opens the panel; at 1280 × 340 in Export with the take bar, the composer ends inside the panel. On the old code the paragraphs test fails (no `p` in the live reply), the wheel test fails alone (9 frames that go down after the wheel), and the Escape test fails alone. The preset, card and short-window tests failed there only after the first test had failed; the probes above give their old numbers.
- `test/e2e/thread-view.test.ts`: the selection test finds the word in the live reply's first paragraph, and the word stays selected after the run ends.
- `test/e2e/working-logo.test.ts` (1 new): during a Relay run, Pulse is picked in the frame where a bracket leaves its corner; no frame shows the pulse while the logo is not formed, and the pulse shows after. It failed in 4 of 5 runs on the old code: the move left after the pick is short, sometimes one frame.
- `packages/overlay/src/logo.test.ts` (1 new): with a fake clock, a switch to Pulse mid-hop: no pulse and no `rest` call until the hop ends; then one call and the pulse; a run that ends mid-move calls nothing.
- `packages/overlay/dev/overlay.test.ts` (1 new, 1 extended): the live reply streams three paragraphs, the list's lines and a code span, with one caret at the end of the last paragraph; when the run ends the reply is the same element with the same first text node, and the caret is gone. Escape that closes the panel puts the focus on the dock.
- `packages/overlay/src/dom.test.ts` (extended): a text that loses its end takes `replaceData` after the start it keeps, and the node and the selection stay.
- `packages/overlay/dev/menu.test.ts` (changed): after a switch to Pulse, the test waits for the relay to stop, then for the pulse. It checked the pulse at once before.
- `npm run check`, after the merge of main: 78 files, 804 tests passed, 1 skipped. The run before it timed out in `beforeAll` in 8 e2e files (load average 35–84) with no assertion failed; those 8 files passed when run again alone.

### Rough edges

- In a real run with text in more than one turn, the live reply shows every turn's text, and the stored reply is the last turn's only (`claude.ts`, `finalReply`). At the end of such a run the earlier paragraphs go, so lines below them move up. That is a change of content, not of shape; this ticket did not change what the reply keeps. The fake agent has one turn.
- The live reply is parsed again on each piece of text. Replies are short, so this costs little.
- While text streams, an unclosed `` ` `` or `**` shows as itself until its closing mark arrives; then the text becomes code or bold. A selection inside that text is lost then. An unclosed ``` shows as a code block at once.
- A pointer down in the thread during the 240 ms glide also stops it, such as a click on "N steps". That is the person's own action, so it wins too.
- The short-window rule uses the window's height (400 px or less), not the panel's room. By the rows' heights, at 1280 × 330 Export with the take bar would still cut the composer by about 4 px (not measured). A longer draft or chips in the composer need more room too.
- After a switch to Pulse, the pulse waits for the move in progress: up to 380 ms with Corner hops, and for a Relay lap's settle. The setting shows Pulse at once.
- Overlap with other tickets: `overlay.ts` `ask()` and `refine()` (one call each, plus one in each catch), `glideDown()`, the new `stopGlide()` and `glideToNextAsk()`, `send()`, `renderLive()`, the Escape handler's last branch, the `LogoMotion` constructor call, `destroy()` (one line); `dom.ts` `morph()` (the text branch only); `views.ts` `renderTurn()` (the reply) and the new `liveReply()`; `styles.ts` `.caret` and one `@media (max-height: 400px)` rule after the panel's body rules. Not touched: `card.ts`, `cardSpot`, `quick.ts`, `layer.ts`, `pill.ts`, `dock.ts`, the toast.
- Under heavy load (load average 50–75, other agents' checks), `npm run check` timed out in `beforeAll` in up to 9 e2e files at once. No assertion failed in them; each passed when run again alone.
