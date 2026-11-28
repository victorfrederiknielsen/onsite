# 0001. Onsite is one npm package that runs inside the Vite dev server

- **Status:** Accepted
- **Date:** 2026-11-28
- **Deciders:** the person (the bootstrap prompt: "Build it as Node and TypeScript only, running inside the Vite dev server through the plugin"); the lead for the details below.

## Context

Onsite was prototyped inside Loupe (Loupe ADR 0062, tickets T-194 to T-200). The prototype had a thin Vite plugin and a separate Go server: the plugin stamped JSX and served takes, and Loupe held the log and ran the agent. The page reached Loupe through a proxy in the plugin, with a token kept in the dev server's process.

That split cost a second process, a second port, a token, an origin check at two places and a Go toolchain. Loupe needed it because Loupe already had the log, the runner and the event stream. Onsite has none of that to reuse, and the developer already runs a Node process: the Vite dev server.

## Decision

- **One package, `@onsite/vite`,** published as compiled ESM with `.d.ts`, built with tsdown. It bundles three internal workspace packages: `@onsite/core`, `@onsite/agent` and `@onsite/overlay`. Install: `npm i -D @onsite/vite`, then `plugins: [onsite(), react()]`.
- **The plugin hosts the server** in `configureServer`, in the dev server's own process. It is active in `serve` only.
- **Requests** go to plugin middleware under `/__onsite/` (contracts.ts, `Routes`). **The stream** goes over Vite's own WebSocket as custom events (contracts.ts, `WsEvents`). No second port, no token in the page, no CORS. Requests must be same-origin: `Origin` and `Sec-Fetch-Site` are checked, and https origins and the HTTP/2 `:authority` header are accepted.
- **The agent** runs through the Claude Agent SDK in Node, with four in-process tools: `src_list`, `src_read`, `src_write`, `src_edit`. They are scoped to the configured source folders (default `src/`). The agent may also read rule files (`AGENTS.md`, `CLAUDE.md`) and Markdown docs in the app's root, read-only. It uses the developer's own Claude login or `ANTHROPIC_API_KEY`.
- **The log** is `.onsite/log.jsonl` in the Vite root: one JSON event per line, appended and fsynced. The state is its fold. The agent's text deltas are not stored; the final reply is in the `took` event, and the reply so far lives in memory (`ThreadState.live`). On first run, Onsite adds `.onsite/` to the app's `.gitignore`, or tells the person when it cannot.
- **Crash safety,** kept from the prototype: each agent write is logged as it happens. Keep and Undo are write-ahead: log `changing` with every file before and after, write each file to a temporary file in the same folder and rename it, then log `changed`. At start, Onsite finishes an unfinished keep or undo from the log and fails an unfinished run.
- **Takes are file overlays** served by the plugin's `load` and `resolveId`, never files on disk. A switch is one HMR round (Vite 6's `hotUpdate` hook). Keep stops serving the take before it writes, so the write arrives as a normal HMR update with nothing new in view.
- **Config is the plugin's options,** typed, in the app's `vite.config.ts` (contracts.ts, `OnsiteOptions`). No config file.
- **The overlay** is one bundled browser file that the plugin serves at `/__onsite/overlay.js`. The app never compiles it. It lives in a shadow root and never changes the app's layout.
- **Support:** Vite 6 or later as a peer dependency; tested on Vite 6 and the latest. Node: the supported LTS lines, `^22.18.0 || >=24.11.0` (Node 20 reached its end of life in April 2026, and `@babel/parser` 8 needs this range). React 19 with the React Compiler.

## Consequences

- One install line and no second process. The developer's dev server now runs the agent: a crash of the agent code can take the dev server down, so the plugin catches every error at its edges.
- Every runtime dependency lands in the developer's dev server. We keep them few: the Agent SDK, `@babel/parser` and `magic-string`.
- Only Vite apps are supported. Next.js, webpack and other stacks need their own integration later.
- The trust boundary is the dev server's own origin: any page on that origin can ask the agent to change code. This is accepted for local development; the plugin never runs in `build`.
