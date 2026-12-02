---
id: T-043
title: The thread shows what the person is working on, and the panel's views fit their buttons
status: done
owner: agent
adr:
---

## Why

The round-2 glitch hunt (2026-12-02, report https://claude.ai/artifact/BBJrPhe2tatTan7idWjob4) checked T-031 (update in place) and T-035 (one panel height). Both hold; these are what they left:

- **C2-3 (medium, T-035):** typing a multi-line draft hides the end of the newest reply under the composer: the composer grows 88 px and the body shrinks from below; nothing keeps the thread at the bottom (overlay.ts:416-421; styles.ts:275).
- **C2-4 (medium, T-035):** Export's "Copy prompt" is below the fold when a take bar shows: 408 px of content in a 342 px body; the prompt is a 210 px scroll area inside the scrolling body (dock.ts:36; styles.ts:275, 349).
- **C2-2 (medium):** the Changes view jumps to its bottom when a diff opens: the row the person clicked moves 205 px up. "At the bottom" applies to every view, and a view that fits counts as at the bottom (overlay.ts:2249, 2294).
- **C2-5 (medium):** a new ask sent while scrolled up stays out of view for the whole run; only Stop shows that a run started (`send()`, overlay.ts:1569).
- **C2-6 (low):** a word selected in the streaming reply is lost at each new piece of text: `text.data = this.live.text` replaces the text node (overlay.ts:2345); `appendData` keeps it.
- **C2-7 (low):** a reader scrolled up loses their place when the steps fold at the run's end: the live `p.reply` becomes a new `div.reply` (views.ts:339, 345) as about 450 px of steps go, and scroll anchoring loses its anchor.
- **C2-8 (low):** Escape right after Export in the menu is ignored, and Export opens anyway 20–50 ms later; the menu closes before the prompt loads (menu.ts:264-266; overlay.ts:961).
- **C2-9 (low):** switching diffs keeps the old diff's scroll: `pre.diff` has no key (views.ts:569).
- **C2-10 (low, unconfirmed):** the tooltip said "Queue" while the focus was on Stop (seen once, before T-038). Check after T-038.
- Known: the empty panel is a mostly blank 560 px (the empty state sits at the top); at 1280×340 the thread is 59 px tall.

Probes and data: `/private/tmp/claude-502/-Users-victornielsen-Documents-onsite/01e98fd7-9104-407b-ad38-1537f19378d7/scratchpad/qa2/c/probes/` (m1, m2, r1, r2, u1, u2, v3 and others; `summary.json`).

## Owns

`packages/overlay/src/` (overlay.ts `renderMover`, `renderLive`, `send()`, the composer's input; views.ts the thread, Changes and Export; menu.ts `openTab`; styles.ts; and their tests), `test/e2e/` for new checks.

## Done when

- [x] A thread at the bottom stays at the bottom when the composer grows or shrinks.
- [x] Export's buttons are always in view: the body does not hide them (for example, the actions stick to the bottom, or the prompt shrinks to fit).
- [x] The stick-to-bottom rule applies to the thread only; opening a diff in Changes keeps the clicked row where it is.
- [x] Sending an ask scrolls the thread to it.
- [x] The live reply appends its text, so a selection in it survives new text.
- [x] A reader scrolled up keeps their place when the steps fold.
- [x] Escape right after Export in the menu cancels it; nothing opens after the person has moved on.
- [x] A new diff opens at its top.
- [x] The empty panel shows its empty state in a way that does not read as blank (for example, centred with the composer's hint), and C2-10 is checked.
- [x] Tests in `npm run check`, offline.

## Notes

### What changed

**The choice: keep a part in place, not a scroll offset.** The thread had two rules: follow the bottom, else keep `scrollTop`. Chrome's own scroll anchoring does not help here: the steps fold and the live `p.reply` becomes a new `div.reply`, so it loses its anchor. Now a render reads the parts at the top of the thread's view first: each turn's ask, reply and status, and each line between turns, with their distance from the body's top. After the morph, the first part that is still there goes back to that distance. A step counts only as the first part, because the steps fold. The reply is found by its place in its turn (`.reply`), so the new `div.reply` takes the place of the live `p.reply`.

- `overlay.ts` `renderMover()`: "stick to the bottom" applies to the thread only (C2-2). A view that fits no longer counts as at its bottom when it is Changes or Export. When the thread is not at its bottom, `readPlaces()` and `keepPlace()` keep the reader's part in place (C2-7). A click that holds the scroll (`toggleSteps`) still never moves the thread.
- `overlay.ts` `fitText()`: a thread at its bottom stays at its bottom when the textarea grows or shrinks; else its scroll stays (C2-3). The composer's input calls `fitText()`, so typing, pasting and deleting all count.
- `overlay.ts` `send()` and `glideDown()`: after Send from the panel, the next render that shows the new ask scrolls the thread to its bottom (C2-5). The glide takes 240 ms (`MOTION.glide`) and aims at the bottom on each frame, so it follows a reply that grows meanwhile. With reduced motion (`reducedMotion()`) it jumps. It stops when the panel closes or another view opens. An ask sent from Changes or Export also glides, once the panel is back on the thread.
- `overlay.ts` `renderLive()` and `dom.ts` `morph()`: text that only grows takes the new piece with `appendData`, so a selection in it holds (C2-6). Other text is set whole, as before.
- `menu.ts` `openTab()`: while Export waits for its prompt, a key other than Shift, Control, Alt, Meta or Caps Lock, or a pointer down anywhere, cancels it (C2-8). Escape only cancels: `key()` takes it, so it does not close the panel too.
- `views.ts`: `pre.diff` has the key `diff-<take>-<file>`, so another diff is a new element and opens at its top (C2-9). The Export view has the class `export`.
- `styles.ts`: the Export view is as tall as the body. Its prompt has no 210 px cap; it shrinks to the room that is left, down to 56 px. In a panel too short for even that, the buttons stick to the bottom of the body (C2-4). The empty state sits in the middle of the body, centred, at most 300 px wide. The words stay as they were.
- `views.ts` `renderChips()` (after the merge of T-041, from the lead's note): a chip's key is `p-<stamp>-<n>`, where n counts the chips with that stamp. Two selected items of one list had one key (T-038's rough edge); now each has its own.
- **C2-10 checked:** with T-038 the focus stays on Queue when a queued ask starts, and the tooltip says Queue. The round-2 keys probe (K4) no longer shows the tooltip of one button with the focus on another.

Probe results (the round-2 probes, 1280 × 860, before → after):

- C2-3 (M2): five lines in the draft: gap 0 → 88 px, the end of the turn 74 px under the composer → gap 0, the end of the turn 14 px above the body's bottom.
- C2-4 (V3): Copy prompt at 673–709 px with the body ending at 657 px; body content 408 px in 342 px → Copy prompt at 607–643 px; the body content fits (342 px in 342 px); the prompt is 144 px tall.
- C2-2 (R2): the clicked row moved 205 px up when its diff opened → 0 px.
- C2-5 (U2): the new ask sent from the top stayed at y = 1447 px, below the body (ends at 657 px) → it glides into view over 14 frames (about 220 ms) and sits at y = 546 px.
- C2-6 (R1): the selected word "heading" → "" at the next piece of text → "heading" kept.
- C2-7 (U1, reading "Sentence 3:"): the line moved 205 px up when the steps folded → 26 px. The rest is not room: the thread is at its top (`scrollTop` 0), and the folded steps leave no content above the reply. With a turn above it (the new e2e test), the line moves under 2 px; the old code moved it 154 px.
- C2-8 (E): Escape right after Export: Export opened anyway 5 of 5 times → 0 of 5. With the export 200 ms slower, a click on Select right after Export → Export does not open.
- C2-9 (R2): another diff kept the first diff's scroll (120 px) → it opens at 0.
- Empty panel: the empty state sat at the top of the body, 142 px above its middle → in the middle (under 4 px off).
- Steady frame times with 21 asks (M4): median 16.7 ms, p95 16.7 ms, no frame over 50 ms, as before.

### Tests

- `test/e2e/thread-view.test.ts` (new, real Chrome, FakeAgent with gates, 7 tests): the empty state in the middle of the body; a pasted five-line draft and a typed line keep a thread at its bottom (and the end of the turn above the composer); a reader's line moves under 2 px when 16 steps fold; a new ask sent from the top is in view and the thread is at its bottom; a double-clicked word in the live reply stays selected when the next text arrives; in Changes the clicked row does not move when its diff opens, and another diff opens at scroll 0; Export's Copy prompt is inside the body with the take bar, and Escape right after Export (with a 200 ms slower export) opens nothing, twice. All 7 fail on the old code, each on its own finding (88 px gap, 154 px move, ask at 1402 px, selection "", row 108 px, Copy prompt 52 px under the body, 142 px off the middle).
- `test/e2e/steady.test.ts`: the last check changed. It said the thread jumps neither to the top nor to the bottom when the steps fold. Now the reader looks at the steps with the reply under them; after the fold the reply's top is still in the body's view, and the thread is not at its bottom. On the old code the reply's top went 102 px above the view.
- `packages/overlay/dev/menu.test.ts` (1 new): with a slower export, Escape, a pointer down and a key each cancel Export, and the panel stays on the thread; Shift alone does not, and Export opens with its prompt. It fails on the old code.
- `packages/overlay/src/dom.test.ts` (1 new): a text that grows takes `appendData` with the new piece only, and the node stays. happy-dom keeps a range either way, so the test checks the call; it fails on the old code.
- `npm run check`: 766 tests, 1 skipped, after the merge of main with T-036 and T-041. In the last two runs, 765 passed; recovery timed out in its `beforeAll` (load average 45) and passes when run alone.

### Rough edges

- When the folded steps leave no content above the reply, the reader's line still moves up by that much (26 px in U1). Only a spacer above the thread could keep it, and that would leave empty room at the top.
- Keeping the reader's part in place also applies while a run streams. When the reader reads the live reply and a new step lands above it, the reply stays and the steps scroll up under the top of the view. Before, the reply moved down one step's height.
- The live reply is plain text, and the final reply is Markdown. When the reply is the kept part, lines inside it can move a few pixels when it turns into Markdown (paragraph gaps).
- The glide does not stop when the person scrolls with the wheel during its 240 ms.
- An ask from a preset in the menu or from a take's card does not glide: only Send from the panel does.
- A click right after Export cancels it only while the prompt loads (20–50 ms, at most 400 ms). A click after Export opened is a click in the Export view.
- At 1280 × 340 the body is 28 px tall in Export with the take bar, so the 36 px button row cannot fit. It sticks to the top of the view and the take bar covers part of it. The short window is the known rough edge; this ticket did not change the panel's height.
- A word selected in the live reply is still lost when the run ends: the live `p.reply` becomes a new `div.reply` with Markdown.
- Overlap with other tickets: `renderMover()` (the stick, the places and the glide; T-041 changes `listen()` and selection code, not this), `fitText()`, `send()`, `renderLive()`, `dom.ts` `morph()` (the text-node branch only), `menu.ts` `openTab()` and `key()` (one early return), `styles.ts` `MOTION` (one new entry after `snap`), the Export and empty-state rules. The `.body` `overscroll-behavior` rule (T-040) did not change.
- Under heavy load (load average 45–200, other agents' checks), `npm run check` timed out in `beforeAll` in up to 19 e2e files at once (Chrome or Vite took over 10 s to start), recovery most often. No run had an assertion fail. Each file passes when run alone. A timed-out `beforeAll` leaves a `test/e2e/.tmp-app-*` folder, which the lint then checks; delete it before the next run.
- An overlay still renders after `destroy()` when a `loadExportSoon()` answer comes in late. The new menu test waits for it; the overlay itself does not guard against it.
- Biome checks `test/e2e/.tmp-*` probe folders too: keep probes outside the repository, or move them out before `npm run check`.
