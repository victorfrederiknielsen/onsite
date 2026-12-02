---
id: T-031
title: The panel and the layer update in place, so nothing blinks, restarts or loses its place
status: next
owner: agent
adr:
---

## Why

The person asked for tests that find "glitchy, scrolling, UI moving from one place to another". The glitch hunt of 2026-12-02 (report: https://claude.ai/artifact/Wte8TRNWnME6VyNBx1hVWW) found that each state update rebuilds the whole panel (`renderMover`, overlay.ts) and every outline, bar and label in the layer (`draw()`, layer.ts). New nodes replay their entrance animation, the spinner restarts, the text selection drops, and the thread loses its scroll.

Findings (ids from the report):

- **C1 (high):** the thread does not follow a streaming reply, and after a run it sits at the top. The thread's scroll is set before `place()` gives the new panel its width (overlay.ts:2051 against 2014), so the browser clamps it. 77 of 119 frames were off the bottom, by up to 423 px.
- **C2 (high):** a click in the panel (Takes ×N, Select, "N steps") moves the thread from 1541 to 1037.
- **D3 (high):** the Alt view, the Changes view and the selection outline blink on every hover change and every update (layer.ts:243-248, 609-656).
- **C3:** the composer's height flickers while the person types during a run, and a multi-line draft collapses to one line. `fitText()` runs before `place()`.
- **C4:** the "Working on take N" spinner restarts on every step.
- **D4:** a take switch that replaces the framed element blinks the frame and replays the bar's entrance.
- **B2:** the bar and the card fade in again each time their element scrolls back into view. Setting `hidden` restarts `os-in`.
- **A9:** the toast slides in again on every render.
- **D5:** releasing Alt replays the entrance of every bar and tag.
- **D6:** the take-switch unblur is cut short when the switch replaces elements.
- **C7:** Changes and Export from the ⋯ menu open with no animation; Export grows 167 px a frame later.
- **C5:** text the person selected in the thread is lost at the next step.

## Owns

`packages/overlay/src/` (overlay.ts, layer.ts, views.ts, styles.ts, menu.ts and their tests), `test/e2e/` for new checks.

## Done when

- [ ] The thread stays at the bottom while a reply streams, when it was at the bottom. When the person scrolled up, it keeps their position. A click in the panel does not move it.
- [ ] The composer keeps its height while the person types during a run, and a multi-line draft keeps its lines after a run.
- [ ] The spinner turns without a restart through a run.
- [ ] Alt outlines, labels, the selection outline, bars, tags, the card and the toast play their entrance once, when they first appear. A redraw, a hover change, Alt release, scrolling back into view and a take switch do not replay it.
- [ ] Text selected in the thread survives a run step.
- [ ] Changes and Export from the ⋯ menu open with the same animation as from the header, at their final height.
- [ ] An e2e test samples a streaming run and checks the thread's scroll stays at the bottom on every frame.
- [ ] Tests in `npm run check`, offline.

## Notes

### What changed

### Tests

### Rough edges
