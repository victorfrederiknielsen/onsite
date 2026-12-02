---
id: T-039
title: The logo's corners move while a run works, with a setting for the motion and for reduced motion
status: done
owner: agent
adr:
---

## Why

The person: "Can we also try something animating the logo, kinda like when we're working on a frame, we can animate the logo as if the corners were moving by the rules of 'snake'." They compared seven rules in the mock `design/mocks/working-logo.html` (artifact https://claude.ai/artifact/BeZJrwEeHVzJXWgTip7w9A) and said: "I like corner hops and relay, can we do both, and make it a setting. Also we should have reduced motion as an option."

Today the logo's dot pulses while a run works (`mark(…, pulse)` in icons.ts, `.dotpulse` in styles.ts).

## Owns

`packages/overlay/src/` (icons.ts `mark`, views.ts `renderDock`, menu.ts Settings, overlay.ts for the settings and `data-motion`, dom.ts `reducedMotion`, styles.ts, and their tests), the settings store where the scheme and the dock position are kept (find it; it may be in `packages/core`), `test/e2e/` for a new check, the README's settings lines.

## Done when

- [x] While a run works, the four corner brackets of the logo move round its square, clockwise along the edge, by one of two rules from the mock. Port the motion from the mock's `RULES` (`hops`, `relay`):
  - **Corner hops:** all four slide to the next corner together (ease in and out, 380 ms), then rest there 420 ms, so the logo forms again at each stop.
  - **Relay:** one bracket at a time runs to the next corner (260 ms), with 70 ms between runs; the next bracket to run is the one behind (i + 3 mod 4).
- [x] When the run ends, the brackets finish the move they are in and stop on the corners. The logo never stops mid-edge.
- [x] The dot stays still in the middle while the brackets move.
- [x] Settings gets "Working animation": Corner hops (the default), Relay, Pulse (today's dot pulse, no travel). It is kept like the scheme and the dock position.
- [x] Settings gets "Motion": System (the default, follows `prefers-reduced-motion`), Full, Reduced. `reducedMotion()` and `data-motion` follow it everywhere in the overlay, not only for the logo. With reduced motion, the logo uses the dot pulse and no travel.
- [x] Every place that shows the logo while a run works uses the same animated mark: the dock, and the toast pill of T-037 if it has landed (the logo at the pill's end).
- [x] The motion runs on the compositor or with one small rAF loop that stops when no run works; nothing runs while idle. Check the CPU while idle (no frames scheduled) and during a run.
- [x] Unit tests for the motion's state (each rule's positions over time, the settle onto the corners), the settings and `reducedMotion()`; an e2e test in real Chrome that the brackets move during a run and rest on the corners after it.
- [x] Tests in `npm run check`, offline.

## Notes

### What changed

- **The mark** (icons.ts `mark`): each corner bracket is now a 12-unit dash of one closed path round the square, `M4 10V4H28V28H4Z`, 96 units long, with `stroke-dasharray="12 84"` and an offset that puts it on its corner. At rest it is the brand mark's geometry (design/brand: square 4 to 28, arms of 6). Before, the overlay drew the square from 5 to 27, so the dock, the tooltip and the menu's mark are about 1 unit larger now. A `live` mark has `data-logo` and the key `logo`.
- **The motion** (new logo.ts): `newTravel` and `stepTravel` are the mock's two rules as pure state, `corners` and `dashOffset` read it, and `logoMark()` is the one animated mark that the dock uses. `LogoMotion` is the controller that the overlay owns. `render()` calls `update(running, rule, reduced)` first and `paint()` last, so a new logo gets the brackets' place in the same render. One rAF loop sets each path's inline `stroke-dashoffset`. It skips frames that change nothing (the rests), waits while no logo shows (icon hidden), and stops when no run works and the brackets rest; then it removes the inline offsets. A morph keeps the code-set offsets: `style` is a code-owned attribute in dom.ts and the paths have no `style` in the markup. A rule change during a run lets the old rule finish its move, then starts the new one from the corners. Reduced motion during a run puts the brackets back on the corners at once.
- **Settle:** hops stop at the next rest. The mock's relay could stop between laps with one corner empty and two brackets on one corner. Here, when the run ends mid-lap, the brackets that have not run in this lap run together (260 ms), so the logo always forms. That is the one change from the mock's rules.
- **The pill (T-037):** its end is the dock's own logo, so it moves with no extra code.
- **Settings** (menu.ts): "Working animation" (Corner hops, Relay, Pulse) and "Motion" (System, Full, Reduced) after Dock position, as segment buttons. The segment buttons have keys now (T-038).
- **Where the settings are kept:** in the prefs, as the scheme and the dock are: `.onsite/prefs.json` through `GET/POST /__onsite/prefs`, fields `working` (`hops`, `relay`, `pulse`) and `motion` (`system`, `full`, `reduce`). Missing means the default. `packages/core/src/prefs.ts` checks them like the other fields. The overlay also keeps them in the tab's sessionStorage (`onsite:working`, `onsite:motion`) for the first render after a reload, as it does for the dock.
- **contracts.ts (through the lead):** two optional fields on `Prefs` (`working?: WorkingLogo`, `motion?: MotionPref`) and the two string-union types. Nothing else.
- **Motion everywhere** (dom.ts, overlay.ts, styles.ts): `setMotion()` sets the choice; `reducedMotion()` gives true for Reduced, false for Full, and the media query for System. So the snap, the hover glide, the flash, the swap, the frames' ready pulse, the spinner's clock and the pill all follow it. `render()` sets `data-motion` from it. The CSS still fallbacks moved out of `@media (prefers-reduced-motion: reduce)` into `reducedCss`, in a second style element after `css`; `render()` sets its `media` to `all` or `not all`. A `:host([data-motion="reduce"])` prefix was the other option, but it raises the rules' specificity and changes today's cascade: for example the ⋯ button's 400 ms visibility delay would then win over its hover rule. A change of the system setting re-renders through a `matchMedia` listener.
- **Reduced motion keeps the pulse:** before, reduced motion hid `.dotpulse`. Now it shows a soft ring that fades in and out at 1.7× and does not grow (`os-dotfade`, 2 s), because the ticket and the mock ask for the pulse with reduced motion.
- README: the settings line and a "While the agent works" section.

### Tests

- `packages/overlay/src/logo.test.ts` (17, new): the ease and the offsets; hops' places over time (rest 420 ms, half a side at 190 ms into the move, one corner on after 380 ms, a full round after four hops); relay's places and run order (0, 3, 2, 1, two laps); the settle of each rule mid-move; a sweep of stop times from 0 to 4 s for both rules that never rests mid-edge or with an empty corner and settles within one move (relay: two runs); the controller with a fake frame clock (one loop however often it renders, nothing scheduled while idle or for Pulse or reduced motion, the inline offsets go at rest, a morph keeps them, `paint()` places a new logo at once, a rule change, a hidden logo); `reducedMotion()` with System, Full and Reduced over a reduced and a normal system; the stored values.
- `packages/overlay/dev/menu.test.ts` (+5): the dock's logo moves during a run and settles after it; Working animation saved and applied (Relay, then Pulse shows the dot pulse and the loop stops); Motion saved and applied (System on a reduced system pulses, Full moves, Reduced sets `data-motion`, the still fallbacks' media and makes the dock's snap jump); the saved choices at mount; a failed save goes back.
- `packages/core/src/prefs.test.ts` (+1, 2 extended): both fields saved, merged, reset with null, read back; bad values refused; an unknown value in the file reads as the default.
- `packages/overlay/src/styles.test.ts` (+1, 1 changed), `question.test.ts`, `dev/overlay.test.ts`: read the still fallbacks from `reducedCss`; the reduced pulse fades without growing.
- `test/e2e/working-logo.test.ts` (3, new, real Chrome, fake agent with a gate): a sampler on the page's own rAF reads Chrome's computed dash offsets of the dock's brackets on every frame. Hops: all four leave their corners together, the logo forms again one corner on, the steps are clockwise and small, one logo element through the run's renders, no pulse; after the run every frame shows the logo formed; no `requestAnimationFrame` call from the page for 1 s while idle (counted by an init script), before and after the run. Relay: never more than one bracket off its corner, each bracket runs, formed after the run. Motion: Reduced pulses with `os-dotfade` and keeps every bracket on its own corner; Full moves the brackets on an emulated reduced system; System follows the system, and a change of the emulated setting re-renders.
- CPU, from Chrome's `Performance.getMetrics` in the e2e test, per second of main thread, headless with software paint: idle 0 to 1 ms script, 2 to 6 ms tasks, no frames; a run with Corner hops 4 to 8 ms script, 39 to 58 ms tasks; the same run with the CSS pulse 0 to 1 ms script, 6 to 17 ms tasks.
- `npm run check`: 70 files, 731 tests passed, 1 skipped.
- The worktree had no node_modules. `npm ci --offline` in the worktree made the workspace links (`node_modules/@onsite/*`, `node_modules/@useonsite/vite`) point inside the worktree, so the tests ran this worktree's code.

### Rough edges

- Corner hops waits its first 420 ms rest before it moves, as the mock does, so the logo starts to move a moment after Send.
- During a run the loop paints the dock about 60 times a second while brackets move, which costs about 4 % of a core in headless Chrome. A compositor-only motion would need transforms, which cannot move a dash round a corner.
- Each tick drops the time past a phase's end, as the mock does, so a lap runs a few frames longer than the sum of its times.
- `setMotion()` keeps the choice in a module variable of dom.ts, because layer.ts and pill.ts call `reducedMotion()` with no overlay at hand. The overlay resets it to System on destroy. Two overlays on one page would share it; the plugin mounts one.
