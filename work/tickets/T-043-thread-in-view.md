---
id: T-043
title: The thread shows what the person is working on, and the panel's views fit their buttons
status: doing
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

- [ ] A thread at the bottom stays at the bottom when the composer grows or shrinks.
- [ ] Export's buttons are always in view: the body does not hide them (for example, the actions stick to the bottom, or the prompt shrinks to fit).
- [ ] The stick-to-bottom rule applies to the thread only; opening a diff in Changes keeps the clicked row where it is.
- [ ] Sending an ask scrolls the thread to it.
- [ ] The live reply appends its text, so a selection in it survives new text.
- [ ] A reader scrolled up keeps their place when the steps fold.
- [ ] Escape right after Export in the menu cancels it; nothing opens after the person has moved on.
- [ ] A new diff opens at its top.
- [ ] The empty panel shows its empty state in a way that does not read as blank (for example, centred with the composer's hint), and C2-10 is checked.
- [ ] Tests in `npm run check`, offline.

## Notes

### What changed

### Tests

### Rough edges
