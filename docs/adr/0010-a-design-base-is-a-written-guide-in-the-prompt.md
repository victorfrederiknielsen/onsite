# 0010. A design base is a written guide in the prompt, one per project

- **Status:** Accepted
- **Date:** 2026-12-01
- **Deciders:** the person ("Maybe we add an option to use a base such as Shadcn/lucide etc etc. For now it's an option in the settings, by default it's off."), and the lead, who fixed the bases and the rules below

## Context

The agent follows what the app already does. In a plain app, such as one file with inline styles, a take has little to build on, and the results are weaker. A known design system gives the agent a baseline: spacing, radius, type scale, component anatomy, states, focus rings and icons.

We weighed two ways to give the agent a base:

- **A written guide in the prompt.** A short text per base with real numbers. Onsite ships no code. The agent builds the look with what the app has.
- **Component files that Onsite ships.** Such as a copy of shadcn/ui's button and card. The agent gets real code, but Onsite must keep that code current, pick a styling approach for each app, and write files the person did not ask for. The files also need packages, such as Tailwind or Radix, that the app may not have.

We weighed two scopes:

- **One base per project**, in the prefs, as the model and the default takes are.
- **A base per ask**, in the composer. More control, but one more choice on every ask, and takes of one page could mix bases.

## Decision

- A design base is a written guide in the system prompt, under about 60 lines. The guides live in `packages/agent/src/bases.ts`. Onsite ships no component files.
- The bases are Off (the default), shadcn/ui + Lucide, Radix Themes + Radix Icons, and Material 3 + Material Symbols.
- The base is one setting per project: `Prefs.designBase`, set in Settings.
- What wins: the person's words win over the base. The app's brand colours and fonts stay when the app has them. The base sets the rest.
- The agent never adds a dependency. On each run, the plugin reads the app's `package.json` at the Vite root (dependencies and devDependencies) and passes which of the base's packages are installed. The agent may import from those. For the rest, it reproduces the look with the app's own styling, and writes icons as inline SVG with the icon set's own paths.
- Each ask logs the base it ran with (`asked.designBase`). A queued ask runs with the base it was sent with. The export names the base.
- Off changes nothing: the prompt, the ask, the log and the export are as before.

## Consequences

- No code to keep current, and no files that the person did not ask for. A guide is cheap to change.
- The look depends on the model's reading of the guide, and on its memory of icon paths. Takes may differ in small ways from the real system.
- A base adds about 5 to 6 KB to the system prompt: the guide, and the section that says what wins and which packages the app has.
- A base per ask is still possible later: the log already records the base of each ask.
- A new base needs a guide, a package list, a name in `DESIGN_BASE_NAMES` in contracts.ts, and nothing else.
