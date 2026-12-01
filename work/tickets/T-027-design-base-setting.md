---
id: T-027
title: A design base in Settings gives the agent a baseline look, such as shadcn/ui with Lucide icons
status: doing
owner: agent
adr: 0010
---

## Why

The person, 2026-12-01: "This app works really well when there's a decent baseline, but when the starting point isn't that great the results are also not perfect. Maybe we add an option to use a base such as Shadcn/lucide etc etc. For now it's an option in the settings, by default it's off."

Today the agent follows what the app already does. In a plain app, such as flagd-ui with inline styles in one file, a take has little to build on. A known design base gives the agent a consistent baseline: spacing, radius, type scale, component anatomy, states, focus rings and icons.

## Owns

`packages/core` (contracts.ts `Prefs` and `AgentAsk` through the lead, the prefs and the export), `packages/agent` (the prompt and the base guides), `packages/vite` (reading the app's package.json), `packages/overlay` (menu.ts Settings), `docs/adr/0010-*`, `README.md`.

## Done when

- [ ] Settings has a row "Design base" with a select: **Off** (the default), **shadcn/ui + Lucide**, **Radix Themes + Radix Icons**, **Material 3 + Material Symbols**. A short note under it says what it does. The choice is saved in the prefs, as the model and the default takes are, so it lasts across reloads and applies to every later ask.
- [ ] With a base chosen, the agent's system prompt carries a short guide for that base, in plain language: spacing scale, radius, type scale, colour use, borders and shadows, component anatomy (buttons, inputs, cards, badges, tables, dialogs), hover, focus and disabled states, and the icon set. Each guide stays under about 60 lines. The guides live in one file in `packages/agent`.
- [ ] The guide says what wins:
  - The person's words win over the base.
  - The app's brand colours and fonts stay when the app has them.
  - The base sets the rest.
- [ ] The agent never adds a dependency, so the plugin reads the app's `package.json` (dependencies and devDependencies) and tells the agent which of the base's packages are installed:
  - **Installed** (such as `lucide-react`, `tailwindcss`, `@radix-ui/themes`, `@mui/material`): the agent may import from them.
  - **Not installed:** the agent reproduces the look with the app's own styling, such as CSS, inline styles or CSS modules, and writes icons as inline SVG with the icon set's own paths.
- [ ] Each ask records the base it ran with in the log. The export names the base, so the person's coding agent can follow it.
- [ ] Off means no change: the prompt, the ask and the export are as today.
- [ ] Write ADR 0010 for the decision. Cover the options weighed: a prompt guide versus shipping component files, and a base per project versus per ask.
- [ ] README: the Settings row and what a base does.
- [ ] Tests in `npm run check`, offline.

## Notes

### What changed

### Tests

### Rough edges
