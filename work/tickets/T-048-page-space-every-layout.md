---
id: T-048
title: The page shrinks in every layout, and the layer places at most once per frame
status: backlog
owner: agent
adr: 0014
---

## Why

The round-3 glitch hunt (2026-12-03, report https://claude.ai/artifact/QvMaTgUf7JHQxfuwxytdek) confirmed T-040 (B2-1, B2-3, B2-4, B2-7 fixed) and found what it left:

- **B3-4 (medium):** a page whose CSS has `html, body { height: 100% }`, or whose tall content is in an absolutely positioned box, keeps its old height after a collapse while something is drawn: the screen is blank except the frame and its bar until the 500 ms safety net (111–139 ms in the runs), then the scroll jumps 2000 px. The ResizeObserver (`pageSize`, layer.ts ~449-453) watches only `<html>` and `<body>`, whose size never changes in these layouts.
- **D3-4 (low CPU, regression from T-040):** a looping height transition above a frame places the layer twice in 99 of 121 frames (111 placements per second; with 15 frames about 990 layouts per second, 90 ms/s). One placement comes from the `follow()` tick (layer.ts ~1712-1718), one from the ResizeObserver, which calls `position()` directly (layer.ts ~449-454).
- **D3-5 (low CPU):** an animation driven by JavaScript (a style written each frame, as animation libraries do) places the layer 25 times per second with nothing drawn; a 10 Hz text clock gives 10.5. The MutationObserver (overlay.ts:731) calls `schedule()` (layer.ts ~1687) with no `busy()` or relevance check. This is the JavaScript version of D2-10.
- **A3-5 and B3-5 (low):** a horizontal window scroll moves held parts one frame late (40–100 px, 10 of 10 ticks), and parts clamped at the left edge are not held at all: `held()` and `lower()` (space.ts) work on the vertical axis only.
- **A3-4 and B3-6 (low, known):** on the tick that enters or leaves the held state, a part is off for one frame (30–61 px leaving, 1–12 px entering). Nested sticky containers: 2 of 133 frames off by 40 px; a sticky box stuck when first drawn and not first in its block: 1 of 69. Improve only if cheap.
- **B2-5 (low, known):** inner scroll areas move drawings one frame late (18 px in 10 of 22 frames). Leave unless a cheap fix appears.

Probes and data: `/private/tmp/claude-502/-Users-victornielsen-Documents-onsite/01e98fd7-9104-407b-ad38-1537f19378d7/scratchpad/qa3/b/probes/` (ro-h100, ro-abs, hheld, release, sticky-nested) and `qa3/d/probes/` (perframe, qacpu, jsanim).

## Owns

`packages/overlay/src/space.ts`, the page-space parts of `layer.ts` (`watchSizes`/`pageSize`, the `follow()` tick, `schedule()`), the MutationObserver's trigger in `overlay.ts` `listen()`, their tests, `test/e2e/page-space.test.ts` and new checks, ADR 0014 (amend it). Start after T-044 is merged: it changes `position()`'s order.

## Done when

- [ ] With `html, body { height: 100% }` and with tall content in an absolutely positioned box, a collapse with something drawn shrinks the page within one frame, as the normal layout does (e2e check for both).
- [ ] The layer places at most once per painted frame: a looping height transition above a frame gives one placement per frame.
- [ ] A DOM write that changes nothing near a drawn element, and any DOM write with nothing drawn, does not place the layer.
- [ ] Parts held at the edge are held on both axes, and a part clamped at the left or right edge is held on a horizontal scroll (screencast check).
- [ ] Tests in `npm run check`, offline.

## Notes

### What changed

### Tests

### Rough edges
