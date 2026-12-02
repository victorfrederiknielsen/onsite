---
id: T-035
title: The open panel keeps its header in place
status: done
owner: agent
adr:
---

## Why

The glitch hunt of 2026-12-02 (report: https://claude.ai/artifact/Wte8TRNWnME6VyNBx1hVWW) found that the panel is anchored at its bottom, so each height change moves its header. The thread, Changes and Export views each have their own height. All findings are low severity.

- **C8:** the header creeps up while the thread grows (342 → 542 px in 20–42 px steps) and jumps 51 px when the take bar appears.
- **N2:** switching between the thread, Changes and Export moves the header up to 188 px.
- **C9:** the thread shrinks 370 px in one frame when a run ends and its steps fold. Unconfirmed.
- **N1:** the ⋯ button closes the panel and opens the menu in its place. It reads as the panel vanishing.
- **N3:** expand opens the panel at the top right while the dock glides 1180 px across the app's header.

## Owns

`packages/overlay/src/` (overlay.ts, views.ts, styles.ts, menu.ts and their tests).

## Done when

- [x] The open panel's header stays in place while the thread grows, when the take bar appears, and when the person switches views.
- [x] The ⋯ menu opens without closing the panel.
- [x] Expand opens the panel without a long dock glide over the app.
- [x] Tests in `npm run check`, offline.

## Notes

### What changed

**The choice: one height, not a top anchor.** The ticket offered two ways to keep the header in place. A top anchor fixes the header, but the panel then grows and shrinks at its bottom. At a bottom anchor, the composer would move and the gap to the dock would change, and the panel would need room below it to grow, which is where the dock is. One height keeps the header, the composer and the dock in place. It also makes the target check (`avoid()`) use the height the panel really has, so a growing panel can no longer grow over a target later. The cost is a taller panel for a short thread (see Rough edges).

- `dock.ts`: `PANEL_H` (560 px) and `panelHeight()`: the panel's height, or the room beside the dock when the viewport has less. `overPanel()`: the menu's box over the open panel.
- `overlay.ts` `place()`: sets the panel's height on every place, so a resize follows. `PANEL_GUESS` is now `PANEL_H`.
- `styles.ts`: the body takes the room that the header, the take bar and the composer leave, and scrolls. It has no own minimum or maximum (it had 220 px and 420 px). A long draft now shrinks the body in place of growing the panel.
- **C9 is real.** After T-031 the probe showed it: when the run ended and its 13 steps folded, the thread's content went from 871 px to 220 px, the panel shrank 200 px and the header jumped 200 px. With one height the panel holds, but the reply still moved 243 px up, because a short thread sat at the top of the body. Now a short thread sits at the bottom, by the composer (`.thread { margin-top: auto }` in a column body), as in a chat. A thread at the bottom stays at the bottom, so the end of the turn stays where it was when the steps fold. The empty state and the Changes and Export views still start at the top.
- **N1:** `menu.ts` `show()` no longer closes the panel. While the panel is open, `place()` puts the menu over it, under the ⋯ in its header, inside the panel's edges (`menuSpot()`, `overPanel()`), and it drops in (`os-drop`). The panel's box comes from the anchor and the button's from its offsets, so a snap or the panel's entrance does not shift the menu. Changes and Export from the menu switch the view in the same panel: no new panel, no new entrance. Escape closes only the menu and gives the focus back to the panel's ⋯ (`focusDock()`). `setOpen()` closes the menu when the panel closes too (one line). The ⋯ buttons set `aria-expanded` when the menu opens and closes, because no render runs then.
- **N3:** `snapTo()`: while the panel plays its entrance, the dock does not glide to the new anchor. It shows there at once with a short fade (`.in`), with the panel. Later moves of the open panel, and the way back when the panel closes, still glide.

Probe results (the glitch hunt's probes, 1280 × 860, before → after):

- C8: the header moved 435 → 235 px in 20–42 px steps while the thread grew, 20 px when the composer grew with the draft, and 51 px when the take bar appeared → 0 px on every frame.
- C9: the header jumped 200 px when the steps folded → 0 px. The end of the turn moved 0 px.
- N2: the header moved to 340 px for Changes and 151 px for Export, from 384 px for the thread → it stays at 217 px through the thread, Changes, Back, Export and Escape. The panel is the same element on every frame.
- N1: the panel was gone while the menu showed → the panel stays, and the menu sits under its ⋯.
- N3: the dock glided from x = 24 to x = 1208 over about 16 frames → it shows at x = 1208 in the next frame.

### Tests

- `packages/overlay/src/dock.test.ts`: `panelHeight()` for all six anchors, also in a short window; `overPanel()` for a wide and a narrow panel.
- `packages/overlay/dev/overlay.test.ts`: a new group "the open panel keeps its header in place": one height through a run, the take bar and the three views, with the same panel and header element; the same height at a top anchor, and less after a resize to a short window. In "the dock's place": the panel that opens off the selection makes the dock fade in at the new anchor with no glide; after the entrance, the way back glides.
- `packages/overlay/dev/menu.test.ts`: "opens Changes and Export in the panel" now checks that the menu opens over the panel and Changes takes the same panel. A new test: Escape closes only the menu, the focus goes back to the panel's ⋯, `aria-expanded` follows, a right-click on the dock opens the menu over the panel too, and closing the panel closes the menu.
- `test/e2e/steady-panel.test.ts` (new, real Chrome): samples every animation frame. The header stays at one place, and the panel is one element, through a streaming run, the take bar, the fold of the steps, the ⋯ menu, Changes, Back, Export and Escape. When the steps fold, the end of the turn moves under 2 px. Expand on a frame's bar, with the dock at the top left, opens the panel at the top right, and the dock never shows between its two places. Both tests fail on the old code.
- `npm run check`: 629 tests pass, 1 skipped.

### Rough edges

- The panel is 560 px tall also with a short or empty thread. It was 342 px with an empty thread. So it covers more of the page, and the target check moves it away from a target more often.
- A short thread sits at the bottom of the body. New lines push the older ones up from the first line on, as in a chat, not only after the thread fills the body.
- When the person moves the dock from Settings > Dock position with the menu open over the panel, the menu jumps to the new place while the panel glides there.
- When the panel closes after it moved off a target, the dock still glides back to the saved anchor, also across the page. That glide shows where the dock went; it was out of this ticket's scope.
- The dock's fade on a jump is `.in` (140 ms), a bit shorter than the panel's entrance (180 ms).
- While the menu is open over the panel, the ⋯ beside the dock shows too: both buttons say the menu is open, as a render already did.
- In happy-dom no `animationend` fires, so the panel keeps `opening` in unit tests. The test that checks the glide after the entrance fires `animationend` itself.
- Overlap with the other tickets: `setOpen()` (one line, the menu closes when the panel closes), `snapTo()` (which `avoid()` calls), `place()` and `PANEL_GUESS`. T-032's `panelBox()` reads the panel's `offsetHeight`, which is now the fixed height. A test merge with main (with T-032) had no conflicts, and every test passed on it.
- Under heavy load (other checks on the same machine), a few e2e files time out in `beforeAll` in a full `npm run check`: land, note, frame and reset-playground, a different pair each run. Each passes when run again.
