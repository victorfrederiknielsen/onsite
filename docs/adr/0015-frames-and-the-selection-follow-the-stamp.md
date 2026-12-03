# 0015. Frames and the selection follow the stamp, not the element

- **Status:** Accepted. Amended by T-041: the selection on a list, frames on a list, the gone bar and what the layer follows. Amended by T-046: when a selection's spot changes, an element that shows another item, the hover under a still pointer, and how many items a frame outlines (see the amendments at the end).
- **Date:** 2026-12-02
- **Deciders:** the agent on T-033, from the glitch hunt of 2026-12-02. The ticket asked to decide whether D7 is intended. The agent on T-041 wrote the amendment from the second glitch hunt; the lead set the identity rule.

## Context

A frame, its bar and the selection held references to DOM elements. React puts new elements in place of old ones after a write, a route change or a filter change. The glitch hunt found:

- D1: a frame and its bar did not come back after Back or a filter change. Only a draw looked for the elements again, and nothing drew.
- D2: the selection and the quick chat went when a write replaced the selected element. The typed text was hidden.
- D10: a take that removes the selected element hid its bar, with Keep, Skip and [O].
- D7: a frame moved to an element with the same stamp on another page.
- B3: a card and bar that were almost all on screen vanished in one frame when their element scrolled off.
- B13: the quick chat followed its element off screen and kept the focus.

The options:

1. **When to look again.** At each draw (as before), on a timer, or each time the layer places its drawings.
2. **While a frame's elements are gone.** Hide the bar (as before), keep every bar at its last place, or keep only the open bar there.
3. **The same stamp on another page (D7).** Frame that element, or tie a frame to the address of its ask.
4. **An element off screen.** Hide its bar and card when the element leaves (as before), or keep them while most of them is on screen.

## Decision

- **Frames and the selection are found by stamp.** Each time the layer places its drawings, it checks two things. Did an element that a frame outlines leave the page? Is an element of a frame whose elements were all gone back? Then it draws again before it places, in the same frame. The selection keeps each element's place among the elements with its stamp, and finds the element at that place again.
- **D7 is intended.** An element with the frame's stamp on another page carries the frame. The stamp names the line in the source that the take changes, and every element from that line shows the change. One stamp already frames each card of a list in the same way.
- **The open bar of a gone frame stays at its last place** while the page has the address that its element came with, so Keep, Skip and [O] stay in reach. An element keeps the address of the moment the layer first saw it: a route change sets the new address before the app takes the old page away. On another address, and for a tag, the bar hides until an element is back. A gone selected element stays in the selection; the quick chat hides and comes back with it.
- **Off screen, a bar and the card move with their element.** They show while at least half of their box is on screen. The card keeps its place beside the frame from when the frame was last on screen, so it scrolls away with the page. The quick chat hides as soon as its element is off screen, and takes its focus with it.

## Consequences

- Back, Forward, a filter change and a write no longer drop a frame, a bar or the selection.
- A frame can show on a page other than the one the person asked on.
- The address is a guess at "the same page". An app that changes the address without a new page, such as a filter in the query, hides the open bar until the elements come back.
- While a frame is gone, each placement runs one query for its stamps.

## Amendment: lists (T-041, 2026-12-02)

### Context

On a list, many elements share one stamp. The second glitch hunt found that "the element at the same place" goes wrong there:

- D2-1: after a filter, two selections were found again as one element. The layer keyed the outline by element, so each draw left one more outline on the page.
- D2-2: when the selected row left, the selection took another row at its place, and stayed there.
- D2-3: a frame on a list stamp missed the items that came back after a filter. The layer noticed only elements that left.
- D2-8: the open bar of a gone frame stayed over the page after a modal closed. The address had not changed.
- D2-9, D2-10, D2-11: the layer did not follow CSS keyframe animations, followed every transition on the page, and stopped following after 3 s.

The options for "the same list":

1. The count of elements with the stamp. A filter or the next page can have as many items.
2. The words of the selected item. A write can change them.
3. The words of the items on both sides. Repeated words, such as "Paid" on many badges, can match by chance.

### Decision

- **A selection holds its spot.** Each selection keeps its stamp, its place among the elements with that stamp, how many elements have the stamp, and the words of three items: the one before it, its own and the one after it. An item's words are the text of the largest box around the element that holds no other element of the list, such as its table row. So a badge's item names its row's customer. While the element is on the page, its spot follows it at each placement, such as after a sort.
- **It is found again only in the same list.** A selection whose element left is found again at its place only when the list has as many elements, and the item at that place has the same words, or the items on both sides of it have. A write may change the item's own words; the items around it stay. One element with the stamp is the same list, as before (D7).
- **Else it stays gone.** Its outline hides and its chip stays. It comes back when its list is back. The quick chat sits beside the first selected element that is on the page, and hides only while none is.
- **One element, one selection.** A selection is never found on an element that another selection has. The outline of a selection is keyed by the selection, not by its element. A draw removes an older drawing with the same key, so no outline is left behind.
- **A frame on a list grows with the list.** Each placement counts the elements with the selected stamps. When the count changed, the layer draws again before it places, in the same frame.
- **The open bar of a gone frame hides when its part of the page goes.** The layer keeps the stamp of the nearest stamped element around the bar's element, such as a modal's header. The bar stays only while an element with that stamp is on the page, and the address rule still holds. A take that removes the element keeps that part; a closed modal or a new page takes it away.
- **The layer follows motion that can move a drawing.** That is a CSS transition or keyframe animation of an element that the layer draws on, of an element around one, or of an element that a gone frame looks for, such as a drawer that slides in. It follows each one to its end; an endless animation for one round. On other elements, it follows only motion that changes the layout, such as a height. A transform, an opacity or a colour there moves no drawing.
- **Alt in a text field is typing.** While an input, a textarea or an editable element has the focus, Alt shows no hover, and Alt with ↑ or ↓ moves the caret, not the hover.

