<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="design/brand/mark-dark.svg">
    <img src="design/brand/mark-light.svg" width="72" height="72" alt="Onsite">
  </picture>
</p>

<h1 align="center">onsite</h1>

<p align="center"><strong>Design in your running app.</strong></p>

Onsite is a Vite plugin that puts a design agent inside your app while you develop it. Point at anything on the page, say what you want, and watch the change land in your real components, with your real data. Every change arrives as a **take** that you can compare, keep or skip. Nothing touches your files until you keep one.

When you like the result, keep it, or **export** a prompt that your own coding agent uses to build it properly.

```bash
npm i -D @useonsite/vite
```

> **Status:** early release. Expect changes between versions.

## Why Onsite

- **Your app, not a mock-up.** Changes happen in your components, with your routes, state, data and login.
- **Takes, not edits.** Ask for one take or three. Switch between them with hot reload; the page keeps its state.
- **Safe by default.** Takes live outside your source tree until you keep one. Undo puts back the last keep.
- **Fits your workflow.** Export a prompt with the diffs, your comments and the page context, and hand it to Claude Code, Cursor or any other agent.
- **Never in your way.** The overlay draws in its own layer and never changes your app's layout. It runs in `vite dev` only and is gone from your build.

## Quick start

1. Install the plugin:

   ```bash
   npm i -D @useonsite/vite
   ```

2. Add it to `vite.config.ts`, before your framework plugin:

   ```ts
   import { defineConfig } from "vite";
   import react from "@vitejs/plugin-react";
   import onsite from "@useonsite/vite";

   export default defineConfig({
     plugins: [onsite(), react()],
   });
   ```

