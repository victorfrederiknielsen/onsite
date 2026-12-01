---
id: T-026
title: A component from a package carries a stamp, so a click selects it on its own
status: done
owner: agent
adr:
---

## Why

On flagd-ui (React 19, Vite 8, Web Awesome), an Alt-click on the "Advanced" tab button selects the `<li>` around the whole button group, and a click on the dark-mode switch selects its `<li>`. The stamp goes only on host JSX elements (lower-case tags). `<WaButton>` and `<WaSwitch>` are React wrappers from `@awesome.me/webawesome`: they render `<wa-button>` and `<wa-switch>` from `node_modules`, so no stamp reaches them, and `stamped()` falls back to the nearest stamped ancestor. The same happens with any UI library: MUI, Radix, Chakra, Mantine, Shoelace. The person asked, 2026-12-01: "yes, write the ticket and build it".

Most such wrappers pass unknown props through to their root DOM element. `@lit/react`'s `createComponent` (which Web Awesome uses) sets an unknown prop as an attribute on the custom element. MUI, Radix and most others spread rest props onto the root. So a stamp written on the usage site, `<WaButton data-onsite-src="src/App.tsx:112:13" …>`, reaches the element on the page and names the line in the person's own code, which is the only code they can change.

## Owns

`packages/vite` (stamp.ts, plugin.ts and their tests), `packages/overlay` only if picking needs a change, `test/e2e`, `README.md`.

## Done when

- [x] The stamp also goes on a JSX element whose name is a component imported from a package: a bare import specifier (`@awesome.me/webawesome/dist/react`, `@mui/material`), not a relative path, not an alias that resolves inside the source folders. Member names count when their root is such an import (`<Dialog.Root>` with `import * as Dialog from "@radix-ui/react-dialog"`). The stamp names the usage site, and COMP_ATTR names the enclosing component, as for host elements.
- [x] Components defined in the person's own code keep today's rule: no stamp on `<Card>`. Their DOM elements carry the stamp of the file that writes them.
- [x] Never stamped: anything from `react` and `react-dom` (Fragment warns on unknown props; StrictMode, Suspense, Profiler, Context providers), and an element that already has the attribute.
- [x] When the wrapper passes the attribute on, a click inside the component (also inside its shadow root) selects that component: the frame outlines `wa-button`, not the `<li>`. When it does not pass it on, picking falls back to the nearest stamped ancestor, as today. No error, no React warning in either case.
- [x] An option turns it off: `onsite({ stampPackages: false })`, default true, in the README's options table, in case a library rejects unknown props.
- [x] The README says what gets a stamp, and that a library component is selectable when it passes `data-*` props to its root.
- [x] Tests in `npm run check`, offline.

## Notes

### What changed

