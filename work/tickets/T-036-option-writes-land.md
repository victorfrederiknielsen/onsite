---
id: T-036
title: Quick option moves on the take card always reach the page
status: done
owner: agent
adr:
---

## Why

While T-032 ran its e2e tests under the load of the full test run, three option writes in quick succession (ArrowRight three times on the card's range slider) lost a hot update. The state held the last value (spacing 3), but the page showed the first (spacing 1) for more than 10 s. T-032's test now moves the option in one step, so the bug is not covered by a test. Seen once.

The option route (`POST option`, T-030, ADR 0012) writes the value into the take's code. Each write makes the plugin send a hot update. A later write that lands while the earlier update is still in flight may be served the old overlay, or the update may be skipped.

The round-2 glitch hunt (finding A2-1) reproduced it and traced the cause. ArrowRight 4 times on the slider with no gap lost the last update in 5 of 16 tries (12 ms gap: 2 of 12; 33 ms: 0 of 12; choice clicks: 0 of 10). Vite's cached module held the stale value too, so the page stayed wrong until the next write.

Cause (from a trace): `packages/vite/src/plugin.ts` `update()` (~189) calls `env.reloadModule()` with no plain invalidation first. In Vite 8.4.0 a reload invalidates only as HMR (`node_modules/vite/dist/node/chunks/node.js` ~37508-37516): it sets `lastHMRTimestamp` and leaves `lastInvalidationTimestamp` alone. Vite's guard against caching an old transform checks only `lastInvalidationTimestamp` (~19341, and the reuse of a pending request at ~19188). A real file change calls `moduleGraph.onFileChange` first (~26236). So the transform of the third write, still running when the fourth write's reload comes, is cached with the old value. Likely fix: `env.moduleGraph.invalidateModule(m)` before each `reloadModule`; the other modules of a batch (~205) carry the same risk. The probe: `scratchpad/qa2/a/probes/q36*.probe.ts`.

## Owns

`packages/core/src/options.ts`, the option route and take serving in `packages/vite/src/`, their tests, and `test/e2e/` for a new check.

## Done when

- [x] A test sends several option writes in quick succession, on the slider and on a choice, and the page shows the last value within a short time, every time.
- [x] The cause is found and fixed, or written down in the notes when it lies outside Onsite (for example in Vite's HMR).
- [x] Tests in `npm run check`, offline.

## Notes

### What changed

Two causes, both in how `packages/vite/src/plugin.ts` sends a module's HMR update. The fix of the first showed the second.

1. **Vite cached a transform of the old code** (the traced cause). `changing()` now calls `moduleGraph.invalidateModule(m)` for each module right before its update goes out: in `reload()` (one module, and the batch's fallback) and in the `hotUpdate` hook for every module of a batch (a switch, and a stale take's files that join a disk change). That is what Vite's `onFileChange` does for a file that changed on disk. The batch's anchor file was already safe, because Vite runs `onFileChange` for it.
2. **The page ran an older version last.** With fix 1 alone the probe still lost 2 of 32 range bursts, now with Vite serving the right code. The React plugin for Vite 8 adds `import * as __vite_react_currentExports from "/src/X.tsx?t=<T>"`, and Vite's import analysis fills in T with the module's newest HMR timestamp when the transform ends (`node.js` ~27978). When the page fetches update N after update N+1 went out, version N imports version N+1. The browser runs N+1 first and N last, so React Refresh keeps N's older value. The later updates import modules that the browser ran already, and these register nothing. Fix: `fetched()` waits before a module's next update until the page has fetched the last one. The `load` hook marks that a fetch started, and `transformRequest(m.url)` gives back that running transform. It waits at most 500 ms for a fetch to start (`Internal.fetchStart`), because the page may not use the module, and at most 2 s for it to end. Vite 6's React plugin (5.x) imports the module by `import.meta.url`, so this cause is Vite 8's only. The wait does no harm on Vite 6.

Approaches that I tried or weighed:

- Wait only for a transform that runs now (first try): this left 6 of 48 range bursts lost. The page's fetch of update N can start after update N+1 went out, so no transform runs across the update, but the forward import comes all the same.
- Let Vite handle every update as a file change, by the watcher's `change` event: Vite's `onFileChange` marks only that file's modules, so a batch's other modules still need fix 1. It also runs every plugin's `hotUpdate` hook, and a hook's `read()` reads the disk, not the take. It does not help with cause 2, which Vite's own file changes have too. `invalidateModule` is public API and does the same for one module.

The worktree had no `node_modules` at first, so `@onsite/*` and `@useonsite/vite/internal` resolved to the main checkout. I ran `npm ci --offline` in the worktree and checked `import.meta.resolve` from the root and from `test/e2e`.

### Tests

- `packages/vite/src/server.test.ts`, on Vite 6 and the latest. A test plugin holds one transform until the test lets it go, to make each race.
  - "sends an option's next update after the page fetched the last one": the page's fetch of an option update is held, and the next move's update waits for it. The fetched code imports itself at its own update's URL (latest Vite), and Vite then serves the newest value. When no page fetches, the next update goes out after `fetchStart`.
  - "sends a switch's update after the page fetched its files' last update": the same for a batch (`Card.tsx` and `styles.css`).
  - "serves the original of every file when a file changes on disk during a fetch": a hand edit makes the take stale while the page fetches its style. Vite's update carries the style, and the held transform must not stay in Vite's cache. This covers fix 1 in the `hotUpdate` hook, where nothing waits.
  - On the old plugin all three fail, on both Vites. With the wait but without fix 1, the third fails. The browserless server tests set `fetchStart: 50`.
- `test/e2e/quick-options.test.ts`, in a real Chrome: a take with a range and a choice on the form's save button. It runs 16 bursts of four arrow presses with no pause, and 8 bursts of three quick clicks. After each burst, the take must hold what the card shows, and the page must show it within 3 s. On the old plugin, the range test failed 5 of 5 runs and the choice test 1 of 5. Fixed: 8 of 8 runs passed. It takes about 4 s.
- The q36 probe (`MANY=1`: 16 range bursts of 4 keys with no gap, 10 choice bursts per run), counting bursts where the page did not show the take's last value:
  - Old code: 14 of 48 range bursts (4, 5 and 5 of 16), 0 of 30 choice bursts.
  - Fix 1 only: 2 of 32 range bursts.
  - Both fixes: 0 of 128 range bursts and 0 of 80 choice bursts (8 runs; the last 5 on the final code). The median time to show the last value went from about 32 ms to 33-63 ms, because an update now waits for the page's fetch.
- `npm run check` passes.

### Rough edges

- When the page's fetch does not start within 500 ms, or does not end within 2 s, the update goes out anyway, and cause 2 can come back on a very busy machine. Vite's own updates for a file that changes on disk twice in quick succession have cause 2 too: that lies in Vite and the React plugin, outside Onsite.
- A module that no page uses: its next update waits up to 500 ms after the last one. Quick agent writes to such a file wait that long each.
- When the page's fetch ended and Vite dropped its result since (a keep writes the file), `fetched()` makes Vite transform the module once more, as Vite's warmup does.
- Vite 6 stamps with `Date.now()`: a fetch that starts in the update's millisecond looks stale to it, and the wait does not hold for that fetch. Only cause 2 needs the wait, and Vite 6's React plugin does not have it.
- The overlay, not changed here. In 2 of the 48 old-code range bursts, the card and the take ended one key press short (3 after four presses). The card also sends no write for a click on the value that the take holds at that moment, so a quick click back to that value during a burst is lost. The e2e test checks the page against the take and the card, and its choice bursts avoid that case. Worth an overlay ticket.
