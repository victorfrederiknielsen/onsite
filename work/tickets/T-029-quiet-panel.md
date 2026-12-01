---
id: T-029
title: The panel shows the thread and the takes, with no tabs, labels or extra chrome
status: next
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

- [ ] **No tabs.** The Thread · Changes · Export tablist goes. The panel shows the thread. Changes and Export open from the ⋯ menu, as today, over the thread, with a back arrow to the thread. Escape also goes back. The menu's Changes item shows the count of changes as its hint, where the tab showed it.
- [ ] **One header row:** Select icon, Changes icon, space, ⋯, close. Nothing else.
  - **Select** is the cursor icon. Its tooltip gives the name and ⌥.
  - **Changes** is the dashed-square icon. Its tooltip gives "Changes" and "hold ⌥".
  - Both keep their pressed state, aria-label and keys.
- [ ] **No logo and no scheme switch in the header.** The scheme stays in Settings (the Scheme row is there already). The empty part of the header moves the panel by drag. Moving it with Shift and an arrow key still works from the keyboard.
- [ ] **No file chip under the person's message.** The frame on the page shows the element.
- [ ] **The panel's take bar is T-028's bar:** `[O] | [1] [2]  ✕ ✓`, with the same tag states, tooltips and ⌥O. No "Original", "Skip" or "Keep N" buttons with text or backgrounds.
- [ ] **Short composer hints,** at most four words, such as "Refine take 1".
- [ ] Unchanged: the run line ("Take 1 · 1 file · 15.8 s · $0.11 · 2 steps"), the "Skipped" line with Undo, the error lines, and full replies.
- [ ] README: the panel section and the keyboard table match.
- [ ] Tests in `npm run check`, offline. An e2e test in real Chrome opens Changes and Export from the menu and goes back to the thread.

## Notes

### What changed

### Tests

### Rough edges
