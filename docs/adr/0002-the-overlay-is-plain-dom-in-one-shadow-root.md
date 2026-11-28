# 0002. The overlay is plain DOM in one shadow root, bundled with Vite's library mode

- **Status:** Accepted
- **Date:** 2026-11-28
- **Deciders:** the overlay's implementer (T-004), recorded by the lead.

## Context

The overlay runs inside the developer's own page, next to their own framework, styles and scripts. It must never change the app's layout (AGENTS.md, rule 10). It must load as one file that the app never compiles (ADR 0001). The options were a small view library (such as Preact or lit), or plain DOM.

## Decision

- **Plain DOM, no framework.** The overlay renders the folded `ThreadState` with small view functions (`packages/overlay/src/views.ts`). No framework runtime lands in the page, and nothing can clash with the app's React.
- **One host element,** `onsite-overlay[data-onsite-overlay]`, fixed, on `document.documentElement`, with a shadow root. Every drawing (flash, pins, Alt outlines, labels, menus) is a fixed box inside that shadow root. The overlay sets nothing on the app's elements.
- **Graphite tokens** are CSS custom properties `--os-*` on the host.
- **The bundle** is built with Vite's library mode (`npm run build -w packages/overlay`) into one ESM file, `packages/overlay/dist/overlay.js`. Its only import is `/@vite/client` at run time, for the hot context. The build aliases `@onsite/core` to its contracts, so no Node code reaches the browser.

## Consequences

- The bundle stays small (about 116 kB, 33 kB gzip, with the frame and the menu) and has no runtime dependency.
- View code is more verbose than with a framework. If the overlay grows a lot, revisit a tiny view library in a new ADR.
- The overlay does not load the canvas's fonts (Inter, JetBrains Mono); it falls back to system fonts.
