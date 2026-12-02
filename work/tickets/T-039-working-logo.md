---
id: T-039
title: The logo's corners move while a run works, with a setting for the motion and for reduced motion
status: doing
owner: agent
adr:
---

## Why

The person: "Can we also try something animating the logo, kinda like when we're working on a frame, we can animate the logo as if the corners were moving by the rules of 'snake'." They compared seven rules in the mock `design/mocks/working-logo.html` (artifact https://claude.ai/artifact/BeZJrwEeHVzJXWgTip7w9A) and said: "I like corner hops and relay, can we do both, and make it a setting. Also we should have reduced motion as an option."

Today the logo's dot pulses while a run works (`mark(…, pulse)` in icons.ts, `.dotpulse` in styles.ts).

## Owns

`packages/overlay/src/` (icons.ts `mark`, views.ts `renderDock`, menu.ts Settings, overlay.ts for the settings and `data-motion`, dom.ts `reducedMotion`, styles.ts, and their tests), the settings store where the scheme and the dock position are kept (find it; it may be in `packages/core`), `test/e2e/` for a new check, the README's settings lines.

## Done when

- [ ] While a run works, the four corner brackets of the logo move round its square, clockwise along the edge, by one of two rules from the mock. Port the motion from the mock's `RULES` (`hops`, `relay`):
  - **Corner hops:** all four slide to the next corner together (ease in and out, 380 ms), then rest there 420 ms, so the logo forms again at each stop.
  - **Relay:** one bracket at a time runs to the next corner (260 ms), with 70 ms between runs; the next bracket to run is the one behind (i + 3 mod 4).
- [ ] When the run ends, the brackets finish the move they are in and stop on the corners. The logo never stops mid-edge.
- [ ] The dot stays still in the middle while the brackets move.
- [ ] Settings gets "Working animation": Corner hops (the default), Relay, Pulse (today's dot pulse, no travel). It is kept like the scheme and the dock position.
- [ ] Settings gets "Motion": System (the default, follows `prefers-reduced-motion`), Full, Reduced. `reducedMotion()` and `data-motion` follow it everywhere in the overlay, not only for the logo. With reduced motion, the logo uses the dot pulse and no travel.
- [ ] Every place that shows the logo while a run works uses the same animated mark: the dock, and the toast pill of T-037 if it has landed (the logo at the pill's end).
- [ ] The motion runs on the compositor or with one small rAF loop that stops when no run works; nothing runs while idle. Check the CPU while idle (no frames scheduled) and during a run.
- [ ] Unit tests for the motion's state (each rule's positions over time, the settle onto the corners), the settings and `reducedMotion()`; an e2e test in real Chrome that the brackets move during a run and rest on the corners after it.
- [ ] Tests in `npm run check`, offline.

## Notes

### What changed

### Tests

### Rough edges
