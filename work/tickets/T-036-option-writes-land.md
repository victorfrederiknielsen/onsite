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
