---
id: T-013
title: A menu on the Onsite button holds Changes, Export, Skills, presets, Settings and Hide icon
status: next
owner: overlay agent (after the dock work and the settings backend merge)
adr: 0002
---

## Why

The person, 2026-11-28: "we need a settings menu, skills, settings, hide/show icon, general options, I think generally changes/export is also available from this component." They chose a menu that opens from the Onsite button. For Skills they chose both the project's Claude skills and Onsite's own presets.

## Owns

`packages/overlay/`. It builds on the routes `GET info`, `GET skills`, `GET presets`, `POST preset`, `POST delete-preset`, and `GET`/`POST prefs`, with the fields `hidden`, `model`, `takes`, `skills` and `dock`. The settings backend branch adds them, and the fake server answers them.

## Done when

- [ ] Right-click on the dock, or a "⋯" that shows on hover or focus, opens a small menu. A plain click still opens the chat. It has these items:
  - Changes
  - Export
  - Skills
  - Presets
  - Settings
  - Hide icon
- [ ] **Skills:** the project's and the user's Claude skills, grouped by source, each with its description and an on/off switch, saved in `Prefs.skills`.
- [ ] **Presets:** the built-in and project presets. Choosing one runs it on the current selection, as an ask with its message and count. The person can make, edit and delete project presets.
- [ ] **Settings:**
  - Model: the plugin default, or a choice such as Haiku, Sonnet or Opus.
  - Default takes: 1, 2 or 3.
  - Scheme: Auto, Light or Dark.
  - Dock position.
  - Read-only info: version and source folders.
- [ ] **Hide icon** hides the dock (`Prefs.hidden`). A double tap of ⌥ still opens Onsite, and the panel offers "Show icon" again. The first time, a toast says how to bring it back.
- [ ] Graphite tokens in light and dark, the house motion, keyboard navigation (arrow keys, Escape), and no layout impact.
- [ ] Tests against the fake server, and screenshots of each section in light and dark.

## Notes
