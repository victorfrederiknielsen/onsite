---
id: T-035
title: The open panel keeps its header in place
status: backlog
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

- [ ] The open panel's header stays in place while the thread grows, when the take bar appears, and when the person switches views.
- [ ] The ⋯ menu opens without closing the panel.
- [ ] Expand opens the panel without a long dock glide over the app.
- [ ] Tests in `npm run check`, offline.

## Notes

### What changed

### Tests

### Rough edges
