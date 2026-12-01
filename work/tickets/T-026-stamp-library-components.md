---
id: T-026
title: A component from a package carries a stamp, so a click selects it on its own
status: doing
owner: agent
adr:
---

## Why

On flagd-ui (React 19, Vite 8, Web Awesome), an Alt-click on the "Advanced" tab button selects the `<li>` around the whole button group, and a click on the dark-mode switch selects its `<li>`. The stamp goes only on host JSX elements (lower-case tags). `<WaButton>` and `<WaSwitch>` are React wrappers from `@awesome.me/webawesome`: they render `<wa-button>` and `<wa-switch>` from `node_modules`, so no stamp reaches them, and `stamped()` falls back to the nearest stamped ancestor. The same happens with any UI library: MUI, Radix, Chakra, Mantine, Shoelace. The person asked, 2026-12-01: "yes, write the ticket and build it".

Most such wrappers pass unknown props through to their root DOM element. `@lit/react`'s `createComponent` (which Web Awesome uses) sets an unknown prop as an attribute on the custom element. MUI, Radix and most others spread rest props onto the root. So a stamp written on the usage site, `<WaButton data-onsite-src="src/App.tsx:112:13" …>`, reaches the element on the page and names the line in the person's own code, which is the only code they can change.

## Owns

`packages/vite` (stamp.ts, plugin.ts and their tests), `packages/overlay` only if picking needs a change, `test/e2e`, `README.md`.

## Done when

- [ ] The stamp also goes on a JSX element whose name is a component imported from a package: a bare import specifier (`@awesome.me/webawesome/dist/react`, `@mui/material`), not a relative path, not an alias that resolves inside the source folders. Member names count when their root is such an import (`<Dialog.Root>` with `import * as Dialog from "@radix-ui/react-dialog"`). The stamp names the usage site, and COMP_ATTR names the enclosing component, as for host elements.
- [ ] Components defined in the person's own code keep today's rule: no stamp on `<Card>`. Their DOM elements carry the stamp of the file that writes them.
- [ ] Never stamped: anything from `react` and `react-dom` (Fragment warns on unknown props; StrictMode, Suspense, Profiler, Context providers), and an element that already has the attribute.
- [ ] When the wrapper passes the attribute on, a click inside the component (also inside its shadow root) selects that component: the frame outlines `wa-button`, not the `<li>`. When it does not pass it on, picking falls back to the nearest stamped ancestor, as today. No error, no React warning in either case.
- [ ] An option turns it off: `onsite({ stampPackages: false })`, default true, in the README's options table, in case a library rejects unknown props.
- [ ] The README says what gets a stamp, and that a library component is selectable when it passes `data-*` props to its root.
- [ ] Tests in `npm run check`, offline.

## Notes

### What changed

### Tests

### Rough edges
