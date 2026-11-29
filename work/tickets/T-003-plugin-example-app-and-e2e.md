---
id: T-003
title: The Vite plugin stamps, serves takes by HMR, hosts the routes and the stream, and the example app runs it in real Chrome tests
status: done
owner: agent "plugin" (streams C and F of the bootstrap prompt)
adr: 0001
---

## Why

The bootstrap prompt, streams C and F: the plugin is the product's one install line, and it must work with the app's own Vite config untouched apart from `onsite()`, also under HTTPS and HTTP/2, on React 19 with the React Compiler. The example app and the real-Chrome tests prove it, above all that the overlay never changes the app's layout.

## Owns

`packages/vite/`, `examples/`, `test/e2e/`.

## Read first

Loupe is at `LOUPE=/Users/victornielsen/Documents/designthingy`.

- `$LOUPE/docs/adr/0062-*.md`, `$LOUPE/work/tickets/T-195-*.md`, `T-196-*.md` (their rough edges are your bug list where they touch the plugin).
- `$LOUPE/integrations/vite/src/`: `stamp.ts`, `takes.ts`, `marks.ts` (copy, rename `loupe` to `onsite`, attributes from `SRC_ATTR` and `COMP_ATTR` in contracts); `index.ts` (rewrite: keep `load`, `resolveId`, the one-HMR-round switch through `hotUpdate`, the Keep sequence; drop the proxy and `findLoupe`); `loupe.ts` (keep only `sameOrigin` and `appOrigin`: `:authority`, https origins); the tests, above all `plugin.test.ts` (real Vite server, no `full-reload`) and `layout.test.ts` (no layout impact, real Chrome).
- `packages/core/src/contracts.ts`: `OnsiteCore`, `CoreEvent`, `Routes`, `WsEvents`, `OnsiteOptions`, `Marks`, `AltMarks`, `TMP_MARK`, `ROUTE_PREFIX`, `OVERLAY_PATH`.

## Done when

