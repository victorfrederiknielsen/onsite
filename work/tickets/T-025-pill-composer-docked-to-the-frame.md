---
id: T-025
title: The composer is a pill with icons, and its selection tab docks to the element's frame
status: done
owner: agent (worktree-agent-a2905df3f29c117ef)
adr:
---

## Why

The person asked for a redesign of the chat textarea: "Use iconography (lucide), instead of text generally. Remove the ⌘↵ to send, it's understood. Takes becomes an option instead of tabs. The current selections can sit outside the box (smooth rounded borders connection kinda thing). The quick chat should have some padding if there is space for it, so it fits better and more connected to the frame." Three versions were mocked (artifact "Onsite composer versions": A Pill, B Tray, C Docked tag). The person chose, 2026-11-29: "I like the pill, but we should not have the open in chat + close there, it should just be the selected items. The docked tag is correct here, but use Pill's styling."

## Owns

`packages/overlay` (views.ts composer, quick.ts, overlay.ts, icons.ts, styles.ts), `test/e2e`, `README.md`.

## Done when

- [x] The composer, in the quick chat and in the panel, is version A "Pill": a rounded box (radius about 22 px, min height 44 px) with a textarea that starts as one line and grows to about 120 px, and the actions inside the box on the right, as icons only (lucide, inline SVG): Takes, Pin as comment, Stop (while a run works), Send (arrow up) or Queue (while a run works). No button has a background (see the person's later decisions).
- [x] Takes is an option, not a segmented control: a layers icon with a count badge (×1, ×2, ×3); each click steps 1 → 2 → 3 → 1; the badge turns amber at 2 and 3.
- [x] No hint line. No "⌘↵ to send". Every icon button has an aria-label and a tooltip with its shortcut (⌘↵ Send or Queue, ⌥↵ Pin as comment, ⌘⇧↵ Open in the chat, Esc Close). The tooltips also carry what the hint said: what Pin pins on, the take a new ask builds on, a full queue.
- [x] The selected elements (and chosen comments) sit outside the box on a white tab that grows out of the box's edge with inward-curved corners, one outline around box and tab (version A's look). Each chip has an icon and an × to leave it out. Only in the quick chat, and only with more than one target (see the person's later decisions).
- [x] Quick chat: the tab docks to the element's frame, as version C did with its amber tag but in Pill's white style: placed below the element, the tab's top edge touches the frame's bottom edge, so one shape runs from the frame into the card. Placed above, the tab sits on the box's bottom edge and touches the frame's top edge. Placed beside, the tab stays on top and the card keeps a small gap. With room, the card keeps breathing space from the viewport edges.
- [x] The quick chat has no Open in the chat and no Close buttons. Esc and a click outside close it; ⌘⇧↵ and a double tap of ⌥ open the full chat.
- [x] The placeholder keeps the words: "Say what to change", or "Refine Take 2 · ask 1, or ask for something else".
- [x] Reduced motion, focus rings, both schemes (Graphite light and dark), and no change to the app's layout.
- [x] Tests in `npm run check`, offline.

## Notes

### The person's later decisions (2026-11-29)

- "Button should not have a bg, just the icon." Every icon button of the composer, Send and Queue included, has no background fill in any state, and no round amber disc behind Send. Send's arrow takes the accent colour (`--os-accent-text`, for contrast on the white box) when it can send, and the muted colour when it cannot. Hover and focus change the icon's colour only, plus the focus ring for keyboard focus. The takes count badge stays: it is a count, not a button background.
- "Chat doesn't need the smooth edges, it can just be inside the normal chatbox here." Only the quick chat gets the white tab with inward-curved corners that docks to the frame. In the panel, the chips sit inside the box, in a row above the text, with no tab.
- "This is only really relevant when you have more than one selected, otherwise it's quite clear what you're targeting." In the quick chat, one element and no chosen comment show no tab and no chip: the card sits a small gap (6 px) under or above the element's frame, lined up with the frame's left edge. The docked tab shows only with two or more elements, or with a chosen comment. The element's name stays available: the Pin tooltip says "Pins on ProjectCard", and the textarea's aria-label says "Message to Onsite about ProjectCard" (and "and 1 more element" with more).

### What changed

- `views.ts`: `renderComposer` is the pill. A box (`.pbox`) holds the textarea and the icon buttons (`.ib`): Takes (`data-takes`, a ×n badge that steps 1 → 2 → 3 → 1 and bumps when it changes), Pin as comment (`data-pin-comment`), Stop (`data-stop`, while a run works) and Send or Queue (`data-send`). `iconButton` builds each one: an aria-label, `aria-keyshortcuts`, and `data-tip`, `data-tip-keys`, `data-tip-more` for the tooltip. A button that cannot act now is `aria-disabled`, not `disabled`, so it keeps the focus and its tooltip can say why; its click does nothing. `renderChips` gives each chip an icon (lucide scan or message-square) and an × button, and names the element's component ("1 · ProjectCard"), with the file and line in the chip's tooltip. `renderQuickHead` is gone, and so are the expand and close buttons.
- What the hint said moved: the base ("On Take 2 · ask 1", or "Waits its turn, and it builds on Take 2 of ask 1") is in Send's or Queue's tooltip and in the placeholder; "Pins on ProjectCard, the first selected element" is in Pin's tooltip; "3 asks wait already" is in the disabled Queue's tooltip; "Click elements to mention them" is the placeholder in Select mode.
- `tooltip.ts` (new): `IconTip`, one small tooltip in the shadow root for the composer's buttons and chips. It shows on hover after 250 ms (at once when it moves from one button to the next), and at once on keyboard focus. While it shows, the button's `aria-describedby` points at it. After a render it moves to the button that took the old one's place (by `data-tip-key`), or hides.
- `quick.ts`: `quickSpot` takes the tab's size and returns `tabX`, the tab's place inside the card. With a tab it docks (gap 0) below or above, and lines the tab up with the frame's left edge, kept 30 px (`TAB_INSET`) from the card's round corners. With no tab the card sits 6 px (`QUICK_GAP`) from the frame, lined up with its left edge. Beside and inside, the tab stays on top. `QUICK_W` is 360 px, and the card keeps 12 px (`QUICK_EDGE`) from the viewport's edges when the viewport has room (else 8 px). The placement rule itself moved to `spotNear`, which the question card (`question.ts`) now uses with its old gaps.
- `overlay.ts`: the textarea starts at one row and fits its height to its text up to 120 px (`fitText`); the quick chat moves as it grows, so a card above the element stays docked. `placeQuick` passes the tab's size and sets `--tab-x` and `data-side` on the card. A render keeps the focus on the composer's icon button that had it, so Enter on Takes can step again. `renderComposerState` sets `aria-disabled` on Send and Pin as the person types.
- `icons.ts`: lucide 0.469 arrow-up, list-plus, message-square-plus, layers, square, x, scan and message-square. The unused expand and old comment icons are gone.
- `styles.ts`: one block, "The composer (T-025)", replaces the composer and quick chat blocks: `.pill` with the four 1 px drop shadows that outline box and tab as one shape (the mark colour while it has the focus), `.pbox`, `.ib`, `.tbadge`, `.ptab` with the inward-curved corners (flipped for `data-side="above"`), `.quick`, and `.icontip`. Only the box and the tab take the pointer. The reduced-motion block names the new animations and transitions.
- README: the composer, the docked tab, the tooltips, and the keyboard table.

### Tests

- `quick.test.ts`: no tab below and above with a 6 px gap; a tab docks below (top = frame bottom) and above (card bottom = frame top), lined up with the frame's left edge; the tab stays inside the card near both viewport edges; beside with a tab; inside; 12 px from the viewport's edges; 360 px wide; `spotNear` keeps the question card's gaps.
- `overlay.test.ts`: the old hint tests now read the tooltips: Pin's "Pins on …", the base in Send's and Queue's tooltip, the full queue in the disabled Queue's tooltip, aria-disabled in place of disabled. New: no hint line and a name and tooltip on every icon button; the order Takes, Pin, Stop, Queue; the tooltip on hover, its keys, `aria-describedby`, and that it stays on the new button after a render; keyboard focus shows it and survives a render; Takes steps 1, 2, 3, 1 with the badge; the quick chat with one element has no tab and no chip and names the element in the textarea's label; two elements show the tab, and × leaves one out; `--tab-x`; the text grows up to 120 px; ⌘⇧↵ moves the quick chat into the panel.
- e2e (`flow`, `frame`, `showing`): the takes button in place of the segmented control, Queue by its aria-label, ⌘⇧↵ in place of the expand button, Send's tooltip and the placeholder in place of the hint. `layout.test.ts` still proves that no app element moves with the quick chat open.
- `npm run check`, twice before the last commit: 476 passed, 1 skipped, both times.
- Looked at in real Chrome (playwright-core and the system Chrome on the example app, light and dark): the quick chat below an element with one element and with two (tab docked), above an element with one and with two (tab on the bottom edge), 3 takes, the Send and Pin tooltips, focus on Pin by keyboard, two selections plus a comment chip in the quick chat and in the panel, and the running state with Stop and Queue in the quick chat and the panel.

### Rough edges

- With two or more elements, the tab docks to the first element's frame. When the second element sits just under the first, the tab can cover it.
- Chips wrap onto a second row on the 360 px card when the components' names are long; three or more chips often take two rows.
- Pin's tooltip says what it pins on even while it is off for lack of text; it does not say "type a note first". The tooltip words do not change as the person types (only the disabled state does).
- In the quick chat above an element while a run works on the same element, the card can cover the frame's tag, which also sits above the element.
- The quick chat covers what lies under it (as before); only the empty space beside the tab lets clicks through to the page.
