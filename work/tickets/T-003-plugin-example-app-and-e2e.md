---

id: T-003
title: The Vite plugin stamps, serves takes by HMR, hosts the routes and the stream, and the example app runs it in real Chrome tests
status: next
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

- [ ] `onsite(opts?: OnsiteOptions): Plugin` (default export of `@onsite/vite`), `apply: "serve"`, `enforce: "pre"`. With `enabled: false` it does nothing.
- [ ] **Stamps** on host JSX elements in the source folders, dev only, before the JSX transform. Works with `@vitejs/plugin-react` and with the React Compiler (`babel-plugin-react-compiler` through plugin-react's `babel` option): a test proves the stamps survive the compiler.
- [ ] **Takes.** `load` serves `core.shownFiles()`; `resolveId` serves files that only the shown take adds. On `CoreEvent` `shown` (reasons show, run, skip, undo) the plugin re-serves and sends **one HMR round** for every file whose served contents changed, through `hotUpdate`. Keep that path's fallback (one update per file after 1 s) and write down its reliance on the watcher's `change` event. On `shown` with reason "keep", stop serving the take with no HMR round.
- [ ] **Live writes and the flash.** On `CoreEvent` `wrote` for the shown take, re-serve that file, send its HMR update, compute the marks from the write's lines on the content just written (not on a later served file: fixes the T-196 rough edge "a later write can shift the lines"), and send `onsite:flash` after Vite has sent the update.
- [ ] **The Alt view.** `GET marks` returns `AltMarks`: for each open take and file, compare the take's file with its base (the take it started from, else disk), so a take that refines another counts only its own changes (fixes the T-196 rough edge "labels often say 3 takes"); move the lines into the served version and map them to stamps or selectors; group by the set of takes. Cap selectors per rule (Loupe: 30).
- [ ] **Routes** under `/__onsite/` for every key of `Routes`, answering JSON; errors as `ErrorBody` with the `OnsiteError` status. `GET` reads query parameters. Same-origin check on every route (Origin and Sec-Fetch-Site; https and HTTP/2 `:authority` accepted). No route answers outside `serve`.
- [ ] **The stream.** Every `CoreEvent` `state` and `text` goes to the page as `onsite:state` and `onsite:text` with `server.ws.send`. Add a `declare module "vite"` augmentation of `CustomEventMap` with `WsEvents` in this package, so `server.ws.send` is typed.
- [ ] **The overlay** at `OVERLAY_PATH`, injected with `transformIndexHtml`. Published mode: serve the bundled file built from `@onsite/overlay` by tsdown into `dist/`. Source mode (this repository, before a build): serve it through the dev server's own module pipeline, as `packages/overlay/dev/fake-server.ts` does. Until T-004 lands, the overlay entry is a stub; that is fine.
- [ ] **The core.** The plugin creates the core with `createCore({ root, src, agent: createClaudeAgent({ model }), makeTools: createTools })` once the dev server starts. Until T-001 and T-002 merge, use an in-memory stand-in for `OnsiteCore` in `src/standin.ts` and accept an internal test-only option to inject a core. The lead switches to the real core at merge.
- [ ] **Watcher.** The plugin's `config` hook adds `**/*${TMP_MARK}*` and `**/.onsite/**` to `server.watch.ignored`, keeping the app's own ignores (fixes the T-195 rough edge "the atomic write's temporary file").
- [ ] **Packaging.** `npm run build -w packages/vite` builds ESM JavaScript and `.d.ts` into `dist/` with tsdown; `@onsite/core`, `@onsite/agent` and `@onsite/overlay` are bundled in, the Agent SDK, `@babel/parser`, `magic-string` and `vite` stay external. The `package.json` `exports` for publishing point at `dist/` (keep a source condition, or the lead's choice, so the workspace still type-checks and tests without a build). `engines.node` is `>=20.19`. Do not publish.
- [ ] **Example app** (`examples/react-app`, Ledgerly, from Loupe): runs with `npm run dev` at the repository root with `onsite()` as its only change. Add a dark mode toggle to the example (a `data-theme` on `html`), so scheme detection can be tested.
- [ ] **Tests** in `npm run check`: stamp, takes, marks (ported); the origin checks (http, https, HTTP/2 `:authority`, a foreign origin, a cross-site fetch); a real Vite dev server with the React plugin and a stand-in core: a switch of two files is one `update` and no `full-reload`; a dev server that starts while a take shows serves it; Keep arrives as a normal `update`; a write of the shown take sends `onsite:flash` with marks; the routes answer the contract. Run the real-server test against Vite 6 and the latest: install Vite 6 under `test/vite6/` (or an npm alias such as `vite6@npm:vite@6`) and run the same test file twice. Ask the lead before adding the dependency.
- [ ] **E2E** in `test/e2e` with `playwright-core` and the system Chrome (`findChrome()`): skip without Chrome. `layout.test.ts`: the example page's every stamped element's box and the scroll size are the same with the overlay's flash, pins and Alt view on and with the overlay removed, and no attribute changed on the app. Then e2e scripts for the milestone flow (ask, stream, flash, switch, keep, skip, undo, crash recovery, comments, changes, export) with the fake agent, marked `skip` until the streams land. An HTTPS test with a self-signed certificate (`@vitejs/plugin-basic-ssl` or a generated one; ask the lead before adding a dependency) checks the routes and the stream over HTTP/2.

## Notes

- The stand-in core must follow `OnsiteCore` exactly, so the switch to the real core is one line.
- Keep runtime dependencies to `@babel/parser` and `magic-string` (already installed).

### What changed

### Tests

### Rough edges
