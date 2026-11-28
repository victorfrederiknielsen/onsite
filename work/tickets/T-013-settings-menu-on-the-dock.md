---
id: T-013
title: A menu on the Onsite button holds Changes, Export, Skills, presets, Settings and Hide icon
status: done
owner: overlay agent (after the dock work and the settings backend merge)
adr: 0002
---

## Why

The person, 2026-11-28: "we need a settings menu, skills, settings, hide/show icon, general options, I think generally changes/export is also available from this component." They chose a menu that opens from the Onsite button. For Skills they chose both the project's Claude skills and Onsite's own presets.

## Owns

`packages/overlay/`. It builds on the routes `GET info`, `GET skills`, `GET presets`, `POST preset`, `POST delete-preset`, and `GET`/`POST prefs`, with the fields `hidden`, `model`, `takes`, `skills` and `dock`. The settings backend branch adds them, and the fake server answers them.

## Done when

- [x] Right-click on the dock, or a "⋯" that shows on hover or focus, opens a small menu. A plain click still opens the chat. It has these items:
  - Changes
  - Export
  - Skills
  - Presets
  - Settings
  - Hide icon
- [x] **Skills:** the project's and the user's Claude skills, grouped by source, each with its description and an on/off switch, saved in `Prefs.skills`.
- [x] **Presets:** the built-in and project presets. Choosing one runs it on the current selection, as an ask with its message and count. The person can make, edit and delete project presets.
- [x] **Settings:**
  - Model: the plugin default, or a choice such as Haiku, Sonnet or Opus.
  - Default takes: 1, 2 or 3.
  - Scheme: Auto, Light or Dark.
  - Dock position.
  - Read-only info: version and source folders.
- [x] **Hide icon** hides the dock (`Prefs.hidden`). A double tap of ⌥ still opens Onsite, and the panel offers "Show icon" again. The first time, a toast says how to bring it back.
- [x] Graphite tokens in light and dark, the house motion, keyboard navigation (arrow keys, Escape), and no layout impact.
- [x] Tests against the fake server, and screenshots of each section in light and dark.

## Notes

### What changed

- `packages/overlay/src/menu.ts` (new): `SettingsMenu`, a card beside the dock with a root list.
  - Changes and Export open the panel on that tab.
  - Skills, Presets and Settings open as sections inside the card, with a Back button.
  - The card keeps its element across the overlay's renders. It draws again only when its own state or data change, so focus, scroll and typed text survive the server's state events.
  - It loads `GET info`, `GET skills` and `GET presets` each time it opens. A part that fails says so in its section.
- **Ways to open the menu:**
  - a right-click on the dock (or the context-menu key);
  - the "⋯" button on the dock's top-left corner, which shows on hover or focus and stays for 400 ms so the pointer can reach it;
  - a "⋯" in the panel's header, so the menu stays reachable while the icon is hidden.
- **Skills:** "This project" and "Your own" groups. Each skill has a `role="switch"` that saves `{ skills: { id: on } }` at once, and turns back with a toast when the save fails.
- **Presets:** "Onsite" (built-in, read-only) and "This project".
  - A preset runs through the new `Overlay.ask()`: its message, its count or `Prefs.takes`, and the current selection. The composer's `send()` uses the same path now.
  - New preset and Edit share one form: name, ask, and takes (Default, 1, 2 or 3).
  - Delete asks once more ("Delete?"). The question lapses after 4 s.
- **Settings:**
  - Model is a native `<select>`: "Plugin default · <plugin model>" and the three models; "Plugin default" sends `model: null`. The line under it shows `info.model`.
  - Default takes saves `Prefs.takes` and sets the composer's count.
  - Scheme, and Dock position as a 2 × 3 grid that snaps the dock as a drag does.
  - Version and source folders, read-only.
- **Hide icon** saves `hidden: true`. The dock and its "⋯" go, and the tooltip never shows.
  - The first hide in this browser shows a toast with the double tap of ⌥ (`localStorage` key `onsite:hid-once`).
  - The panel shows a bar, "The icon is hidden. Double-tap ⌥ opens Onsite.", with Show icon. The menu offers Show icon in place of Hide icon.
- `Overlay.savePrefs()` sends a part of the prefs and reads `hidden`, `model` and `takes` back. At start, `GET prefs` sets them, and the composer starts at `Prefs.takes`.
- The dock's tooltip has a new row: "Menu · right-click or ⋯".
- **Keys:**
  - Up and Down move between the controls, and Home and End jump to the ends.
  - Right opens a section; Left goes back.
  - Escape steps back once at a time: from the preset form, then the section, then the menu, and the focus returns to the dock.
  - A press outside the menu closes it.

### Decisions

- **The menu takes the panel's place.** Opening it closes the panel, and Changes, Export or a preset open the panel again. Two cards on the same anchor would cover each other.
- **The sections drill in, not out to the side.** One card, one focus path, and it works on every anchor and at narrow widths.
- **A click on the dock while the menu is open only closes the menu.** It does not also open the chat.
- **The model choice is a native `<select>`.** It is compact and accessible, and it shows a model that the prefs hold but the list does not offer.
- **A preset run keeps the person's draft in the composer.** It uses the selection, as the ask would, and clears it.

### Tests

- `packages/overlay/dev/menu.test.ts` (new, happy-dom, fake server):
  - right-click, ⋯ and the plain click;
  - Changes and Export, and the panel's ⋯;
  - arrows, Right, Escape, Home and End;
  - a press outside;
  - skills by source, with their switches saved;
  - a preset run with its message, count and selection, and a built-in preset with the default takes;
  - make, edit (with the count kept across a draw) and a two-step delete;
  - a refused save as a toast;
  - model, takes, scheme, dock, version and folders;
  - the composer's default from the prefs;
  - hide, the double tap of ⌥, the hidden bar and Show icon;
  - the hint once.
- `packages/overlay/dev/overlay.test.ts`: the tooltip's rows now include Menu.
- Screenshots in `/private/tmp/onsite-frame-shots/`:
  - `menu-{light,dark}-*.png` against the fake server: hover, root, skills, presets, the preset form, settings, hidden, and the hidden panel;
  - `app-menu-*.png` on the example app with the real server.

### Rough edges

- On the example app, the real server lists every skill in the developer's own `~/.claude/skills`. A long list scrolls inside the section, with no search.
- A preset with no selection runs on the whole page. The section says so, but it does not stop the run.
- The menu opens only from the dock or the panel; it has no key of its own.
- The menu does not follow the dock's glide during a snap. It jumps to the new place.
