---
id: T-032
title: The take card and the frame bar keep their side, and cover nothing they should not
status: done
owner: agent
adr: 0013
---

## Why

The glitch hunt of 2026-12-02 (report: https://claude.ai/artifact/Wte8TRNWnME6VyNBx1hVWW) found that the placement rules ignore what is around them. `cardSpot` puts the card at the frame's right edge (card.ts:355). The bar above the frame is often wider than the element, so that spot overlaps the bar and fails, and a small width change flips the card to another side. The fallbacks (card.ts:375-399, frames.ts:245-249) do not avoid the frame itself, the frames of other asks or the panel. The bar remembers only the "below" side (layer.ts:830, frames.ts:242).

Findings (ids from the report):

- **A1 (high):** the card flies to another side when the element's width changes, such as on slider release or [O]: 519 px right and 87 px down, 39 ms after release.
- **A6:** a bar or tag covers the element of another ask (`barSpot` and `clearOf`, frames.ts:232-276).
- **A6b:** when a second ask queues, the running ask's open bar is pushed 309 px off its element (layer.ts:817-833 places the newest run first).
- **A5, B4:** the bar flips from above to below its element when the chat opens or during a scroll, and stays there.
- **A8, B5:** in a short window or on a tall element, the card lands on its own frame, then jumps 536 px; the bar jumps 236 px over the logo.
- **C6:** opening the panel makes the card jump twice. `setOpen` draws the card against the panel's old place, then `avoid()` moves the panel with no redraw (overlay.ts:1037-1041).
- **B11:** at small window sizes the card stays under the panel (card.ts:398-399 ignores the boxes to avoid).
- **A2:** a card in the narrow strip jumps 44–52 px after it appears: `narrow` stays on while the card is measured (layer.ts:883-887).
- **A7:** the card covers the element of another ask (layer.ts:878-881).
- **A10:** the row of tags shifts 34 px when the chat opens or closes, because expand comes and goes on a right-anchored bar.
- **A4:** the card slides sideways after an option click, as the element changes width.
- **B14:** at phone width the panel covers the selected element, its frame and its bar.

## Owns

`packages/overlay/src/card.ts`, `frames.ts`, the placement parts of `layer.ts` (`positionFrames`, `positionCard`, the side memory) and of `overlay.ts` (`setOpen`, `avoid`), their tests, and `test/e2e/` for new checks.

## Done when

- [x] The card's right spot starts right of both the frame and its bar. A width change of the element by up to the bar's overhang does not move the card to another side.
- [x] Every fallback spot for the card avoids its own frame, the frames of other asks, the bars and the panel. When nothing fits, the card goes where it covers the least, never inside its own frame.
- [x] A bar avoids the elements of other asks when it has room. An open bar keeps its place when a queue or fold tag appears.
- [x] A bar keeps the side it opened on, above or below, while that side still fits; it does not flip because the status line comes or goes.
- [x] The card is measured without the `narrow` class, so a strip card is placed once.
- [x] Opening or closing the panel places the card once, against the panel's final place.
- [x] The row of tags does not shift when the chat opens or closes.
- [x] Unit tests for `cardSpot` and `barSpot` cover the cases above.
- [x] Tests in `npm run check`, offline.

## Notes

### What changed

ADR 0013 holds the choices. In short:

- `card.ts` `cardSpot`: the frame and its bar count as one block. The card goes right of the block, else left, below or above. Right and left line up with the block's top, the frame's top, or just under the bar, then try the frame's own edge. A spot is free when it is in the viewport and off its own frame, every bar and tag, the frames of other asks (A7) and the panel. The narrow strip works the same way, and takes the card's height as measured at the strip's width (`heightAt`). When no spot is free, the card goes where it covers the least: a covered pixel of the panel counts 8, of a bar 4, of its own frame 2, of another frame 1, and a spot fully inside its own frame only counts when nothing else exists (B5, B11). The candidates include a card narrowed into the space beside the panel. Each spot has a key (its edge and row, such as `frame/bar`). The input is now a `CardRoom` (bars, other frames, panel), and the side "bar" became "least".
- `card.ts`: the card keeps the spot it opened on (`prefer`: side and key) while that spot is free, then that side, also narrowed. So the chat that closes, or the panel that goes, does not move it (A8).
- `frames.ts` `barSpot`: takes the side it opened on, above or below, first while it fits, and a list of boxes to avoid. A side that covers one gives way to the next side that fits and covers none, else the old order (A6).
- `frames.ts` `placeBar` (new): places a bar by its row at its widest. The status line's height and the slot of expand (`BAR_EXPAND_W`, 34 px) do not count, so the tags stay when either comes or goes (A10). The status line goes on the side away from the element when it fits; else it hides (A5). The box it returns is the bar at its widest, so the card and other bars do not move when expand comes or goes.
- `layer.ts` `positionFrames`: places the open bar first, then the tags of runs that work, folded bars and queued asks; the newest first in each (A6b). Each one avoids the other asks' outlines and the ones placed before it. The side memory now holds the side the control opened on, with its kind, and only above or below (A5, B4). It shows or hides the status line.
- `layer.ts` `positionCard`: takes the narrow class off before it measures (A2), passes the other asks' frames and the panel as a `CardRoom`, and keeps the card's spot (`cardAt`). Closing the card forgets the spot.
- `overlay.ts`: the layer's `avoid` is the panel's box at its anchor (`panelBox()`), not its box during a snap or its entrance. `snapTo()` places the layer again right after `place()`, in the same frame. So opening or closing the panel places the card once (C6).
- README: the bar's side, the status line that hides, and where the card sits.

Probe results (the glitch hunt's probes, before → after, 1280 px wide unless named):

- A1 (p4): the card flew 519 px to another side on the slider's release and on [O] → it does not move. A2: it moved 52 px 170 ms after it appeared → it is placed once.
- A6b (p7): the open bar moved 309 px when the second ask queued → it stays; the queue tag sits under its own button.
- A6 (p3): the second ask's tag and bar covered the heading of the first → they sit under the lead paragraph.
- A7 (p7): the first ask's card covered the Clear button of the second → it sits right of the first ask's bar, clear of it.
- A5 (p2, 520 px tall): the bar moved 97 px below the heading when the chat opened → it stays above; the status line hides.
- A8, A10 (p6): the card sat on its own form, then jumped 536 px when the chat closed; the tags moved 34 px → the card sits in the strip left of the form, under the bar, and stays; the tags stay.
- B5 (tall table, 1280 × 520): the card landed on the table, then jumped 536 px → it narrows into the strip under the bar.
- B11 (resize, 700 × 600 with the panel): the card sat under the panel → it narrows into the space left of the panel, above the bar.
- C6 (overlap): the card moved twice when the panel opened → once, to its final place.

T-031 merged in before the final check. Its update-in-place `draw()` keeps the bars and the card hidden in the Alt view, so their side and spot survive an Alt hold. The status line is inside the bar, so `hidden` still takes it out of the layout.

### Tests

- `packages/overlay/src/frames.test.ts`: 15 new tests, and the two old card tests moved to the new input. For `barSpot`: the side it opened on comes back after a scroll (A5, B4); it keeps off another ask's element (A6); a tag goes to another side of its element before it slides along a row (A6b). For `placeBar`: the status line above the row while the row stays; the line hides with no room (A5); the line below the row; the row stays when expand comes and goes, left of the element and at the right edge (A10). For `cardSpot`: right of the frame and its bar, and still there as the element grows by the overhang (A1); left of both, and above the bar (the 800 × 600 resize); off another ask's frame (A7); keeps the side it opened on, narrowed (A8); keeps the spot it opened on; the strip under a bar beside a tall element (B5); the height measured at the strip's width (A2); the least-cover spot left of the panel, and never inside its own frame (B11).
- `test/e2e/placement.test.ts` (new, real Chrome, 5 tests): the page records each bar's, tag's and card's style left, top and side on every frame. An option and [O] change the button's width, and the card stays (A1, A2). A second ask queues, and the open bar stays; the tag covers neither button (A6, A6b). The panel opens, and the card moves at most once, off the panel (C6). The chat opens and closes over a heading near the top: the bar stays above, the row stays, the status line hides, the card stays (A5, A10). The same with a bar left of a form: the row and the card in the strip stay (A8, A10). All 5 fail on the old code.
- `npm run check` on the branch with T-031 merged: 641 tests pass, 1 skipped.

### Rough edges

- A4: when the element grows past its bar, the card slides with the element's right edge, on the same side.
- A3 belongs to T-033: when a moved option adds the chips row, the card grows; at the viewport's bottom it moves up by that much.
- B5: when a tall element's top scrolls off, the bar still moves from above it to its left side, over the sidebar. The card now follows into the strip under the bar.
- When another ask's element appears where the card sits, the card moves off it (p3: from right of the heading to the strip left of it). That is the A7 rule at work.
- B14 is not fixed: at phone width, and at 600 × 500 with the panel open, no place is free, so the panel still covers part of the card. The card picks the place that covers the least.
- B10 (the panel and the card move in turns on resize) belongs to T-033. `snapTo()` now places the card with the panel's snap, which helps there.
- A card that opened in a narrow strip stays narrow after a wider spot frees up. It moves only when its spot and its side have no room.
- `BAR_EXPAND_W` (34 px) is expand's width plus the row's gap in `styles.ts`. A change there needs a change here.
- The weights of the least-cover rule are a guess from the glitch hunt's layouts.
- Seen once, not mine: three option writes in quick succession (ArrowRight three times on the slider), under the load of the full test run. The state held the last value, but the page showed the first for more than 10 s: a hot update was lost. The e2e test now moves the option in one step. This needs its own ticket (T-030's option writes and HMR).
