---
id: T-029
title: The panel shows the thread and the takes, with no tabs, labels or extra chrome
status: done
owner: agent
adr:
---

## Why

The person, 2026-12-01: "I think most of the information in the chat here is not really that useful. Select can just be the icon, thread/changes/export bar we can probably get rid of. Export is already in the contextual menu. Theme can just be in settings." And: "remove information as much as possible".

The cuts were picked in the artifact "Quiet panel" (https://claude.ai/artifact/BoRWt1FMpqQUXwv4cNpgvu, source `design/mocks/quiet-panel.html`). Seven cuts are on. Four stay as today: the run line, the "Skipped" line with Undo, the error text, and full replies.

Start after T-028 is merged: the panel's take bar uses T-028's tags.

Not in this ticket: the thread's content. The person, 2026-12-01: "The chat itself we will go through later, toolcalls can be condensed, or merged after done, they have much less historical context." A later ticket covers the replies, the run line and the steps.

## Owns

`packages/overlay` (views.ts, menu.ts, styles.ts, icons.ts, words.ts), `test/e2e`, `README.md`, `design/mocks/quiet-panel.html`.

## Done when

- [x] **No tabs.** The Thread · Changes · Export tablist goes. The panel shows the thread. Changes and Export open from the ⋯ menu, as today, over the thread, with a back arrow to the thread. Escape also goes back. The menu's Changes item shows the count of changes as its hint, where the tab showed it.
- [x] **One header row:** Select icon, Changes icon, space, ⋯, close. Nothing else.
  - **Select** is the cursor icon. Its tooltip gives the name and ⌥.
  - **Changes** is the dashed-square icon. Its tooltip gives "Changes" and "hold ⌥".
  - Both keep their pressed state, aria-label and keys.
- [x] **No logo and no scheme switch in the header.** The scheme stays in Settings (the Scheme row is there already). The empty part of the header moves the panel by drag. Moving it with Shift and an arrow key still works from the keyboard.
- [x] **No file chip under the person's message.** The frame on the page shows the element.
- [x] **The panel's take bar is T-028's bar:** `[O] | [1] [2]  ✕ ✓`, with the same tag states, tooltips and ⌥O. No "Original", "Skip" or "Keep N" buttons with text or backgrounds. (The look, the tooltips and the shown, skipped and stale states are here. ⌥O and the waiting and writing states come with T-028 at the merge: see Rough edges.)
- [x] **Short composer hints,** at most four words, such as "Refine take 1".
- [x] Unchanged: the run line ("Take 1 · 1 file · 15.8 s · $0.11 · 2 steps"), the "Skipped" line with Undo, the error lines, and full replies.
- [x] README: the panel section and the keyboard table match.
- [x] Tests in `npm run check`, offline. An e2e test in real Chrome opens Changes and Export from the menu and goes back to the thread.

## Notes

Built in parallel with T-028, before it merged. The panel's take bar has its own markup in `views.ts`, so this ticket does not touch `frames.ts`, `layer.ts` or core.

### What changed

- `views.ts`, the header (`renderHead`): one row. Select (cursor icon) and Changes (dashed square) are `.ib` icon buttons with `aria-pressed`, `aria-label` "Select" and "Changes", and the house tooltip: "Select ⌥" and "Changes · hold ⌥". Then the grip, the ⋯ menu button (now an `.ib` with the tooltip "Menu") and close (tooltip "Close"). The logo, the tablist "Onsite views", the scheme switch and the modes row are gone.
- The grip is now the header's empty space: the same `.grip` button with the aria-label "Move Onsite: drag to move, or press Shift and an arrow key", stretched to fill the row. A drag on it or on the header's padding moves the panel. Shift and an arrow key still move the panel from any part of the header that has the focus.
- `views.ts`, the views: Changes and Export open over the thread. A row `.vhead` (`renderViewHead`) holds a back arrow ("Back to the thread", tooltip key Esc) and the view's title. The body is a region named "Changes" or "Export"; on the thread it has no role, and the thread keeps `role=log`. `overlay.ts`: Escape goes back to the thread before it closes the panel.
- `menu.ts`: the Changes item shows the count of changes (files of the open takes plus open comments) as its hint. `changeCount()` moved from the header to `views.ts`. The menu reads `GET changes` when it opens, because the panel loads the changes only while it is open.
- The thread: no chip for the selected elements under the person's message. A comment chip stays, because a comment has no frame on the page.
- `views.ts`, the take bar (`renderTakeBar`): `[O] | [1] [2]  ✕ ✓`, own markup, no `renderTakeSwitch`. Square tags `.ptag`; `[O]` is `.ptag.orig` with `data-original`; a divider `.psep`; the takes in `.ptags` (`.ptags.dim` while the ask shows the original, so the chosen take keeps an outline). The shown take is filled. A skipped take of the ask stays in its place as `.ptag.gone`: dashed, struck through, `aria-disabled`, named "Take N, skipped". A stale take is `.ptag.stale`. ✕ and ✓ are `.ib` icons (`data-frame-skip`, `data-frame-keep`) with the tooltips and names "Skip take N" and "Keep take N". The tooltips use the house tooltip (`data-tip`), so each tag's note is the tooltip's second line, and focus stays on a tag across renders. "Ask again" for a stale take and the "Ask 2 holds …" note stay as they were.
- The take bar's behaviour is today's: a click on a tag shows it, `[O]` toggles the original for that ask, ✕ and ✓ act on the chosen take, ‹ › move between asks. While the bar's run works, ✕ and ✓ stay in place but are off, with "Waits until the run ends"; before, they were removed.
- The composer's hints: "Refine take 2 · ask 1" (was "Refine Take 2 · ask 1, or ask for something else"), "Say what to change", "Click elements to mention them".
- `overlay.ts`: `cycleScheme()` is gone; the scheme is set in Settings only (`setScheme`).
- `icons.ts`: `ICONS.scheme` is gone. A new block `BAR_ICONS` holds `skip` (lucide x) and `keep` (lucide check), 16 px.
- `styles.ts`: the `.tabs`, `.tab`, `.modes`, `.scheme`, `.head .tab`, `.head .icon` and `.takebar .seg` rules are gone. `.grip` fills the row. A new block "The quiet panel (T-029)" after `.covered` holds `.head .ib[aria-pressed]`, `.vhead`, `.ptags`, `.ptag` and its states, `.psep` and `.takebar .ib`. No new rule moves, so the reduced-motion block is unchanged.
- README: a new section "The panel", the take bar in "Compare, keep or skip", Changes and Export from the menu, and the keyboard table (Esc, Tab, Shift and an arrow key).

### Tests

- `overlay.test.ts` (fake server): a new group "the quiet panel (T-029)": the header has exactly Select, Changes, the grip, ⋯ and close, with no tablist, tab, scheme button, modes row or logo, and icon-only buttons with their tooltips; Select and Changes keep their pressed state; Changes and Export open over the thread and go back by the arrow and by Escape, and the next Escape closes the panel; no file chip under the message and the hint "Refine take 1"; the panel has no scheme text. The drag test now drags by the grip and the header and checks that Select and ⋯ do not start a drag.
- `overlay.test.ts`, the take bar: the bar's children are `takeof, [O], divider, tags, ✕, ✓`; ✕ and ✓ have no text and no `.btn`; the tooltips say "Original ⌥ O", "Skip take 2", "Keep take 2"; no button says "Original", "Keep 2" or "Skip". A skipped take stays in place, struck through, off and named "Take 2, skipped", and a click on it does nothing. The existing tests now read `.ptags.dim`, `.ptag.stale` and the names "Keep take 2".
- `menu.test.ts`: the Changes item has no hint with no changes, and "3" with an open take, read by the menu while the panel is closed.
- `notes.test.ts`: the note is the tooltip's second line on the panel's tags.
- e2e `flow.test.ts` (real Chrome): no `role=tab`; ⋯ opens the menu, whose Changes item counts 2; Changes opens over the thread with its title; the back arrow goes to the thread; Export opens from the menu and builds the prompt; Escape goes back to the thread and the panel stays open. Keep and Skip are found as "Keep take 1" and "Skip take 2", and the skipped take stays in the bar. `recovery.test.ts` and `showing.test.ts` use the new names and hint.
- By hand: `vite packages/overlay/dev --port 5288` with headless system Chrome through playwright-core. Checked the header, the running state, the bar with two takes, the [O] and ✓ tooltips, a skipped take, the menu's count, Changes with the back row, Escape back to the thread, the light and dark schemes, and Shift and an arrow key on the grip (the panel moved).
- `npm run check`: 56 files, 555 tests passed and 1 skipped, twice in a row. That is 7 more tests than before.

### Rough edges

- **Merge with T-028.** The panel's take bar is `renderTakeBar` in `packages/overlay/src/views.ts`. Its classes are `.takebar`, `.ptag`, `.ptag.orig`, `.ptag.gone`, `.ptag.stale`, `.ptags` (`.dim`), `.psep`, and `.ib.pskip` and `.ib.go.pkeep`. The styles are the block "The quiet panel (T-029)" in `styles.ts`, and the icons are `BAR_ICONS` in `icons.ts`. When T-028 lands, the lead can give the panel T-028's waiting and writing states, or swap the markup for T-028's tag renderer and drop the `.ptag` rules.
- **⌥O** is only in `[O]`'s tooltip. This ticket adds no key handler; T-028 adds the key.
- A **stopped** take (the person pressed Stop) still shows as a normal tag that can be shown and kept, as before. T-028 strikes through takes that did not finish; the lead decides which "stopped" wins.
- The bar shows the skipped takes of its ask only while the ask has an open take. When every take of an ask is skipped or kept, the bar goes, as before.
- Two dead selectors stay, to keep the merge small: `.tab:focus-visible` in the shared focus list and `.tab` in the reduced-motion list of `styles.ts`.
- With no tablist, the tab that the panel shows is still kept in `sessionStorage` ("onsite:tab"). After a reload the panel can open on Changes or Export, with the back row.
- The menu now asks the server for the changes each time it opens. It is one more small request.