- [x] `onsite(opts?: OnsiteOptions): Plugin` (default export of `@onsite/vite`), `apply: "serve"`, `enforce: "pre"`. With `enabled: false` it does nothing.
- [x] **Stamps** on host JSX elements in the source folders, dev only, before the JSX transform. Works with `@vitejs/plugin-react` and with the React Compiler (`babel-plugin-react-compiler` through plugin-react's `babel` option): a test proves the stamps survive the compiler.
- [x] **Takes.** `load` serves `core.shownFiles()`; `resolveId` serves files that only the shown take adds. On `CoreEvent` `shown` (reasons show, run, skip, undo) the plugin re-serves and sends **one HMR round** for every file whose served contents changed, through `hotUpdate`. Keep that path's fallback (one update per file after 1 s) and write down its reliance on the watcher's `change` event. On `shown` with reason "keep", stop serving the take with no HMR round.
- [x] **Live writes and the flash.** On `CoreEvent` `wrote` for the shown take, re-serve that file, send its HMR update, compute the marks from the write's lines on the content just written (not on a later served file: fixes the T-196 rough edge "a later write can shift the lines"), and send `onsite:flash` after Vite has sent the update.
- [x] **The Alt view.** `GET marks` returns `AltMarks`: for each open take and file, compare the take's file with its base (the take it started from, else disk), so a take that refines another counts only its own changes (fixes the T-196 rough edge "labels often say 3 takes"); move the lines into the served version and map them to stamps or selectors; group by the set of takes. Cap selectors per rule (Loupe: 30).
- [x] **Routes** under `/__onsite/` for every key of `Routes`, answering JSON; errors as `ErrorBody` with the `OnsiteError` status. `GET` reads query parameters. Same-origin check on every route (Origin and Sec-Fetch-Site; https and HTTP/2 `:authority` accepted). No route answers outside `serve`.
- [x] **The stream.** Every `CoreEvent` `state` and `text` goes to the page as `onsite:state` and `onsite:text` with `server.ws.send`. Add a `declare module "vite"` augmentation of `CustomEventMap` with `WsEvents` in this package, so `server.ws.send` is typed.
- [x] **The overlay** at `OVERLAY_PATH`, injected with `transformIndexHtml`. Published mode: serve the bundled file built from `@onsite/overlay` by tsdown into `dist/`. Source mode (this repository, before a build): serve it through the dev server's own module pipeline, as `packages/overlay/dev/fake-server.ts` does. Until T-004 lands, the overlay entry is a stub; that is fine.
- [x] **The core.** The plugin creates the core with `createCore({ root, src, agent: createClaudeAgent({ model }), makeTools: createTools })` once the dev server starts. Until T-001 and T-002 merge, use an in-memory stand-in for `OnsiteCore` in `src/standin.ts` and accept an internal test-only option to inject a core. The lead switches to the real core at merge.
- [x] **Watcher.** The plugin's `config` hook adds `**/*${TMP_MARK}*` and `**/.onsite/**` to `server.watch.ignored`, keeping the app's own ignores (fixes the T-195 rough edge "the atomic write's temporary file").
- [x] **Packaging.** `npm run build -w packages/vite` builds ESM JavaScript and `.d.ts` into `dist/` with tsdown; `@onsite/core`, `@onsite/agent` and `@onsite/overlay` are bundled in, the Agent SDK, `@babel/parser`, `magic-string` and `vite` stay external. The `package.json` `exports` for publishing point at `dist/` (keep a source condition, or the lead's choice, so the workspace still type-checks and tests without a build). `engines.node` is `>=20.19`. Do not publish.
- [x] **Example app** (`examples/react-app`, Ledgerly, from Loupe): runs with `npm run dev` at the repository root with `onsite()` as its only change. Add a dark mode toggle to the example (a `data-theme` on `html`), so scheme detection can be tested.
- [x] **Tests** in `npm run check`: stamp, takes, marks (ported); the origin checks (http, https, HTTP/2 `:authority`, a foreign origin, a cross-site fetch); a real Vite dev server with the React plugin and a stand-in core: a switch of two files is one `update` and no `full-reload`; a dev server that starts while a take shows serves it; Keep arrives as a normal `update`; a write of the shown take sends `onsite:flash` with marks; the routes answer the contract. Run the real-server test against Vite 6 and the latest: install Vite 6 under `test/vite6/` (or an npm alias such as `vite6@npm:vite@6`) and run the same test file twice. Ask the lead before adding the dependency.
- [x] **E2E** in `test/e2e` with `playwright-core` and the system Chrome (`findChrome()`): skip without Chrome. `layout.test.ts`: the example page's every stamped element's box and the scroll size are the same with the overlay's flash, pins and Alt view on and with the overlay removed, and no attribute changed on the app. Then e2e scripts for the milestone flow (ask, stream, flash, switch, keep, skip, undo, crash recovery, comments, changes, export) with the fake agent, marked `skip` until the streams land. An HTTPS test with a self-signed certificate (`@vitejs/plugin-basic-ssl` or a generated one; ask the lead before adding a dependency) checks the routes and the stream over HTTP/2.

## Notes

- The stand-in core must follow `OnsiteCore` exactly, so the switch to the real core is one line.
- Keep runtime dependencies to `@babel/parser` and `magic-string` (already installed).

### What changed (2026-11-28)

- **The plugin** (`packages/vite/src/plugin.ts`). `onsite()` in `index.ts` calls `createPlugin(opts)`. `createPlugin(opts, internal)` takes test-only options: `core` (inject a core), `overlayFile`, `overlayEntry`, `batchWait`. `@onsite/vite/internal` exports it for the e2e tests; it points at the source and is not in the published files.
- **The core.** `src/core.ts` makes the real core: `createCore({ root, src, agent: createClaudeAgent({ model, cwd: root }), makeTools: createTools })`. The in-memory stand-in was used until T-001 and T-002 merged, then removed. Tests use the real core with the `FakeAgent`. If the core fails to start, the app still runs and every route answers 500 `internal` with the reason. The plugin calls `close()` once when the dev server closes.
- **Ported from Loupe:** `stamp.ts`, `takes.ts` (now for several source folders), `marks.ts`, and `origin.ts` (`sameOrigin`, `appOrigin`). The marks' line diff now uses the core's `diffLines` (Myers). One rule gives at most 30 selectors (`MAX_SELECTORS_PER_RULE`).
- **Takes.** `load` serves the shown take; `resolveId` serves a file that only the take adds, by a relative import, by its absolute path (the React plugin imports a module's own exports that way), and by its root-relative URL (as the page asks for it). Both hooks wait for the core, so a dev server that starts while a take shows serves it.
- **One HMR round** per switch, through `hotUpdate`. It relies on emitting the watcher's `change` event for one of the files, which Vite does not document for plugins. If the hook does not run within 1 s, each module gets its own update.
- **Keep** stops serving the take with no HMR round when the core sends `shown` with reason "keep" for the take that the keep route keeps. A failed keep re-serves what the core shows.
- **Flash.** On `wrote` for the shown take, the plugin re-serves, sends the update, then `onsite:flash`. The marks come from the content of that write, at once (fixes the T-196 rough edge). The first write of take 1 comes before its `shown` (reason "run"): the plugin keeps that flash and sends it after the round.
- **Alt view** (`alt.ts`). Each open take's file is compared with its base take's version, else the disk, so a refining take counts only its own changes (fixes the T-196 rough edge "3 takes"). Marks are grouped by the set of takes.
- **Routes** (`routes.ts`) check same-origin first, then the request's shape, then call the core. Errors are `ErrorBody` with the `STATUS` of the code. Bodies over 1 MB answer `too_large`.
- **Watcher.** The `config` hook adds `**/*.onsite-tmp-*` and `**/.onsite/**` to `server.watch.ignored`. Vite joins them with the app's own ignores. A disabled watcher (`watch: null`) stays disabled.
- **Overlay.** `transformIndexHtml` adds `<script type="module" src="/__onsite/overlay.js">` (with Vite's `base`). Published mode: the middleware serves `dist/overlay.js`, which sits next to `dist/index.mjs`. Source mode (no `overlay.js` next to the module): `resolveId` maps `/__onsite/overlay.js` to the entry of `@onsite/overlay`, and Vite's own pipeline serves it.
- **Stream.** `state` and `text` events go out as `onsite:state` and `onsite:text` with `server.ws.send`. `index.ts` augments Vite's `CustomEventMap` (`declare module "vite"`).
- **Packaging.** `npm run build -w packages/vite` (tsdown) writes `dist/index.mjs`, `dist/index.d.mts` and `dist/overlay.js`. `@onsite/core` and `@onsite/agent` are bundled; Vite, the Agent SDK, zod, `@babel/parser` and `magic-string` stay external. `exports["."]` has a `source` condition first, then `types` and `default` in `dist/`. The internal packages moved to devDependencies; the Agent SDK and zod are runtime dependencies, because the bundled agent imports them. The package stays `private: true`.
- **Example app.** `npm run dev` runs it with `NODE_OPTIONS=--conditions=source`, so the workspace runs from source without a build. A "Dark mode" button in the sidebar sets `data-theme="dark"` on `<html>`. A `.gitignore` with `.onsite/` keeps the core's notice quiet.

### Tests

- `packages/vite/src`: `stamp`, `takes`, `marks`, `origin` (http, https, HTTP/2 `:authority`, a foreign origin, a cross-site fetch).
- `server.test.ts`: a real Vite dev server with the React plugin and the real core, run against Vite 6.4.6 and the latest (8.4.0). A dev server that starts while a take shows serves it, stamped; the watcher keeps the app's ignores; a switch of two files is one `update` and no `full-reload`, and writes no file; the Alt view counts only a take's own changes; writes land by HMR, then `onsite:flash` with marks on the content just written; a file that only the take adds resolves and loads; Keep arrives as a normal `update` and leaves no temporary file; every route answers the contract, with the right errors and the origin checks.
- `compiler.test.ts`: the stamps survive `babel-plugin-react-compiler` through `@rolldown/plugin-babel`, and the React plugin's own `compiler: true`, with `onsite()` first or last.
- `plugin.test.ts`: `enabled: false`; serve only; the published overlay; a core that fails to start; close.
- `test/e2e` (real Chrome, skip without it): `layout.test.ts`, `flow.test.ts` (ask, stream, flash, switch, keep, undo, takes, skip, comments, changes, export through the routes; crash recovery and the overlay-UI steps are `skip`), `https.test.ts` (HTTP/2 in Chrome and from Node's `http2` client).

### Rough edges

- **Vite 6 test setup** (superseded in T-005: Vite 6 now has its own folder, `packages/vite/test/vite6`). Vite 6 and its React plugin 5 are dev aliases (`vite6`, `vite6-plugin-react`). That React plugin imports "vite" and would get Vite 8, so `versions.ts` registers a Node resolve hook (`module.registerHooks`, Node 22.15+) that sends its imports to `vite6`. On an older Node the Vite 6 run is left out. The `vite6` alias also has a `vite` bin: a fresh `npm ci` links `node_modules/.bin/vite` to Vite 8, but an incremental `npm i` of the alias once linked it to Vite 6. If `npx vite` reports 6.x, run `npm ci`. A `file:` package for Vite 6 did not work: npm placed its dependencies wrongly in the workspace.
- **Source condition** (superseded in T-005: the workspace exports point at the source; `prepack` swaps them to `dist/`). Node needs `--conditions=source` to load `@onsite/vite` from source; the example's dev script sets it in `NODE_OPTIONS` (POSIX shells only). Vitest cannot use a custom condition without a change to the root config, so the e2e tests import `@onsite/vite/internal`, which points at the source unconditionally.
- **Layout test and the stub overlay.** Until T-004, the overlay draws nothing, so the layout test proves the plugin's side and that no attribute changes, not the overlay's drawings. It removes every element outside `#root` that is not a script, and expects at most one (the overlay's host).
- **Flash without an update.** When the written file is not in the module graph (the page does not use it), no `update` is sent, but `onsite:flash` still is. The overlay must not wait for `vite:afterUpdate` forever.
- **HMR fallback** is not covered by a test: the hook always ran in Vite 6 and 8.
- `@babel/parser` 8 declares `node: ^22.18.0 || >=24.11.0`, narrower than our `engines.node` `>=20.19`.
- Kept from Loupe: while a take shows, a hand edit to the same file on disk does not show. `base` other than "/" is handled for the routes and the script tag, but not tested.

### Closed

2026-11-29: closed by the lead. The open points moved to T-006 to T-011.
