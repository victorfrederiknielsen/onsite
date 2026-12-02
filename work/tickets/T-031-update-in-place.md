---
id: T-031
title: The panel and the layer update in place, so nothing blinks, restarts or loses its place
status: done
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

- [x] The thread stays at the bottom while a reply streams, when it was at the bottom. When the person scrolled up, it keeps their position. A click in the panel does not move it.
- [x] The composer keeps its height while the person types during a run, and a multi-line draft keeps its lines after a run.
- [x] The spinner turns without a restart through a run.
- [x] Alt outlines, labels, the selection outline, bars, tags, the card and the toast play their entrance once, when they first appear. A redraw, a hover change, Alt release, scrolling back into view and a take switch do not replay it.
- [x] Text selected in the thread survives a run step.
- [x] Changes and Export from the ⋯ menu open with the same animation as from the header, at their final height.
- [x] An e2e test samples a streaming run and checks the thread's scroll stays at the bottom on every frame.
- [x] Tests in `npm run check`, offline.

## Notes

### What changed

**The choice.** The smallest fix sets the thread's scroll and runs `fitText()` after `place()`. That fixes C1 and C3 only. The spinner, the text selection and the entrance animations need the nodes to stay. So a render still builds a whole new tree, and a small patcher in `dom.ts` makes the tree on the page look like it. The views stay plain "build the tree" functions, with no update code for each part. The patcher is about 100 lines.

- `dom.ts`: `morph()`, `morphChildren()`, `patch()` and `same()`. A node that matches (same tag, key and first class) stays and takes the new text, attributes and children. A new node goes in; the rest go. A node that stays never moves. `h()` now adds one listener per event, which calls the element's handler of now, so a kept element takes the newer handlers. The entrance classes (`in`, `opening`) stay on a kept element and are never added to one. `style`, `data-side` and `hidden` are set by code after a render: the element keeps them. An element with `data-slot` keeps its children.
- `overlay.ts`: `renderMover()` morphs the dock and the panel. The one textarea sits in the composer's slot, so it never moves. A new panel gets `place()` before its scroll and `fitText()`. The thread follows new lines while it is at the bottom; otherwise its scroll stays. "N steps" (`toggleSteps`) never moves the thread. Back from Changes or Export finds the thread where it was. `renderLive()` updates the reply's text node and reads "at the bottom" before the text grows. The quick chat and the toast morph too; each toast has a key, so only a new toast slides in. An `animationend` listener takes the entrance classes off. `fitText()` keeps the text's own scroll.
- `menu.ts`: Changes and Export set the view before the panel opens, so the panel's entrance plays on the view. Export first loads its prompt (`prepareExport`, at most 400 ms), so it opens at its final height.
- `views.ts`: keys on turns, lines, the views and the toast. The composer's field is a slot. An icon button reads its state from the button on the page (`e.currentTarget`).
- `layer.ts` `draw()`: the drawings of the last draw are a pool by key. The draw takes again what it still needs (`keep`, `patch`) and removes the rest. Frame outlines are keyed by run and place in the frame, so an element that React replaces keeps its outline. Outlines of a frame whose element is gone for a moment stay, hidden. In the Alt view the bars, tags and the card stay, hidden, in place of being removed (D5). Alt outlines, Alt labels, the version menu, comment pins and the comment card are patched. A flash or an unblur follows an element that React replaces, by its stamp and place (D6, in `addTemp`).
- `styles.ts`: a hidden drawing of the page layer keeps its `display` and only goes invisible. Showing it again does not restart its entrance (B2, D4).
- `tooltip.ts`: after a render, the tooltip takes the words of the button that is there now, kept or new.

`position()`, `positionFrames`, `positionCard`, `setOpen`, `avoid` and `listen()` did not change (T-032, T-033, T-034).

Probe results (the glitch hunt's probes, before → after):

- C1: frames off the bottom while streaming 77 of 119 (up to 423 px) → 0 of 119. Panel elements in one run 16 → 1. After a scroll up, the place holds (223 px) through the run and after it.
- C3: the textarea's height flickered 92 → 72 → 92 while typing → it only grows. The draft's height after the run 32 px (collapsed) → 112 px.
- C4: spinner restarts 23 → 0.
- C7: Changes and Export from the menu opened at full opacity, Export grew 167 px a frame later → both pop in from opacity 0, at their final height.
- D3: Alt outlines and labels made again on each hover change and update (6 lifecycles each) → 1 lifecycle each. The selection outline 6 → 1.
- D4, D5: the bar keeps its element through a take switch and an Alt hold, with no entrance.
- D6: the card's unblur follows the new `div.kpi` to its end; before, it hid after 30 ms.
- B2: the bar faded in again (opacity 0 → 1) when its element scrolled back into view → it shows at once.

### Tests

- `packages/overlay/src/dom.test.ts` (new, 10 tests): text and attribute updates, code-owned attributes, entrance classes, handlers, slots, keyed and unkeyed lists, no moves, checkboxes.
- `packages/overlay/dev/overlay.test.ts`: a new "updates in place" group (panel, body, composer, spinner and the ask's text node stay through a run step; the textarea never moves; a fade-in never comes back; the toast; the selection outline; the Alt view's outlines and labels). In "the frame of a run": an outline stays when React replaces the framed element. "Gives way to the Alt view" now checks that the bar stays, hidden, and comes back as the same element.
- `packages/overlay/dev/menu.test.ts`: Export waits for its prompt, then opens.
- `test/e2e/steady.test.ts` (new, real Chrome): samples every animation frame of a streaming run. The thread is at the bottom on every frame, with one panel and one spinner. After a scroll up, the place holds through the run, through a click on Takes, and after the run. It fails on the old code.
- `npm run check`: 621 tests pass, 1 skipped.

### Rough edges

- When React replaces the framed element, the frame's outlines and bar hide for one frame. The layer finds the new element at the next redraw, a frame later. They come back without an entrance. Finding the element in the same frame belongs to T-033.
- "N steps" on the last turn, with the thread at the bottom, no longer scrolls down to the steps: a click never moves the thread. The person scrolls to see them.
- When a run ends and its steps fold, the browser's scroll anchoring decides where the thread lands. It jumps neither to the top nor to the bottom.
- Export from the menu opens up to 400 ms later, while its prompt loads.
- The card's entrance was checked by its code path, not by a probe: the probes' takes had no note.
- Text selection was checked as "the text node stays" (unit test), not with a real selection in Chrome.
- Under reduced motion no `animationend` fires, so `in` and `opening` stay on their elements. That is harmless: there is no animation, and a snap does not animate either.
- The CSS that keeps a hidden drawing's `display` names each kind of drawing. A new kind of drawing in the page layer needs a line there.
- A render cannot remove `style`, `data-side` or `hidden` by leaving them out. Code that sets them also clears them.
- The bar's children (`keepCtl`) are still new elements at each draw; the spinner on a tag keeps one clock, as before.