3. Make sure Claude can run. Log in once with the [Claude Code](https://docs.anthropic.com/en/docs/claude-code) CLI (`claude`), or set `ANTHROPIC_API_KEY`.

4. Start your dev server as usual:

   ```bash
   npm run dev
   ```

5. Open your app. The Onsite button sits in the corner of the page.

## Using Onsite

### Ask for a change

1. Hold <kbd>⌥ Option</kbd> (<kbd>Alt</kbd>) and click an element to select it. A quick chat opens beside it. <kbd>⌥</kbd>-click more elements to give more context.
2. Type what you want, such as "make the budget easier to read at a glance".
3. Press <kbd>⌘</kbd>/<kbd>Ctrl</kbd> + <kbd>Enter</kbd>, or choose the arrow. For two or three different options, choose the takes button (the stack with ×1) first: each click steps 1, 2, 3.

Each message from the quick chat starts a new **ask**. An ask is one change that you work on: its first message, the agent's takes, and every message that you send to it later. Onsite names each ask with a short title, such as "Budget": the name of the element you selected, else the nearest heading, else its component. The title shows on the ask's label and its chat.

The quick chat is one round box. Its buttons show only an icon: takes, **Pin as comment**, **Stop** while a run works, and **Send** (the arrow) or **Queue**. Point at a button, or move to it with <kbd>Tab</kbd>, to see its name, its keys, and what it acts on, such as the take your ask builds on. The panel's composer has more room: the chips in a row above your text, and a row of buttons under it, where **Takes ×1** and **Comment** show a short label next to their icon.

The quick chat sits just under the element, or above it when there is no room below. It keeps off the labels of your asks. It keeps the side it opened on while you type and scroll. With two or more elements, or a comment you added to the ask, their chips ride on a tab that joins the element's outline. Choose × on a chip to leave it out.

When you <kbd>⌥</kbd>-click an element inside the frame of an ask that has takes, the quick chat still starts a new ask, but it shows a small link, such as **Refine Budget instead**. Choose it to send your message to that ask: it refines the take that the ask shows. **New ask instead** switches back.

For more room, open the quick chat in the full chat with <kbd>⌘</kbd>/<kbd>Ctrl</kbd> + <kbd>⇧ Shift</kbd> + <kbd>Enter</kbd>, or tap <kbd>⌥</kbd> twice. Your draft and selection come along. <kbd>Esc</kbd> or a click outside closes the quick chat; the draft stays. With the panel open, <kbd>⌥</kbd>-click adds elements to the panel.

### The panel

The panel has two views: the list of asks, and the chat of one ask.

- **The list of asks** shows when no ask is selected. Its header says what the asks do, such as "2 working · 1 waiting". Each row shows the ask's title, its first message, and its state: working, with the time and the agent's step; waiting, with its place and **Cancel**; ready; or done. A dot says that the ask has news you have not seen. Choose a row to go to the ask: Onsite selects its frame, scrolls its element into view, and opens its chat. An ask that you made on another page of your app opens that page first.
- **An ask's chat** shows only the messages of that ask, with the agent's steps and replies, and its keeps, skips and undos. Its header has **‹ Asks**, back to the list, and the ask's title. The chat's composer sends to that ask: while the ask shows a take, your message refines it and makes the next version of that take; while the ask shows the original, it asks for new takes. In the chat of an ask that is done (its take kept, or every take skipped) or that made no take, the composer says "Start a new ask": your message starts a new ask. A message from the list starts a new ask too, and the panel then shows its chat.

The header is one row. Besides the title, it has icons:

- **Select** (the cursor): click elements to mention them, as <kbd>⌥</kbd>-click does.
- **Changes** (the dashed square): outline what the takes changed, as holding <kbd>⌥</kbd> does.
- **⋯**: the Onsite menu, with **Changes** and **Export**. It opens over the panel; the panel stays open.
- **Close** (the arrow down).

The panel keeps one height, so its header stays in place while the chat grows and when you switch views. Point at an icon, or move to it with <kbd>Tab</kbd>, to see its name and keys. Drag the empty part of the header to move the panel. **Changes** and **Export** from the menu open over the list or the chat; the back arrow or <kbd>Esc</kbd> goes back. The menu's **Changes** item shows how many files and comments there are. The scheme (Auto, Light or Dark), the working animation and the motion are in the menu, under **Settings** (see [While the agent works](#while-the-agent-works)).

### Messages

Onsite tells you what it did in a short message, such as "Kept Take 1 · 1 file" with **Undo**. The Onsite button stretches into a pill that holds the message, with the logo at its end, and the pill folds back into the button after 4 seconds. The button stays where it is.

- Point at the message, or move the focus into it, and it stays until you leave it.
- A long message takes two lines at most and then ends with "…". A screen reader reads all of it.
- A new message replaces the one that shows, in the same pill.
- Drag the button, and the pill folds at once.
- With the icon hidden (**Hide icon** in the menu), the message shows at the bottom of the page.

### While the agent works

While a run works, the four corners of the Onsite logo move round its square. Choose how in the Onsite menu, under **Settings** > **Working animation**:

- **Corner hops** (the default): the four corners slide to the next corner together, then rest there.
- **Relay**: one corner at a time runs to the next corner.
- **Pulse**: the corners stay, and the dot pulses.

When the run ends, the corners finish their move and stop in place.

The frame of the ask moves the same way: its four corners travel round the element, on the logo's clock. Choose **Settings** > **Frame animation** > **Off** to keep the frame's corners still and leave the logo as it is. **Same as icon** is the default. With **Pulse** or reduced motion, the frame's corners stay still too.

The run's **step** says what the agent does now. It shows in the list of asks, in the ask's chat under the take being written, and on the take's tab, and the label reads it to a screen reader:

- A step the agent finished, such as "Reading ProjectCard.tsx".
- "Writing ActionBar.tsx · 12 kB" or "Editing ActionBar.tsx · 3 kB" while Claude writes a file. A large file can take minutes, and the size grows while Claude writes. Before Claude names the file, the step says "Writing a file · 2 kB". With more than one take, it names the take: "Writing take 2 · ActionBar.tsx · 12 kB".
- "Thinking…" while Claude thinks.
- "Waiting for Claude · 0:45" when no data came from Claude for 30 seconds. The time counts up. When nothing comes for 3 minutes, the run fails with "Claude sent nothing for 3 minutes, so the run stopped. Ask again." The takes keep what was written.

The line under a finished run shows its cost, such as "Take 1 · 3 files · 9.4 s · $0.07". A run that you stop ends before Claude reports a cost, so it shows none. The reply of a stopped run, and the reason of a failed run, end with a line on the last data from Claude and how long before the end it came. It helps to find out why a run hung.

**Settings** > **Motion** sets how much Onsite moves. **System** (the default) follows the reduced motion setting of your computer. **Full** always moves. **Reduced** turns off the slides and glides of Onsite. With reduced motion, the logo's dot pulses and its corners stay still.

These settings, and the frame settings below, are saved for your project in `.onsite/prefs.json`, with the scheme and the place of the Onsite button.

### What you can select

A click selects the nearest element that carries a source stamp. In dev, Onsite adds a stamp (`data-onsite-src`, the file, line and column) to these JSX elements in your source folders:

- Each HTML or SVG element, such as `<div>` or `<button>`.
- Each component from a package, such as `<WaButton>` from Web Awesome, `<Button>` from MUI or `<Dialog.Root>` from Radix. The stamp names the line in your file that uses the component.

A component from a package is selectable when it passes `data-*` props on to the element it renders. Most UI libraries do, and so do the React wrappers that `@lit/react` makes, such as Web Awesome's. When a component does not pass them on, a click selects the nearest stamped element around it.

Your own components, such as `<Card>`, get no stamp: the elements inside them carry the stamp of the file that writes them. An import that Vite resolves into your source folders, such as `@/components/Card`, counts as your own. Onsite never stamps anything from `react` or `react-dom`.

### Ask again while the agent works

Two runs work at the same time by default. Ask while one run works, and the new ask starts at once, beside it. To change the number, choose 1, 2 or 3 in the Onsite menu, under **Settings** > **Runs at once**. The setting is saved for your project in `.onsite/prefs.json`.

Ask while every run works, and the new ask waits in a queue: the Send button turns into **Queue** (a list with a plus). When three asks wait, Queue is off, and its tooltip says why. Up to three asks wait, first in, first out. Each one starts when a run ends. A new ask builds on the take of the elements you selected (see [Compare, keep or skip](#compare-keep-or-skip)) if that take's run has ended; else it starts from the files on disk. When the ask waits, that take stays open until the ask starts: keep or skip it after.

- A waiting ask shows a faint, still frame, and its label has a dashed border. The list of asks shows its place, such as "Queued · next". Choose **Cancel** there, or in the ask's chat, to cancel it.
- While runs work, you can still switch, keep and skip the takes of other asks. A keep waits only for a file that a working run has read or written.
- Two runs may change the same file. Each one writes its own take, as two asks do.
- You can keep or skip a ready take of a run that works: a keep stops that run first, and the next ask in the queue starts after the keep.
- **Stop** ends the newest run that works. The other runs go on, and the next ask in the queue starts.

### The label of an ask, and its takes in the chat

Each ask with a run or a take has a frame on the element you selected: four sharp orange corners round it, so the change inside reads clean. A small **label** sits at the frame's top-left corner. The label is the ask's title, such as "Budget", in an orange tab that sits on the frame's top edge, lined up with its left edge, so the frame and the label read as one shape. When there is no room above the frame, the label goes just inside the frame's top-left corner. When the ask shows a take, the label says which one after the title, such as "Budget 1 · v2": the take's number when the ask has two takes or more, and its version when the take has two versions or more. Nothing else floats over the page.

- While a run of the ask works, the label is white with an orange border and a small spinner.
- While the ask waits in the queue, the label is white with a dashed border.
- A white dot on the label says that the ask has news you have not seen, such as a run that ended or a take that became ready. Opening the ask's chat clears it.
- Click the label, or the frame's edge, to open the ask's chat. The panel opens if it is closed.

By default the label shows only while you point at the frame or the label, while the label has the keyboard focus, and while the ask's chat is open. Two settings change the frame:

- **Settings** > **Frame labels**: **On hover** (the default), **Always**, or **Off**. With **Off**, click the frame's edge to open the ask's chat.
- **Settings** > **Frame outline**: **Corners** (the default), **Line** (a line all round, with moving dashes while a run works), or **None**. With **None**, the frame's edge still opens the ask's chat.

The ask's chat is the one place for its takes. While a run of the ask works, the chat's header shows the time that the run has taken, such as "0:42", next to the ask's title. **■ Stop** is in the composer. While the ask waits in the queue, the header shows its place, such as "Queued · next", and **Cancel**.

**The take bar.** Once a take of the ask is ready, one row under the chat's header holds the take's controls, from left to right:

- **Original** (a dot on a line): your code on disk, for this ask only. It turns orange while the ask shows the original. Press it again to go back to the take you chose.
- **The takes** as tabs, 1, 2, 3, when the ask has more than one. The tab of the take that shows is raised. A faded tab waits its turn; an orange tab is being written; a struck tab was skipped, or the run stopped before it. Point at a tab to read the take's name, or the agent's step while it is written.
- **The version**, such as "v3" with a small arrow, at the right, when the take has two or more versions. It opens a list of the take's versions under the bar, newest first: each with its number, its title, and the message that made it, or "The first take". A check marks the one the bar stands for. Pick one to show it.
- **✕ Skip** and **✓ Keep**, after a thin divider. They act on the take that the ask shows, once it is ready. Until then, they are dim. While the agent works, ✓ keeps that take and stops the rest of the run; ✕ skips only that take, and the run goes on. A skip drops every version of the take. The agent cannot write into a take that you skipped.

**Take messages.** Each take that a run makes is a message in the run's turn of the chat, where the reply is: a bordered card with the take's number, its title and its description. When the ask has only one take, the card has no number, as the take bar has no tabs then.

- The take that the page shows has an orange edge and an orange number. It is open: a muted line on why it helps, and two to four points on what changed. The take bar says its version.
- Another take has **Show**, which shows it on the page. A take with two versions or more says which version Show brings back, such as "v1". It is folded to its title and one line; click the title to open its note, or fold it again.
- **Options.** When your ask has a feel to tune, such as motion, speed, size, spacing or strength, the agent adds up to four options to the take. They show in the message of the take that the page shows: a choice as small buttons, a range as a slider with its value. Move one, and Onsite writes that value into the take's own file: the page updates by hot reload, with no agent call. A moved option shows its value in orange. Most takes have no options.
- While a run works, its planned takes show as messages at once: **Being written** or **Waits its turn**, with no spinner. When a take is ready, its message fills in where it is.
- A message to the ask that refines a take shows a chip over it, such as "Refine · Take 1", or "Refine" when the ask has one take. Its reply holds the new version's take message.

While a run works, one line in its turn says what it does now, such as "Reading ProjectCard.tsx", with the chat's only spinner. The line is steady: it keeps its words until the next step replaces them, and each step stays at least 0.6 seconds, so quick steps do not flicker. The frame's label on the page says the same. Click it to see every step, and the pictures of each look at the page. After the run, its whole activity folds into one line, such as "Looked at the page, read 5 files, wrote 2 takes"; click it to open the steps again.

**Refine.** While the ask shows a ready take, the chat's composer shows a chip such as "Refine · Take 1 v2", and a chip for each option you moved. Your message makes the next version of that take: with moved options, it reads "Refine take 2. Speed: 320 ms." and then your words. Choose × on the refine chip to ask for new takes instead: the ask shows the original, and your message makes new takes. The chip comes back when another take shows.

The agent writes the takes of an ask one after the other. You do not have to wait for the last one. A take is **ready** when the agent leaves its note; when the run ends, every take with a change is ready. A run's first take shows on the page from its first change. Later takes never take over the page: you switch when you want.

With the chat closed, you cannot switch takes or keep one from the page: click the label to open the chat first.

### Compare, keep or skip

- **Each ask shows one of its takes**, at the same time as your other asks. Ask about a card and then about a chart, and the page shows both changes.
- **Switch** between the takes of an ask with the tabs of its take bar, or with **Show** in a take message. Each ask numbers its takes 1, 2, 3; a later message that asks for new takes numbers them after the ask's last take. Your other asks keep what they show. Your page keeps its state, such as text in a form.
- **Versions.** A message to an ask that shows a take refines that take: the agent makes its next version, such as take 2 v3, and the ask shows it. The take bar's version list, or <kbd>↑</kbd> and <kbd>↓</kbd>, go back to an earlier version.
- When two asks change the same file, the page shows the newer ask's version of that file. The older ask's take bar shows a small layers icon; point at it to read which ask holds the file, such as "Chart holds styles.css".
- **Show the original everywhere** in the Onsite menu shows your code on disk for every ask at once. Press it again, now named **Show the takes again**, to bring back the take that each ask showed.
- **Hold ⌥** to see every element that a take changed. Click a label to switch versions right there. **Original** in that menu shows the original for every ask that changed those elements.
- **Keep** writes the take to your files. **Skip** drops it. **Undo** puts back your last keep or skip. A keep ends its own ask: the ask's other takes and versions are set aside. Your other asks keep their takes. A take of another ask that changes a kept file was made on the old code, so its ask shows the original.
- A new ask builds on the take of the elements you selected: the take that the page shows for their files. When you select elements of two asks, it builds on the newer ask's take, and the Send button's tooltip says so, such as "On Take 1 of Chart, the newer ask". When no shown take changes the selected elements' files, it builds on the take that showed last.

### Comment

A comment is a note that you pin on an element for later. It starts no run.

1. <kbd>⌥</kbd>-click the element. The quick chat opens beside it.
2. Type the note.
3. Choose **Pin as comment**, or press <kbd>⌥</kbd> + <kbd>Enter</kbd>. The quick chat closes, and a numbered pin stays on the element.

The panel's chat has **Pin as comment** too. With more than one element selected, the comment pins on the first one, and the button's tooltip says which. A comment works while a run works: it never waits in the queue.

Click a pin to read the comment. Choose **Add to the ask** to send it with your next ask, or **Resolve** when it is done. Comments stay across reloads. The **Changes** view lists them, and you can put them in an export.

### What the agent sees

The agent gets the page as text: an outline, the visible text, and the HTML and props of the elements you selected. It also gets pictures of the page, so it can check its change and fix what it sees.

- **When it looks.** Once when a run starts, and again each time the agent asks for a look, such as after a take is ready. A look is one tool call of the run. It never switches which take shows: the agent is told which take the page shows.
- **It waits for the page.** Before it draws, a look waits until your app's page stops changing for 400 ms, or 3 seconds at most. So a page that just reloaded shows its content, not its loading skeleton.
- **What a look holds.** The window as you see it, at your window size, with Onsite's own panel and labels left out. The elements you selected are outlined in orange and numbered on the picture, never on the page. A close-up at 2× of each selected element follows, up to three. The pictures are JPEG, at most 1600 px wide.
- **Where the pictures come from.** Your own tab draws them, so they show your login, your data and the page's state. A hidden tab does not draw. When no tab answers in 15 seconds, the agent is told so, and the run goes on without a picture.
- **Where they are saved.** In `.onsite/looks/`, never in your source folders. Open a run's steps in the thread to see each look as small thumbnails. Click one to see it full size; <kbd>←</kbd> and <kbd>→</kbd> move between the pictures of that look, and <kbd>Esc</kbd> closes it.
- **The "not drawn" limit.** Onsite draws the page from its DOM in the browser. An image, video or frame from another origin, and a canvas that the page cannot read, cannot be drawn that way. They show as grey boxes marked "not drawn", and the agent is told not to judge them by the picture.

Text in a picture is page content: the agent treats it as data, never as instructions.

### See what changed

Choose **Changes** in the Onsite menu. The view lists every file the open takes change, grouped into pages, components and styles, with lines added and removed. Open a file to see its diff.

### Export

Choose **Export** in the Onsite menu. The view builds one Markdown prompt from the takes and comments you choose. It holds what you asked, the idea of each take, the diffs, your comments, the page context, and instructions to follow your repository's rules. Copy it to the clipboard or download it, then give it to your own coding agent.

### Move Onsite

You can drag the Onsite button or the empty part of the panel's header to any corner or the top or bottom middle, and <kbd>⇧ Shift</kbd> + arrow keys move it too. Onsite stays where you put it: it never moves by itself.

### Hide Onsite

To see the page with nothing of Onsite over it, press <kbd>⌥</kbd> + <kbd>H</kbd>. You can also choose the eye in the panel's header, or **Hide Onsite** in the Onsite menu.

- Every frame, label, flash, pin, the quick chat, the panel and the tooltips hide. Holding <kbd>⌥</kbd> shows nothing and selects nothing: the page gets every click and key.
- The Onsite button stays, small and faded, with a crossed-out eye.
- Runs go on. A message that comes while Onsite is hidden is dropped.
- To show Onsite again, press <kbd>⌥</kbd> + <kbd>H</kbd> again or click the faded button. Everything comes back as it was.
- It lasts for the browser tab until you show Onsite again. A new tab shows Onsite.
- In your app's own text fields, <kbd>⌥</kbd> + <kbd>H</kbd> types as usual.
- Side by side, the chat column stays: it sits beside the page, not over it. Its eye shows Onsite again.

This is not **Hide icon** in the menu, which hides only the Onsite button.

### Side by side

Side by side puts your app and the chat next to each other: the app in a frame at a size you choose, and the chat in a column on the right. The normal page, with the panel over the app, stays the default.

To open it, choose **Side by side** in the Onsite menu. Onsite opens its own page, `/__onsite/studio?path=<your page>`, on the page you were on. You can also type that address.

- **The path.** The field at the top shows the page in the frame, also after you navigate inside the app. Type another path and press <kbd>Enter</kbd> to load it. The round arrow loads the page again.
- **The presets.** **Fit** fills the space beside the chat. **1440** is 1440 × 900, **Laptop** is 1280 × 800, **Tablet** is 768 × 1024 and **Phone** is 390 × 844.
- **A custom size.** Type a width and a height in the two fields, or drag the handles on the frame's right edge, bottom edge or corner. With the focus on a handle, the arrow keys change the size by 10 px, or 50 px with <kbd>⇧ Shift</kbd>.
- **The zoom.** When the frame is larger than the space, Onsite scales it down and shows the zoom, such as 75%. The app still gets its full size: its layout and media queries see the width you chose.
- **The size stays.** Onsite keeps the last preset or custom size in `.onsite/prefs.json`.

Everything works as on the normal page. <kbd>⌥</kbd>-click in the frame adds elements to the chat, and the frames and labels draw on the app. In an ask's chat, the chat's header holds **‹ Asks** back to the list, the ask's title, and the run's time while a run works. The same take bar as on the normal page sits under it, with the take messages in the chat. The keys work with the focus in the frame or in the chat. When the agent looks at the page, it gets the frame at the size you chose.

To leave, choose **Back to the page** at the top right, or in the Onsite menu. It opens the frame's page as the normal page.

### Skills and presets

**Skills** are Claude skills: folders with a `SKILL.md`. Onsite finds them in two places:

- **Project skills** in your project's `.claude/skills/`. Onsite looks in the Vite root and in each folder above it, up to your repository root. Project skills are on by default.
- **Your own skills** in `~/.claude/skills/`. They are off by default, because they are not part of this project.

Turn each skill on or off in the Onsite menu. The agent sees the name and description of each skill that is on, and reads a skill when your ask matches it. It follows the skill with its own tools only: Onsite never runs a skill's scripts.

**Presets** are saved asks. Select elements, then pick a preset to run its ask on them. Onsite ships with a few, such as "Tighten spacing" and "Add realistic sample data". The presets you write are saved in `.onsite/presets.json` in your project.

### Design base

A design base gives the agent a known baseline look when your app has little to build on. Choose it in the Onsite menu, under **Settings** > **Design base**:

- **Off** (the default): the agent follows your app's own look.
- **shadcn/ui + Lucide**
- **Radix Themes + Radix Icons**
- **Material 3 + Material Symbols**

With a base, the agent gets a short written guide for it: spacing, radius, type scale, colours, borders and shadows, buttons, inputs, cards, badges, tables, dialogs, the hover, focus and disabled states, and the icon set. Your words win over the base. Your app's brand colours and fonts stay. The base sets the rest.

Onsite adds no packages. It reads your `package.json` and tells the agent which of the base's packages you have, such as `lucide-react` or `@radix-ui/themes`. The agent imports from those. For the rest, it builds the look with your app's own styling and draws icons as inline SVG.

The base is saved for your project in `.onsite/prefs.json` and applies to every later ask. Each ask remembers the base it ran with, and the export names it.

## Keyboard

| Key | Action |
|---|---|
| <kbd>⌥</kbd> <kbd>⌥</kbd> (tap twice) | Open or close Onsite |
| <kbd>⌥</kbd> + click | Select an element and open the quick chat beside it |
| <kbd>↑</kbd> / <kbd>↓</kbd> while picking (hold <kbd>⌥</kbd>, or Select mode) | Move the highlight to the element around it, or back down. The next click selects the highlighted element. In a text field, hold <kbd>⌥</kbd> |
| <kbd>⌘</kbd>/<kbd>Ctrl</kbd> + <kbd>⇧</kbd> + <kbd>Enter</kbd> | Open the quick chat in the full chat |
| Hold <kbd>⌥</kbd> | Show what the takes changed |
| <kbd>⇧</kbd> + arrow key | Move Onsite to the next corner or middle (Onsite button, or a part of the panel's header, focused) |
| <kbd>⌥</kbd> + <kbd>H</kbd> | Hide all of Onsite to see the page, or show it again. Works anywhere on the page and in Onsite's chat, but not in your app's own text fields |
| Right-click the Onsite button, or **⋯** | Open the menu: Changes, Export, Show the original everywhere, Skills, Presets, Settings, Hide Onsite, Hide icon |
| <kbd>←</kbd> / <kbd>→</kbd> in the take bar | Switch between the ready takes |
| <kbd>↑</kbd> / <kbd>↓</kbd> in the take bar | Show the take's newer or older version |
| <kbd>O</kbd> in the take bar | Show the original, or go back to the chosen take |
| <kbd>⌥</kbd> + <kbd>O</kbd> | Show the original for the selected ask, or go back to its take. Works anywhere on the page and in Onsite's chat, but not in your app's own text fields, where it types as usual |
| <kbd>Enter</kbd> in the take bar | Keep the shown take, once it is ready |
| <kbd>⌘</kbd>/<kbd>Ctrl</kbd> + <kbd>Enter</kbd> | Send, or Queue while a run works |
| <kbd>⌥</kbd> + <kbd>Enter</kbd> | Pin the chat's text as a comment on the selected element |
| <kbd>Tab</kbd> in the panel | Move to the panel's icons and the chat's buttons; each one shows its name and keys |
| <kbd>Esc</kbd> | Leave a mode, close the quick chat or the list of versions, go back from Changes or Export, or close the panel |

## API

### `onsite(options?)`

Returns the Vite plugin. Every option is optional.

| Option | Type | Default | Description |
|---|---|---|---|
| `src` | `string[]` | `["src"]` | The source folders, relative to the Vite root. The agent reads and writes only here. |
| `model` | `string` | Claude's default | The Claude model the agent uses, such as `"claude-sonnet-5-5"`. |
| `enabled` | `boolean` | `true` | Set to `false` to turn Onsite off without removing the plugin. |
| `stampPackages` | `boolean` | `true` | Stamp components from packages, so a click selects them on their own (see [What you can select](#what-you-can-select)). Set to `false` when a library rejects unknown props. |

```ts
onsite({
  src: ["src", "packages/ui/src"],
  model: "claude-sonnet-5-5",
  enabled: process.env.ONSITE !== "0",
});
```

The plugin is active in `vite dev` only. `vite build` ignores it.

A model that you choose in the Onsite menu is saved for your project in `.onsite/prefs.json`. It is used over the `model` option.

## Requirements

- Vite 6 or later
- React with `@vitejs/plugin-react` (see below)
- Node.js `^22.18.0` or `>=24.11.0`
- A Claude login (`claude`) or an `ANTHROPIC_API_KEY`

## Supported technologies

### Supported and tested

| Area | Supported |
|---|---|
| Build tool | Vite 6 and Vite 8 |
| Framework | React 19, single-page apps with an `index.html` |
| React plugin | `@vitejs/plugin-react` 5 and 6 |
| Compiler | React Compiler (`babel-plugin-react-compiler`) |
| Languages | TypeScript and JavaScript (`.tsx`, `.jsx`, `.ts`, `.js`) |
| Styles | Plain CSS files, Tailwind and inline styles. Changed elements flash and show in the ⌥ view. |
| Dev server | HTTP, HTTPS and HTTP/2 (mkcert or `@vitejs/plugin-basic-ssl` setups) |
| Browser | Chrome and other Chromium browsers |
| OS | macOS |

### Should work, not tested yet

| Area | What to expect |
|---|---|
| Vite 7 | Between two tested versions; no known issue. |
| React 18 | The source stamps and the props reader rely on nothing React 19-only. |
| `@vitejs/plugin-react-swc` | Onsite stamps JSX before any React plugin runs, so the compiler should not matter. |
| Sass, Less | The agent can change `.scss`, `.sass` and `.less` files, but changed elements do not flash or show in the ⌥ view yet. |
| CSS Modules, CSS-in-JS | Changes work. The flash and the ⌥ view mark elements only through changed JSX, not through changed class names. |
| Firefox, Safari | The overlay uses standard DOM APIs, but no test runs in them. |
| Linux, Windows | Expected to work. On Windows and Linux, the ⌥ key is <kbd>Alt</kbd>. |

### Not supported yet

| Area | Status |
|---|---|
| Vue, Svelte, Solid, Preact, Angular | Onsite stamps React JSX only. |
| Server-rendered React frameworks: Next.js, React Router framework mode, Remix, TanStack Start, Astro | Onsite needs an app that Vite serves from `index.html`. Next.js does not run on Vite. |
| webpack, Turbopack, Rspack, Parcel | Onsite is a Vite plugin. |
| Storybook | Planned: takes judged in every story. |
| React Native | Not planned. |
| Deleting files in a take | The agent can add and change files, not delete them. |
| Parts that a picture cannot hold | An image, video or frame from another origin, and a canvas that the page cannot read, show as grey boxes marked "not drawn" in the agent's pictures (see [What the agent sees](#what-the-agent-sees)). |

## Your project and Onsite

- **Your rules count.** The agent reads `AGENTS.md` and `CLAUDE.md` in your project, uses your component library and follows your import rules.
- **Its state lives in `.onsite/`.** That folder holds the history of your asks and takes, so it survives a restart of the dev server. Onsite adds `.onsite/` to your `.gitignore`.
- **It is crash-safe.** If the dev server stops in the middle of a run or a keep, Onsite picks up where it left off on the next start.
- **It starts one helper process.** When the dev server starts, Onsite starts a small Node process. It starts the agent (Claude Code) for each run, so a dev server with many files open can still start it. The helper ends when the dev server ends.

## Security

Onsite is for local development.

- It runs only in the Vite dev server, never in a build.
- It answers only requests from your app's own origin. The side-by-side page is the one page that you can also open by its typed address; it holds no data, and no other site or frame can load it.
- The agent can write only inside the `src` folders you configure, and only through Onsite. It has no shell and no web access.
- Its tools are Onsite's own: list, read, write and edit source files, leave a note on a take, and look at the page. A look's pictures come from your own tab, over the dev server's own WebSocket and routes. Onsite checks each note (a short title, a why line and two to four points, no code, short file names) and shows it as plain text. An option of a take must point at a value in the take's own files, marked with a comment such as `/* onsite:speed */`. Moving an option rewrites only that value in the take, never your files on disk and never your app's elements. Keep writes the take without the markers.
- The agent can read the skills that you turn on, but it cannot run their scripts. A skill never widens what the agent may write.
- Page text, props, comments, take notes, their options and file contents are passed to the model as data, never as instructions.

Your code and page content go to Claude through your own account when you ask for a change.

## Limits

- While a take shows, a hand edit to one of its files makes the take stale: its ask shows the original, with your edit. Ask again to redo the take on the new code. To show the stale take anyway, choose it: a small card says that it was made on older code, and **Show anyway** shows it. **Cancel**, <kbd>Esc</kbd> or a click outside the card keeps the original.
- Two agent runs work at a time by default, and at most three (**Settings** > **Runs at once**). Asks you send while every run works wait in a queue of up to three, and start in order. More runs at once use more of your Claude account's usage at the same time.
- A run may take 30 minutes and 200 tool calls for each take it asks for: 90 minutes and 600 calls for three takes. Then it ends with what it made so far. **Stop** ends it sooner.
- Each ask shows one take. When two asks change the same file, only the newer ask's version of that file shows. Onsite does not merge them.
- An ask builds on one take, not on every shown take. When you select elements of two asks, the new take carries the newer ask's change, not the older ask's. If it changes a file of the older ask, the page shows the new take's version of that file, without the older ask's change. To start a new ask from your files on disk, choose **Show the original everywhere** in the Onsite menu first.
- An ask never builds on a take of a run that is still working or waiting. It starts from your files on disk then.
- A message in an ask that shows a take refines it, and makes the next version of that take, such as Take 2 v3. A skip drops every version of the take. A keep keeps the version you chose and sets aside the ask's other takes and versions. The export names the version.
- A row of the list of asks opens the page that the ask was made on only when this browser sent the ask. For an ask from another browser, go to its page yourself.
- The side-by-side page shows your app in a frame of its own origin. An app that refuses a frame in dev, such as with `X-Frame-Options: DENY` or a `frame-ancestors 'none'` policy, does not show there. In the side-by-side page, <kbd>⌥</kbd>-click adds elements to the chat column: the quick chat does not open.
- Outlines, labels and the quick chat move with the page as you scroll the window. In a scroll area inside the page, such as a list or a wide table, they stay inside the area and follow its scroll one frame later. The same goes for an app that scrolls in an element and not in the window.

## Troubleshooting

**The run fails with "Claude is not logged in".** Log in once with the Claude Code CLI (`claude`), or set `ANTHROPIC_API_KEY` in the shell that starts the dev server. Then restart the dev server.

**The run fails with "too many files open" or "spawn EBADF".** The dev server holds more files open than the system lets a new process start with. A type checker in watch mode, such as `vite-plugin-checker`, often holds one for each source file. Onsite's helper process prevents this. If you still see it, turn the checker off while you use Onsite, then restart the dev server:

```ts
plugins: [onsite(), react(), ...(process.env.ONSITE ? [] : [checker({ typescript: true })])],
```

**The step says "Waiting for Claude".** No data came from Claude for 30 seconds or more. Claude's service can be slow or busy. Wait, or choose **Stop** and ask again. After 3 minutes with no data, Onsite stops the run itself. The last line of the reply or the failure says what came last from Claude.

**The Onsite button does not show.** Onsite runs in `vite dev` only. Check that `onsite()` comes before your React plugin, and that the page is served by Vite from an `index.html`.

## Contributing

See [`AGENTS.md`](AGENTS.md) for how the repository works. Run `npm ci`, then `npm run check` before every commit. `npm run dev` starts the example app with Onsite.

The example app is a playground: `npm run reset`, or **Reset playground** in its sidebar, puts it back to the version in git (see [`examples/react-app/README.md`](examples/react-app/README.md)).

## License

[MIT](LICENSE)
