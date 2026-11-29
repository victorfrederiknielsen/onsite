---
id: T-023
title: Showing a stale take asks in Onsite's own style, and one control shows the original for every ask
status: backlog
owner: unassigned
adr:
---

## Why

Found with T-014 and T-019. Showing a stale take asks first with the browser's own confirm dialog, which blocks the page and does not look like Onsite. With many asks showing takes, nothing in the overlay shows the original for all of them at once. The route `POST show { take: "" }` still does.

## Owns

`packages/overlay`.

## Done when

- [ ] The stale question is a small card in the overlay, with Show anyway and Cancel, and it works with the keyboard.
- [ ] The menu or the panel has "Show the original everywhere", and one more press undoes it.
- [ ] The hold-Alt version menu's Original hides every shown take of its group with one press.
- [ ] Tests in `npm run check`, offline.

## Notes

### What changed

### Tests

### Rough edges
