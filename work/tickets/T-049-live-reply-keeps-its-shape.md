---
id: T-049
title: The live reply keeps its paragraphs, and the panel's small edges hold
status: doing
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

- [ ] The live reply shows paragraph breaks and list lines as they stream, and the switch to the Markdown reply moves a reader's line by less than 8 px (at the bottom and scrolled up).
- [ ] A wheel or touch scroll during the glide stops the glide; the person's scroll wins.
- [ ] Escape closes the panel and puts the focus on the dock.
- [ ] A switch of the Working animation during a run shows the pulse only once the brackets sit on their corners.
- [ ] At 1280 × 340 in Export with a take bar, the composer is not cut off.
- [ ] An ask from a preset or from a take's card glides into view as an ask from Send does.
- [ ] Tests in `npm run check`, offline.

## Notes

### What changed

### Tests

### Rough edges