### Consequences

- A selection on a list stays on its own item through a filter, a loading state and a sort.
- A take that changes the words of every item of a list, and makes React put new elements in their place, leaves a selection on that list gone. The person selects the item again.
- A list that gained or lost an item while the selection was gone keeps the selection gone.
- Each placement runs one query for each selection and each frame.
- A take that removes the selected element together with the stamped element around it hides the open bar until an element is back. Alt+O still works.
- A motion that only moves the element itself, elsewhere on the page, costs no placements.

## Amendment: list identity (T-046, 2026-12-03)

### Context

The third glitch hunt checked the T-041 rules on lists:

- D3-1: a typed filter narrowed the list to the selected row, then took the row away. At each placement while the row showed, its spot took the narrowed list. When the filter cleared, the full list did not match that spot, and the selection never came back. A second Alt-click on the row added a second selection beside the gone one.
- D3-2: a list keyed by index keeps its elements after a page change or a sort and changes their words. A selection on a connected element stayed on it, so it moved to another item. An ask then sent that item.
- D3-3: "one element with the stamp is the same list" took the one other row of a list that a filter made that short.
- D3-6: with Alt held and a still pointer, the app added an item at the top. The hover box stayed on the item that moved away; the click selected the item now under the pointer.
- A frame on a list stamp outlined at most 30 items (MAX_PER_MARK).

The options for when the spot may change:

1. Only while the list has as many elements as when the person selected. A list that really gained or lost an item while the selection showed would then never match again.
2. Only while the list grows. The same problem for a list that lost an item.
3. One spot for each length of the list. A narrowed list writes its own spot and leaves the full list's spot alone.

The options for an element that shows another item:

1. Keep the selection on the element, as before (D3-2).
2. Compare its words only. A write to the selected item changes them too.
3. Compare its words and both neighbours' words. A list keyed by index changes all three; a write to one item does not.

### Decision

- **A selection keeps one spot for each length of its list.** While its element shows its item, each placement updates the spot for the list's length now. The spots for other lengths stay as they were. A selection whose element left is found again only with the spot for the list's length now. So a filter that narrows the list and then takes the item away finds it again when the filter clears. A selection keeps at most 8 spots; a new stamp on its element starts over.
- **An element of a list that shows another item loses the selection.** At each placement, the element's own words and both neighbours' words are compared with the last placement. When all three changed, and the element is at the same place, it shows another item now: the selection is gone, as if the element had left. Its outline hides and the quick chat hides. An ask does not send that element. The selection comes back when its spot finds its own item again, on that element or on another one.
  - An element at another place was moved by a list keyed by its items: it stays the same item, whatever its words.
  - An end of the list on a side tells nothing and counts as changed.
  - Digits do not count. A clock or a price that ticks in every row keeps each row's item.
  - This applies only to a selection whose stamp had more than one element while it showed. One element with its own stamp keeps its selection, whatever its words.
- **A list of one is a list too.** A selection whose stamp had more than one element is found in a list of one only by its own words. With no neighbours, an item's box would be the whole page, so the item's box is the one that the longer list showed: the same number of parents up. Only a stamp that never had more than one element finds its one element on its own (D7).
- **An Alt-click on a gone selection's item takes that selection back.** The same stamp and the same words of its own item: the selection moves to the element. It adds no second selection.
- **The hover follows the page under a still pointer.** At each placement of the layer, while the pointer picks, the hover takes the stamped element under the pointer. A DOM change, a motion and a scroll all place the layer. So the click selects the element that the hover box shows.
- **A frame outlines up to 200 items of one stamp** (MAX_PER_MARK, before 30). The layer now reads every box before it writes any. Before, each outline's read laid the page out again. Measured on a scroll of 30 placements a second, under a load average of about 7:
  - 30 outlines before this change: 784 layouts and 19 ms of layout a second, 37 ms of script.
  - 100 outlines, read first: 120 layouts and 6 ms of layout a second, 37 ms of script.
  - 200 outlines: 8 ms of layout and 62 ms of script a second, about 2 ms a placement.
  - 500 outlines: 14 ms of layout and 133 ms of script a second, about 4.4 ms a placement. That is why the cap stays.

### Consequences

- A typed filter, a page of results and a list keyed by index keep a selection on its own item, or hide it until the item is back.
- A take or a data change that rewrites the words of every item in place, such as a new label in every row, hides a selection on that list while it shows. The selection comes back when the old words do, such as on a switch back to the original. The person can also select the item again.
- In a list keyed by index, an item added or removed above the selection shifts every item's words: the selection hides until the list is as it was.
- Items that differ only in their digits, such as invoice numbers, are not told apart in a list keyed by index: the selection moves with the element, as before T-046.
- A list longer than 200 items is outlined up to its 200th item, and its count stays at 200 when a filter keeps more than 200.
- While the pointer picks, each placement runs one hit test at the pointer.
