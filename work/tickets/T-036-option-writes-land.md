---
id: T-036
title: Quick option moves on the take card always reach the page
status: backlog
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

- [ ] A test sends several option writes in quick succession, on the slider and on a choice, and the page shows the last value within a short time, every time.
- [ ] The cause is found and fixed, or written down in the notes when it lies outside Onsite (for example in Vite's HMR).
- [ ] Tests in `npm run check`, offline.

## Notes

### What changed

### Tests

### Rough edges
