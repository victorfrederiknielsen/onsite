---
id: T-005
title: The overlay, the plugin, the core and the agent work together on the example app, with the fake agent and one real run
status: done
owner: agent "plugin" (with the lead)
adr: 0001
---

## Why

The bootstrap prompt's integration phase: the four streams (T-001 to T-004) built against fakes and contracts. This ticket wires them and proves the milestone flow.

## Done when

- [x] Merge T-001 and T-002, then T-003, switching the plugin from the stand-in to the real core and agent. Then T-004, and turn on T-003's skipped e2e scripts.
- [x] The milestone flow runs end to end in real Chrome with the fake agent: ask, stream, flash, switch, keep, skip, undo, crash recovery (kill the dev server mid-run and mid-keep, start it again), comments, changes, export.
- [x] One real run on the example app with the real agent: screenshots and the cost in the notes.
- [x] What the integration finds becomes new tickets.

## Notes

### What changed (2026-11-28)

- **`npm run dev` from a fresh clone, no build.** `packages/vite` exports point at the TypeScript source again (`".": "./src/index.ts"`); Node strips the types. npm cannot override `exports` at publish time, so `prepack` runs `scripts/manifest.mjs publish` (exports to `dist/`, the postinstall dropped) and `postpack` restores the workspace form. The example's dev script is plain `vite` again: no `NODE_OPTIONS`, so it works on every platform. `npm run check` needs no build.
- **The real overlay in both modes.** Source mode: the plugin's `resolveId` gives the overlay's imports of `@onsite/core` the file `contracts.ts`, as the overlay's own Vite configs do, so no Node code reaches the browser. Published mode: `npm run build -w packages/vite` builds the overlay (`npm run build -w @onsite/overlay`), then tsdown copies `packages/overlay/dist/overlay.js` to `dist/overlay.js` (88 kB). Checked in Chrome on the example app: the host `onsite-overlay[data-onsite-overlay]` mounts and talks to the real server.
- **Vite 6 for the tests lives apart.** The `vite6` alias could link `node_modules/.bin/vite` to Vite 6. Vite 6 and its React plugin 5 now sit in `packages/vite/test/vite6` with their own lockfile; `packages/vite`'s postinstall (`scripts/vite6.mjs`) runs `npm ci` there. After `npm ci` and after `npm i`, `node_modules/.bin/vite` is Vite 8. The Node resolve hook is gone: that React plugin finds Vite 6 next to it.
- **The e2e tests use the real overlay** (`test/e2e`):
  - `layout.test.ts`: pins with Alt-click (the panel opens), a streamed write that flashes, hold Alt with the version menu open. Every stamped element's box and the scroll size match those with the host removed, with the flash on and with the Alt view on; no attribute changes on the app.
  - `flow.test.ts`, all through the overlay's UI: select and ask, the reply streams, flash, switch from the take bar, hold Alt, Keep (disk changes, nothing new in view), Undo, Takes of 2, switch, Skip, a comment with its pin, the Changes view and the Export prompt. Typed text and a marker on `window` survive every step: no page reload.
  - `recovery.test.ts`: the dev server runs in its own process (`serve.ts`). The test kills it with SIGKILL mid-run (after the first write) and starts it again: the run fails with "Onsite stopped during this run.", the take keeps its write and still shows, the disk is untouched. Then it kills it mid-keep (`serve.ts` hangs after the core logs `changing` and stops serving the take, before any file is written): the disk is untouched; after the next start the keep is finished, the take is kept and the page shows it.
  - `https.test.ts`: unchanged, now with the real overlay on the page.
- **Small changes in other packages:** none. Everything is in `packages/vite`, `examples/react-app` and `test/e2e`.

### Tests

`npm run check`: 203 passed, 1 skipped (the agent package's real-SDK test). The real-server test ran on Vite 6.4.6 and 8.4.0. The Chrome tests ran (Chrome is installed); each e2e file passed three times in a row.

### The real run (2026-11-28)

The example app itself (`examples/react-app`), the real core and agent through `onsite({ model: "claude-haiku-4-5" })`, the React plugin, headless Chrome through playwright-core, driven through the overlay's UI. The driver script is `realrun.mjs` in the session's scratch folder. Screenshots, the HMR log and the final state are in `/private/tmp/onsite-t005-shots/` (`01-projects.png` to `13-undone.png`, `hmr.log`, `state.json`).

| Step | Result | Cost |
|---|---|---|
| Alt-click the first project's budget block; ask "Make the project budget easier to read at a glance." (02 to 04) | Take 1 in 1 min 11 s, 5 steps: `ProjectCard.tsx` and `styles.css`. The amount is large, with "of $42,000" beside it; the percent sits on the same line. Each write landed by HMR while the run worked. | $0.097 |
| Takes of 2 (on Take 1): "Give me two different ways to show how much budget is left." (05, 06) | Takes 2 and 3 in 1 min 21 s, 8 steps. Take 2: the money left as the main number with "25% left". Take 3: the money left, then "Spent $31,500 of $42,000" under it. | $0.098 |
| Switch Take 1, Take 2, Take 3, Original (07 to 10) | One HMR round per switch; two-file switches were one line: `hmr update /src/components/ProjectCard.tsx, /src/styles.css`. | none |
| Hold Alt on Take 3 (11) | Outlines on the changed budget blocks and labels per group of takes. | none |
| Keep Take 3, then Undo (12, 13) | Keep wrote both files and showed nothing new; Undo put them back. `git status` was clean after it. | none |

Total model cost: **$0.195**. The page loaded once: a marker on `window` survived every step. The dev server logged 12 `hmr update` lines and no `page reload`. No page errors.

### Rough edges

New tickets:

- **T-006** A release step packs `@onsite/vite` and proves the tarball in a clean app (the prepack and postpack swap is fragile, and no test installs the tarball).
- **T-007** The Vite 6 test setup installs without a nested npm call.
- **T-008** The reply shows the agent's final answer once (the real run's reply repeated its opening sentence across turns).
- **T-009** Take labels are short concepts, and the reply's bold text shows as bold (a label became a whole paragraph with a stray `**`).
- **T-010** The hold-Alt labels never cover each other (three labels piled up on the first card).
- **T-011** The files that a keep or an undo writes land in one HMR round (they come as one update per file; an undo can render a mix of two versions for a moment).

Also seen, not filed:

- After a reload, the overlay restores its open panel from `sessionStorage`, so the dock is hidden. The tests wait for the host, not the dock.
- The browser asks for `/favicon.ico` and gets a 404; the example app has no icon.
- The first Haiku 4.5 run took 7 turns and about 62,000 input tokens for a one-component change. A stronger model may cost more per token but fewer turns; worth a comparison when the prompt changes.

### Closed

2026-11-29: closed by the lead. The open points moved to T-006 to T-011.
