---
id: T-027
title: A design base in Settings gives the agent a baseline look, such as shadcn/ui with Lucide icons
status: done
owner: agent
adr: 0010
---

## Why

The person, 2026-12-01: "This app works really well when there's a decent baseline, but when the starting point isn't that great the results are also not perfect. Maybe we add an option to use a base such as Shadcn/lucide etc etc. For now it's an option in the settings, by default it's off."

Today the agent follows what the app already does. In a plain app, such as flagd-ui with inline styles in one file, a take has little to build on. A known design base gives the agent a consistent baseline: spacing, radius, type scale, component anatomy, states, focus rings and icons.

## Owns

`packages/core` (contracts.ts `Prefs` and `AgentAsk` through the lead, the prefs and the export), `packages/agent` (the prompt and the base guides), `packages/vite` (reading the app's package.json), `packages/overlay` (menu.ts Settings), `docs/adr/0010-*`, `README.md`.

## Done when

- [x] Settings has a row "Design base" with a select: **Off** (the default), **shadcn/ui + Lucide**, **Radix Themes + Radix Icons**, **Material 3 + Material Symbols**. A short note under it says what it does. The choice is saved in the prefs, as the model and the default takes are, so it lasts across reloads and applies to every later ask.
- [x] With a base chosen, the agent's system prompt carries a short guide for that base, in plain language: spacing scale, radius, type scale, colour use, borders and shadows, component anatomy (buttons, inputs, cards, badges, tables, dialogs), hover, focus and disabled states, and the icon set. Each guide stays under about 60 lines. The guides live in one file in `packages/agent`.
- [x] The guide says what wins:
  - The person's words win over the base.
  - The app's brand colours and fonts stay when the app has them.
  - The base sets the rest.
- [x] The agent never adds a dependency, so the plugin reads the app's `package.json` (dependencies and devDependencies) and tells the agent which of the base's packages are installed:
  - **Installed** (such as `lucide-react`, `tailwindcss`, `@radix-ui/themes`, `@mui/material`): the agent may import from them.
  - **Not installed:** the agent reproduces the look with the app's own styling, such as CSS, inline styles or CSS modules, and writes icons as inline SVG with the icon set's own paths.
- [x] Each ask records the base it ran with in the log. The export names the base, so the person's coding agent can follow it.
- [x] Off means no change: the prompt, the ask and the export are as today.
- [x] Write ADR 0010 for the decision. Cover the options weighed: a prompt guide versus shipping component files, and a base per project versus per ask.
- [x] README: the Settings row and what a base does.
- [x] Tests in `npm run check`, offline.

## Notes

### What changed

- `contracts.ts`: `DesignBase` (`"shadcn" | "radix" | "material"`), `DESIGN_BASES` and `DESIGN_BASE_NAMES`. New optional fields, added at the end: `Prefs.designBase`, `LogPayloads.asked.designBase`, and `AgentAsk.designBase` with `AgentAsk.designPackages`. The field is `designBase`, not `base`, because `base` already means the take that an ask refines. I did not touch `RUN_TIMEOUT_MS`, `MAX_CALLS` or the timers.
- `prefs.ts`: `designBase` is checked like the other fields. An unknown value is refused on save and read as Off; null goes back to Off.
- `core.ts`: `ask()` and `again()` read the prefs and log the base with the ask. `work()` takes the base from the logged ask, not from the prefs, so a queued ask runs with the base it was sent with. `CreateCoreOptions.designPackages(base)` gives the installed packages; a failed call counts as none. Off sets no field on the ask or the log.
- `export.ts`: with a base, one more step under "How to build it" names the base, says what wins, and says to add no dependency. Each ask that ran with a base says so under "What the person asked".
- `packages/agent/src/bases.ts`: the three guides (34 to 35 lines each, 4.4 to 4.9 KB) and each base's package list. `prompt.ts`: with a base, a "Design base" section after "Design taste" says what wins, which of the base's packages the app has, how to build the look without them, then the guide. The taste line "Do not bring in a new look" and the package rule in "Code rules" change to allow the base and its installed packages. Without a base, or with an unknown one, the system prompt is byte for byte as before.
- `packages/vite/src/packages.ts`: `installedOf(root, wanted)` reads `package.json` at the Vite root, on each run, and returns the wanted packages in `dependencies` or `devDependencies`. `core.ts` in the plugin wires it to `basePackages()`.
- Overlay: `Overlay.designBase`, loaded and saved with the prefs. `menu.ts` Settings has a "Design base" row after Model, with a select and a note that changes with the choice.
- ADR 0010 and a README section "Design base".

### Tests

- `prefs.test.ts`: each base saves and reads back; a partial save keeps it; null goes back to Off; an unknown base in the file reads as Off; a bad base is refused. The "every field" round trip includes it.
- `core.test.ts`: the ask logs the base; the run gets `designBase` and the installed packages from `designPackages`; a base with no packages gets `[]`; Off sets neither field and does not call `designPackages`. A queued ask keeps its base after the person switches to Off.
- `export.test.ts`: the export names the base in the steps and under the ask; Off says nothing of a base; the base adds exactly one step.
- `prompt.test.ts`: the prompt holds the section, what wins, the guide and the installed list only with a base; only the base's own packages count; "no package installed" when none is; Off and an unknown base give the same prompt as before; each guide is at most 60 lines and covers spacing, radius, type, colour, the six components, hover, focus, disabled, icons and packages.
- `packages.test.ts` (vite): dependencies and devDependencies count, peerDependencies do not; no file, bad JSON and odd fields give none.
- `menu.test.ts` (overlay, fake server): the row's label and four options, Off by default with its note; picking shadcn saves it and changes the note; Off removes the field; a saved base shows after a reload.
- By hand: `vite packages/overlay/dev` on port 5277, headless system Chrome with playwright-core. Settings showed Off, then shadcn/ui + Lucide, Radix Themes + Radix Icons (light, with the focus ring) and Material 3 + Material Symbols (dark). The choice was still there after a reload, and the fake server's prefs held it. The row fits the 340 px menu in both schemes.
- `npm run check`: 56 files, 546 passed, 1 skipped, twice in a row. 12 tests are new.

### Rough edges

- The guides come from what the model knows of each system, not from the systems' sources. Numbers such as Radix's button radius or Material's dark surface containers may be a step off from the current release.
- Icons without the icon package depend on the model's memory of the paths. A wrong path draws a wrong icon. We have not tried a real run with a base yet.
- MUI implements Material 2 by default. With `@mui/material` installed, the guide tells the agent to set Material 3 numbers with `sx` on the elements it changes, so a take can look different from the rest of an MUI app.
- Radix Themes components need `<Theme>` and its CSS. The guide tells the agent to import them only when the app has both; it cannot check that, so it must read the app's entry file.
- The plugin reads `package.json` at the Vite root only. In a monorepo where the app's packages are in a parent `package.json`, they count as not installed.
- The thread does not show which base an ask ran with; only the log and the export do.
- One `npm run check` run failed two e2e files at Chrome launch while I ran other Chrome sessions; the next three runs passed. It looked like machine load, not this change.
