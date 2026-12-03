---
id: T-047
title: An option move back to the take's last value lands, and an undo after a keep shows at once
status: backlog
owner: agent
adr:
---

## Why

The round-3 glitch hunt (2026-12-03, report https://claude.ai/artifact/QvMaTgUf7JHQxfuwxytdek) confirmed T-036's fix (0 of 72 bursts lost) and its two follow-ups:

- **A3-1 (medium):** press ArrowRight, ArrowRight, ArrowLeft quickly on the card's range slider, or click Capitals and then "As written" within about 10 ms: the last move is lost, and the take, the page and the card all agree on the wrong value, so the person may not notice. R, R, L: 19 of 20 bursts end one step high; a choice click back: lost 6 of 6 at 0–5 ms, 1 of 6 at 10 ms, 0 of 12 at 20–40 ms. Under load the window grows with the write's latency. Cause: `card.ts:230` compares the new value with `current` (the take's last known value), not with the write in flight; the pending write then lands and `sync()` shows it.
- **D3-7 (low, cause unconfirmed):** an undo right after a keep shows on the page after about 1 s (1036–1053 ms in 4 of 5 rounds; once 125 ms). The page ends correct. Suspected: `onWritten` waits up to `batchWait` (1000 ms) for the watcher to report each file (plugin.ts ~326-336); the watcher may report the keep's and the undo's writes as one event, so the undo's wait runs out.
- **A2-7 (low, still partly open):** a take switch shows the card at the old element for one frame, then it jumps (up to 308 px).

Probes and data: `/private/tmp/claude-502/-Users-victornielsen-Documents-onsite/01e98fd7-9104-407b-ad38-1537f19378d7/scratchpad/qa3/a/probes/` (q36c, q36d, q1, q5) and `qa3/d/probes/` (undolag).

## Owns

The option parts of `packages/overlay/src/card.ts` (the change handlers, `sync()`, not `cardSpot`), `packages/vite/src/plugin.ts` (`onWritten`, the batch wait), their tests, `test/e2e/quick-options.test.ts` and new checks.

## Done when

- [ ] A move back to the take's last value while an earlier write is in flight sends its write: R, R, L ends on the right value in 20 of 20 bursts; a choice click back ends on the clicked value at 0, 5 and 10 ms.
- [ ] The cause of D3-7 is found; an undo right after a keep shows on the page within 300 ms, or the notes say why not.
- [ ] A take switch does not show the card at the old element for a frame, or the notes say why it cannot be avoided.
- [ ] Tests in `npm run check`, offline.

## Notes

### What changed

### Tests

### Rough edges