- `stamp.ts`: `stamp()` is async and takes `{ isPackage }`. It still stamps each host element. It now also stamps a JSX element whose name, or the root of whose member name, is a value import from a bare specifier (`isBare`: not relative, not absolute, no scheme such as `virtual:` or `node:`). Type-only imports and anything from `react`, `react-dom` and their subpaths never count. `stamp()` asks `isPackage` once per specifier and stamps only the yes answers. With no `isPackage`, each bare specifier is a package; with `isPackage: null`, only host elements get a stamp. The stamp goes after the name and its type arguments (`<Select<Row> …>`), names the usage site, and carries COMP_ATTR as for host elements. An element that has the attribute is left alone.
- `plugin.ts`: how it tells a package from the app's own code. The transform asks Vite's own resolver: `this.resolve(spec, file, { skipSelf: true })`. A specifier that resolves into a source folder, outside `node_modules`, is the app's own code; this covers `resolve.alias`, tsconfig paths through a plugin or Vite's own option, and `package.json` `imports`. A specifier that resolves anywhere else (`node_modules`, the dep optimizer's cache, a workspace package outside the source folders) is a package. A specifier that does not resolve gets no stamp. It is cheap: the plugin asks only about specifiers that a JSX element in the file uses, and it keeps each answer by importer folder and specifier for the dev server's life (a failed resolve is not kept). A config change restarts the server, which makes a new plugin and so clears the answers.
- `contracts.ts`: `OnsiteOptions.stampPackages` (default true). `false` passes `isPackage: null`.
- README: a "What you can select" section (what gets a stamp, and that a library component is selectable when it passes `data-*` props on), and `stampPackages` in the options table.
- `test/e2e/harness.ts`: `startApp` takes `prepare(root)`, to change the copy before the server starts.
- The overlay did not change. A click inside a shadow root reaches the document's listener with the host as `e.target`, so `stamped()` picks the custom element. The e2e test and flagd-ui confirm it.

### Tests

- `stamp.test.ts`: a named, renamed, namespace (`<Dialog.Root>`, `<Dialog.Content.Inner>`), default and `motion.div` import from a package gets the usage-site stamp and its component; the stamp goes after type arguments; each specifier is asked once, and never for react, react-dom, a relative path, a type-only import or `virtual:`; React's `StrictMode`, `Suspense`, `Fragment`, `React.Fragment`, the app's own `<Card>` (an alias that `isPackage` refuses), `./Badge` and a stamped element stay as they are; the default and `isPackage: null`; an async answer; `isBare`.
- `plugin.test.ts`: a real Vite dev server with `resolve.alias` `@` → `src` and a fixture package in `node_modules`. `<Fancy>` from the package gets a stamp; `<Card>` from `@/ui/Card` does not. With `stampPackages: false`, only host elements get one.
- `test/e2e/library.test.ts` (real Chrome, offline): a fixture package with `FxButtonReact`, which passes every prop to `<fx-button>` with an open shadow root (as `@lit/react` does), and `Plain`, which passes none on. `<fx-button>` carries `src/main.tsx:6:5`. An Alt-click on the label inside the shadow root pins `fx-button` (the pinned box matches its box). An Alt-click on `Plain`'s `<em>` pins the `<p>` around it. The console shows no error and no warning.
- `npm run check`, twice before the last commit: 54 files, 517 passed, 1 skipped, both times. 11 of them are new.
- By hand on a copy of flagd-ui (React 19, Vite 8.0.16, Web Awesome) with the packed plugin, port 8081. Alt-click on `wa-button:nth-of-type(2)` ("Advanced") pins `wa-button` at `src/App.tsx:115:15` (before: the `<li>`). Alt-click on `wa-switch` pins `wa-switch` at `src/App.tsx:126:13`; its box equals the `<li>`'s box, and the hover tag ("App · App.tsx:126") shows that the switch, not the `<li>` at line 125, is the pick. A `wa-card h2` pins the `h2` at `src/App.tsx:156:19`, as before. A key cell and a state badge pick the `td` and `span`, as before. No page error; the only console message is Lit's own "Lit is in dev mode" warning. The screenshots show the frame on the Advanced button and on the switch.

### Rough edges

- The flash and the ⌥ view still mark host elements only (`marks.ts` `touched`). A take that changes only a `<WaButton>` line marks the nearest host element around it, such as the `<li>`.
- A component that passes unknown props to a Fragment can make React warn, and Headless UI's `as={Fragment}` throws when its child is not one element. `stampPackages: false` is the way out.
- A component that passes `data-*` props to an inner element, not its root, gets that inner element selected.
- A provider or other component that renders no DOM (`<ThemeProvider>`, `<QueryClientProvider>`) gets a stamp that goes nowhere. It is harmless, but it is extra code in the dev transform.
- The import check does not follow scopes: a local binding inside a function with the same name as a package import counts as the import.
- A component that the app re-exports from its own file (`src/ui/index.ts` re-exporting `@mui/material`) is the app's own code by this rule, so it gets no stamp.
- On flagd-ui, `<WaButtonGroup>` now carries a stamp too, so a click on the group's own area (not on a button) selects the group, not the `<li>`. Not tried by hand.
