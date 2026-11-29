// The overlay's views, drawn from its state with plain DOM: the dock, and
// the panel with its header, the Thread, Changes and Export views, the take
// bar and the composer. Layout and copy follow the design canvas
// ("Prototype"). Text from the server goes in as text, never as HTML.

import type { ChangedFile, Entry } from "@onsite/core";
import { MAX_QUEUE, MAX_TAKES } from "@onsite/core";
import { baseWords } from "./base.ts";
import { altKey, h, isMac, svg } from "./dom.ts";
import { type FrameActions, renderTakeSwitch, showingOf } from "./frames.ts";
import { ICONS, mark } from "./icons.ts";
import type { Overlay } from "./overlay.ts";
import { renderReply } from "./text.ts";
import {
  baseName,
  changeLine,
  dirName,
  doneMeta,
  KIND_TITLE,
  plural,
  queuedTag,
  stampChip,
  stampWhere,
  stepText,
  stoppedMeta,
  takeName,
  takeRef,
} from "./words.ts";

// ─── Dock ──────────────────────────────────────────────────────────────

/**
 * The dock: only the logo mark in a round button, a pulse while a run
 * works, and a count of waiting takes. It opens and closes the panel, and
 * the person can drag it to another anchor. Its tooltip (renderTip) has no
 * native title, so the browser does not show a second one. A right-click
 * on it opens the menu (menu.ts), and so does the small "⋯" button that
 * shows beside it on hover or focus.
 */
export function renderDock(o: Overlay): HTMLElement[] {
  const running = Boolean(o.thread.running);
  const waiting = o.openTakes().length;
  const queued = o.thread.queue?.length ?? 0;
  const state = running
    ? ` · working${queued ? `, ${queued} waiting` : ""}`
    : waiting
      ? ` · ${plural(waiting, "take")} to keep or skip`
      : "";
  const label = o.open ? "Close Onsite · drag to move" : `Open Onsite${state} · drag to move`;
  const dock = h(
    "button",
    {
      class: "dock",
      type: "button",
      "aria-label": label,
      "aria-expanded": String(o.open),
      "aria-describedby": o.open ? null : TIP_ID,
      "data-dock": "",
      on: {
        click: () => o.dockClick(),
        contextmenu: (e) => {
          e.preventDefault();
          o.menu.show();
        },
        pointerdown: (e) => o.dragStart(e as PointerEvent, "dock"),
        pointerenter: (e) => o.tipSoon(e as PointerEvent),
        pointerleave: () => o.setTip(false),
        focus: () => o.tipFocus(),
        blur: () => o.setTip(false),
      },
    },
    svg(mark(26, 2.8, running)),
    // While a run works, the badge counts the runs that work and wait; after it, the takes to keep or skip.
    running && queued
      ? h("span", { class: "badge", "aria-hidden": "true", title: `1 working, ${queued} waiting` }, String(queued + 1))
      : !running && waiting
        ? h("span", { class: "badge", "aria-hidden": "true" }, String(waiting))
        : null,
  );
  return [dock, renderMenuButton(o, "dockmore")];
}

/** The "⋯" button that opens the menu: beside the dock, or in the panel's header. */
function renderMenuButton(o: Overlay, cls: "dockmore" | "btn ghost icon"): HTMLElement {
  return h(
    "button",
    {
      class: cls,
      type: "button",
      "aria-label": "Onsite menu: changes, export, skills, presets, settings",
      title: cls === "dockmore" ? null : "Menu",
      "aria-haspopup": "menu",
      "aria-expanded": String(o.menu.open),
      "data-menu-button": "",
      ...(cls === "dockmore" ? { "data-dockmore": "" } : {}),
      on: {
        click: (e) => {
          e.stopPropagation();
          o.menu.toggle();
        },
      },
    },
    svg(ICONS.dots),
  );
}

/** The id of the dock's tooltip, for aria-describedby. */
export const TIP_ID = "os-tip";

/**
 * The dock's tooltip: the mark and the wordmark, then one row per
 * shortcut. The overlay builds it once and shows or hides it.
 */
export function renderTip(): HTMLElement {
  const alt = altKey();
  const key = (k: string) => h("kbd", null, k);
  const row = (label: string, ...keys: Array<Node | string>) => [h("dt", null, label), h("dd", null, ...keys)];
  return h(
    "div",
    { class: "tip", id: TIP_ID, role: "tooltip", hidden: true, "data-tip": "" },
    h("div", { class: "brand" }, svg(mark(14, 3.2)), h("span", null, "onsite")),
    h(
      "dl",
      null,
      row("Open", "2×", key(alt)),
      row("Select", svg(ICONS.mouse), h("span", { class: "sr" }, "click"), "+", key(alt)),
      row("Changes", "hold", key(alt)),
      row("Comment", "type, then", key(alt), "+", key("↵")),
      row("Menu", "right-click or ⋯"),
      row("Move", "drag or", key("⇧"), "+", key("arrows")),
    ),
  );
}

/** The toast, if one shows. */
export function renderToast(o: Overlay): HTMLElement | null {
  const t = o.toast;
  if (!t) return null;
  const undo = t.undo;
  return h(
    "div",
    { class: `toast${undo ? "" : " plain"}`, role: "status" },
    h("span", null, t.text),
    undo ? h("button", { class: "btn ghost", type: "button", on: { click: () => void o.undo(undo) } }, "Undo") : null,
  );
}

// ─── Panel ─────────────────────────────────────────────────────────────

/** The panel: header, modes, the current view, the take bar and the composer. */
export function renderPanel(o: Overlay, opening: boolean): HTMLElement {
  const panel = h(
    "aside",
    { class: `panel scroll${opening ? " opening" : ""}`, "aria-label": "Onsite", "data-panel": "" },
    renderHead(o),
    o.hidden
      ? h(
          "div",
          { class: "hiddenbar", "data-hiddenbar": "" },
          svg(ICONS.hide),
          h("span", { class: "grow" }, `The icon is hidden. Double-tap ${altKey()} opens Onsite.`),
          h("button", { class: "link", type: "button", on: { click: () => void o.setHidden(false) } }, "Show icon"),
        )
      : null,
    renderModes(o),
    h(
      "div",
      { class: "body scroll", id: "os-view", role: "tabpanel", "aria-label": o.tab },
      o.tab === "thread" ? renderThread(o) : o.tab === "changes" ? renderChanges(o) : renderExport(o),
    ),
    renderTakeBar(o),
    renderComposer(o),
  );
  return panel;
}

/** The parts of the header that are not a drag handle: its buttons, tabs and fields. The grip is one. */
export const NOT_A_HANDLE = "button:not(.grip), input, textarea, select, a, label, [role=tab]";

function renderHead(o: Overlay): HTMLElement {
  const tab = (id: "thread" | "changes" | "export", label: string, extra?: string) =>
    h(
      "button",
      {
        class: "tab",
        type: "button",
        role: "tab",
        "aria-selected": String(o.tab === id),
        "aria-controls": "os-view",
        on: { click: () => o.setTab(id) },
      },
      label,
      extra ? h("span", { class: "count" }, extra) : null,
    );
  const changeCount = (o.changes?.groups.reduce((n, g) => n + g.files.length, 0) ?? 0) + openComments(o).length;
  const text = { auto: "Auto", dark: "Dark", light: "Light" };
  const schemeText = o.pref === "auto" ? `Auto · ${text[o.pageScheme]}` : text[o.pref];
  return h(
    "div",
    { class: "head", "data-head": "", on: { pointerdown: (e) => o.dragStart(e as PointerEvent, "head") } },
    h(
      "button",
      {
        class: "grip",
        type: "button",
        "aria-label": "Move Onsite: drag to move, or press Shift and an arrow key",
        "data-grip": "",
      },
      svg(mark(18, 3)),
    ),
    h(
      "div",
      { class: "tabs", role: "tablist", "aria-label": "Onsite views" },
      tab("thread", "Thread"),
      tab("changes", "Changes", changeCount ? String(changeCount) : ""),
      tab("export", "Export"),
    ),
    h("span", { class: "grow" }),
    renderMenuButton(o, "btn ghost icon"),
    h(
      "button",
      {
        class: "btn ghost scheme",
        type: "button",
        "aria-label": `Onsite's scheme: ${text[o.pref]}. Change it`,
        title: "Auto follows the page. Pin Dark or Light here.",
        "data-scheme-button": "",
        on: { click: () => void o.cycleScheme() },
      },
      svg(ICONS.scheme),
      schemeText,
    ),
    h(
      "button",
      { class: "btn ghost icon", type: "button", "aria-label": "Close Onsite", on: { click: () => o.setOpen(false) } },
      svg(ICONS.close),
    ),
  );
}

function renderModes(o: Overlay): HTMLElement {
  const alt = altKey();
  const mode = (on: boolean, icon: string, label: string, key: string, title: string, click: () => void) =>
    h(
      "button",
      { class: "btn", type: "button", "aria-pressed": String(on), title, on: { click } },
      svg(icon),
      label,
      h("span", { class: "key", "aria-hidden": "true" }, key),
    );
  return h(
    "div",
    { class: "modes" },
    mode(
      o.mode === "select",
      ICONS.select,
      "Select",
      alt,
      `Click elements to mention them. ${alt}-click works too.`,
      () => o.setMode(o.mode === "select" ? "idle" : "select"),
    ),
    mode(
      o.alt !== "off",
      ICONS.alt,
      "Changes",
      `hold ${alt}`,
      `Outline what the takes changed. Hold ${alt} to peek.`,
      () => o.toggleAltView(),
    ),
  );
}

const openComments = (o: Overlay) => o.thread.comments.filter((c) => !c.resolved);
const commentNo = (o: Overlay, id: string) => o.thread.comments.findIndex((c) => c.id === id) + 1;

// ─── Thread ────────────────────────────────────────────────────────────

/** Adds the "in" motion only to a line drawn for the first time. */
function fresh(o: Overlay, key: string): string {
  if (o.drawn.has(key)) return "";
  o.drawn.add(key);
  return " in";
}

function renderThread(o: Overlay): HTMLElement {
  const { entries } = o.thread;
  if (!entries.length) {
    return h(
      "div",
      { class: "empty" },
      h("p", { class: "lead" }, "Point at the page, then say what to change."),
      h(
        "p",
        null,
        `Hold ${altKey()} and click elements to mention them. Every change lands as a take you can switch, keep or skip. Nothing reaches your files until you keep it.`,
      ),
    );
  }
  const list = h("div", { class: "thread", role: "log", "aria-label": "Thread" });
  const replies = new Map<string, Entry>();
  for (const e of entries) if (e.who !== "person") replies.set(`${e.id}:${e.who}`, e);
  const asked = new Set(entries.filter((e) => e.who === "person").map((e) => e.id));
  const lastChange = o.lastChange();
  for (const e of entries) {
    if (e.who === "person") list.append(renderTurn(o, e, replies.get(`${e.id}:agent`), replies.get(`${e.id}:error`)));
    else if (asked.has(e.id)) continue;
    else if (e.who === "error")
      list.append(h("div", { class: `system error${fresh(o, `x:${e.id}`)}` }, svg(ICONS.error), e.text));
    else list.append(renderChange(o, e, e.id === lastChange));
  }
  return list;
}

function renderTurn(o: Overlay, ask: Entry, reply: Entry | undefined, failed: Entry | undefined): HTMLElement {
  const running = o.thread.running === ask.id;
  const many = ask.kind === "takes" || (reply?.takes?.length ?? 0) > 1;
  const steps = ask.steps ?? [];
  const chips = [
    ...(ask.selection ?? []).map((s) => h("span", { class: "chip-dark", title: stampWhere(s) }, stampChip(s.src))),
    ...(ask.comments ?? []).map((id) => h("span", { class: "chip-dark" }, `Comment ${commentNo(o, id) || "?"}`)),
  ];
  const turn = h(
    "div",
    { class: `turn${fresh(o, `t:${ask.id}`)}`, "data-run": ask.id },
    h("div", { class: "ask" }, ask.text, chips.length ? h("div", { class: "chips" }, chips) : null),
  );
  const stepList = (all: boolean) =>
    h(
      "ul",
      { class: "steps", "aria-label": "Steps" },
      (all ? steps : []).map((s, i) => {
        const write = s.tool === "src_write" || s.tool === "src_edit";
        return h(
          "li",
          { class: `step${write ? " write" : ""}${fresh(o, `s:${ask.id}:${i}`)}` },
          svg(write ? ICONS.write : s.tool === "src_list" ? ICONS.list : ICONS.read),
          h("span", null, stepText(s, many)),
        );
      }),
    );
  // While the run works: one line per step. After it: "N steps", folded under the reply.
  if (running && steps.length) turn.append(stepList(true));

  const text = running ? (o.live?.run === ask.id ? o.live.text : "") : (reply?.text ?? "");
  if (running) {
    turn.append(
      h(
        "p",
        { class: "reply", "data-live": "", "aria-live": "off" },
        text,
        h("span", { class: "caret", "aria-hidden": "true" }),
      ),
    );
  } else if (text) {
    const p = h("div", { class: "reply" });
    p.append(renderReply(text));
    turn.append(p);
  }

  const status = h("div", { class: "status", role: running ? "status" : null });
  const place = o.thread.queue?.indexOf(ask.id) ?? -1;
  if (place >= 0) {
    status.classList.add("queued");
    status.append(
      h("span", { class: "qdot", "aria-hidden": "true" }),
      h("span", null, queuedTag(place)),
      h(
        "button",
        {
          class: "link",
          type: "button",
          "data-cancel": ask.id,
          on: { click: () => void o.cancel(ask.id) },
        },
        "Cancel",
      ),
    );
  } else if (running) {
    const writes = steps.filter((s) => s.take);
    const no = writes.at(-1)?.take ?? nextTakeNo(o);
    status.append(h("span", { class: "spin", "aria-hidden": "true" }), h("span", null, `Working on ${takeName(no)}`));
  } else if (failed) {
    status.classList.add("error");
    status.append(svg(ICONS.error), h("span", null, failed.text));
  } else if (reply?.stopped) {
    status.append(
      h("span", { class: "square", "aria-hidden": "true" }),
      h("span", null, stoppedMeta(reply, o.thread.takes)),
    );
  } else if (reply) {
    status.append(svg(ICONS.done), h("span", null, doneMeta(reply, ask, o.thread.takes)));
  }
  if (!running && steps.length) {
    const opened = o.openSteps.has(ask.id);
    status.append(
      h(
        "button",
        {
          class: "link",
          type: "button",
          "aria-expanded": String(opened),
          on: {
            click: () => {
              if (opened) o.openSteps.delete(ask.id);
              else o.openSteps.add(ask.id);
              o.render();
            },
          },
        },
        plural(steps.length, "step"),
      ),
    );
  }
  if (status.childNodes.length) turn.append(status);
  if (!running && o.openSteps.has(ask.id)) turn.append(stepList(true));
  return turn;
}

/** The number of the take that the running run writes now: each run numbers its takes from 1. */
function nextTakeNo(o: Overlay): number {
  const run = o.thread.running;
  const mine = o.thread.takes.filter((t) => t.of === run);
  return mine.length ? Math.max(...mine.map((t) => t.no)) : 1;
}

function renderChange(o: Overlay, e: Entry, undoable: boolean): HTMLElement {
  const icon = e.kind === "undo" ? ICONS.undo : ICONS.keep;
  const extra = e.text && !/^(Kept|Skipped|Undone)\.?$/.test(e.text) ? e.text : "";
  return h(
    "div",
    { class: `system${fresh(o, `c:${e.id}`)}` },
    svg(icon),
    h("span", null, changeLine(e)),
    e.undone ? h("span", null, "· undone") : null,
    undoable
      ? h(
          "button",
          { class: "link", type: "button", disabled: Boolean(o.busy), on: { click: () => void o.undo(e.id) } },
          "Undo",
        )
      : null,
    extra ? h("span", { class: "muted" }, extra) : null,
  );
}

// ─── Changes ───────────────────────────────────────────────────────────

function renderChanges(o: Overlay): HTMLElement {
  const view = h("div", { class: "view" });
  const groups = (o.changes?.groups ?? []).filter((g) => g.files.length);
  const comments = openComments(o);
  if (!groups.length && !comments.length) {
    view.append(
      h(
        "p",
        { class: "note" },
        "No open takes yet. When a take changes files, they show here by kind, with the takes that touch each one.",
      ),
    );
    return view;
  }
  for (const g of groups) {
    view.append(
      h(
        "section",
        { class: "group" },
        h("h3", null, KIND_TITLE[g.kind]),
        g.files.map((f) => renderFile(o, f)),
      ),
    );
  }
  if (comments.length) {
    view.append(
      h(
        "section",
        { class: "group" },
        h("h3", null, "Comments"),
        comments.map((c) => {
          const no = commentNo(o, c.id);
          const chosen = o.chosen.includes(c.id);
          const on = c.take ? ` · on ${nameIn(o, c.take)}` : "";
          return h(
            "div",
            { class: "card" },
            h(
              "div",
              { class: "comment" },
              h("span", { class: "note-no" }, String(no)),
              h(
                "div",
                { class: "line", style: "flex-direction:column;align-items:stretch;gap:4px;flex-grow:1" },
                h("span", { class: "text" }, c.text),
                h("span", { class: "where" }, `${stampWhere(c.stamp)}${on}`),
                h(
                  "div",
                  { class: "actions" },
                  h(
                    "button",
                    { class: "link", type: "button", on: { click: () => o.chooseComment(c.id) } },
                    chosen ? "Leave out of the ask" : "Add to the ask",
                  ),
                  h(
                    "button",
                    { class: "link", type: "button", on: { click: () => void o.resolve(c.id, true) } },
                    "Resolve",
                  ),
                ),
              ),
            ),
          );
        }),
      ),
    );
  }
  return view;
}

function renderFile(o: Overlay, f: ChangedFile): HTMLElement {
  const open = o.openFile === f.path;
  const added = f.takes.reduce((n, t) => Math.max(n, t.added), 0);
  const removed = f.takes.reduce((n, t) => Math.max(n, t.removed), 0);
  const card = h(
    "div",
    { class: "card" },
    h(
      "button",
      {
        class: "row",
        type: "button",
        "aria-expanded": String(open),
        title: f.path,
        on: { click: () => o.toggleFile(f.path) },
      },
      h(
        "span",
        { class: "line" },
        h("span", { class: "fname" }, baseName(f.path)),
        f.status === "added" ? h("span", { class: "new" }, "new") : null,
        f.status === "deleted" ? h("span", { class: "del" }, "deleted") : null,
        h("span", { class: "grow" }),
        added ? h("span", { class: "add" }, `+${added}`) : null,
        removed ? h("span", { class: "del" }, `−${removed}`) : null,
      ),
      h(
        "span",
        { class: "line" },
        h("span", { class: "fdir" }, dirName(f.path)),
        h("span", { class: "grow" }),
        f.takes.map((t) => h("span", { class: "chip" }, nameIn(o, t.take))),
      ),
      f.comps.length || f.comments.length
        ? h(
            "span",
            { class: "meta" },
            [f.comps.length ? f.comps.join(", ") : "", f.comments.length ? plural(f.comments.length, "comment") : ""]
              .filter(Boolean)
              .join(" · "),
          )
        : null,
    ),
  );
  if (open) {
    const takes = h(
      "div",
      { class: "actions" },
      f.takes.map((t) => {
        const shown = o.diff?.path === f.path && o.diff.take === t.take;
        return h(
          "button",
          {
            class: "btn",
            type: "button",
            "aria-pressed": String(shown),
            on: { click: () => void o.openDiff(f.path, t.take) },
          },
          `${nameIn(o, t.take)} `,
          h("span", { class: "add" }, `+${t.added}`),
          h("span", { class: "del" }, `−${t.removed}`),
        );
      }),
    );
    card.append(takes);
    const d = o.diff?.path === f.path ? o.diff : null;
    if (d) {
      const pre = h("pre", { class: "diff scroll", "aria-label": `Diff of ${baseName(d.path)}` });
      for (const line of d.diff.split("\n")) {
        const cls = line.startsWith("@@")
          ? "hunk"
          : line.startsWith("+") && !line.startsWith("+++")
            ? "plus"
            : line.startsWith("-") && !line.startsWith("---")
              ? "minus"
              : "";
        pre.append(h("span", cls ? { class: cls } : null, line || " "));
      }
      const t = o.thread.takes.find((x) => x.id === d.take);
      const isShown = showingOf(o.thread).includes(d.take);
      card.append(pre);
      if (t && t.state === "open")
        card.append(
          h(
            "div",
            { class: "actions" },
            h(
              "button",
              {
                class: "btn",
                type: "button",
                disabled: isShown || Boolean(o.busy),
                on: { click: () => void o.show(d.take) },
              },
              isShown ? `${nameIn(o, t.id)} shows` : `Show ${nameIn(o, t.id)}`,
            ),
          ),
        );
    }
  }
  return card;
}

/**
 * A take's name in the Changes and Export views, which list the open and
 * kept takes of every ask: "Take 2", or "Take 2 · ask 3" when they span
 * more than one ask (words.ts, takeRef).
 */
function nameIn(o: Overlay, id: string): string {
  const t = o.thread.takes.find((x) => x.id === id);
  if (!t) return "Take";
  const asks = o.thread.entries.filter((e) => e.who === "person").map((e) => e.id);
  return takeRef(t, o.exportable(), asks);
}

// ─── Export ────────────────────────────────────────────────────────────

function renderExport(o: Overlay): HTMLElement {
  const takes = o.exportable();
  const chosen = o.exportChosen();
  const comments = openComments(o);
  const chosenComments = o.exportCommentsChosen();
  const view = h(
    "div",
    { class: "view", style: "gap:12px" },
    h(
      "p",
      { class: "note" },
      "One prompt for your own coding agent: what you asked, the takes as a design reference, your comments, and how to build it properly in this repository.",
    ),
  );
  if (takes.length) {
    view.append(
      h(
        "div",
        { class: "seg", role: "group", "aria-label": "Takes to export" },
        takes.map((t) =>
          h(
            "button",
            {
              type: "button",
              "aria-pressed": String(chosen.includes(t.id)),
              title: [t.label, t.state === "kept" ? "kept" : ""].filter(Boolean).join(" · ") || null,
              on: { click: () => o.toggleExportTake(t.id) },
            },
            `${nameIn(o, t.id)}${t.state === "kept" ? " · kept" : ""}`,
          ),
        ),
      ),
    );
  }
  if (comments.length) {
    view.append(
      h(
        "div",
        { class: "picks", role: "group", "aria-label": "Comments to export" },
        comments.map((c) =>
          h(
            "label",
            { class: "check" },
            h("input", {
              type: "checkbox",
              checked: chosenComments.includes(c.id),
              on: { change: () => o.toggleExportComment(c.id) },
            }),
            h("span", null, `${commentNo(o, c.id)}. ${c.text}`),
          ),
        ),
      ),
    );
  }
  const md = o.exportOut?.markdown ?? "";
  view.append(
    h("pre", { class: "prompt scroll", "aria-label": "The prompt", tabindex: 0 }, md || "Building the prompt…"),
    h(
      "div",
      { class: "buttons" },
      h(
        "button",
        { class: "btn primary grow", type: "button", disabled: !md, on: { click: () => void o.copyExport() } },
        o.copied ? "Copied" : "Copy prompt",
      ),
      h(
        "button",
        {
          class: "btn",
          type: "button",
          disabled: !md,
          title: "Download the prompt as a Markdown file",
          on: { click: () => o.downloadExport() },
        },
        "Save as .md",
      ),
      h(
        "button",
        {
          class: "btn ghost",
          type: "button",
          title: "Save the prompt in the project, under .onsite/exports/",
          on: { click: () => void o.saveExport() },
        },
        "Save to .onsite",
      ),
    ),
  );
  return view;
}

// ─── Take bar ──────────────────────────────────────────────────────────

/** "‹ Ask 2 ›": moves the take bar to the previous or next ask with open takes (T-020). */
function renderAskStep(o: Overlay, k: number, text: string): HTMLElement {
  const step = (dir: -1 | 1) =>
    h(
      "button",
      {
        class: "askstep",
        type: "button",
        "aria-label": dir < 0 ? "Takes of the previous ask" : "Takes of the next ask",
        title: dir < 0 ? "Takes of the previous ask" : "Takes of the next ask",
        "data-askstep": String(dir),
        on: { click: () => o.stepAsk(dir) },
      },
      svg(dir < 0 ? ICONS.back : ICONS.next),
    );
  return h("span", { class: "takeof" }, step(-1), h("span", { title: text }, `Ask ${k}`), step(1));
}

/**
 * The take bar above the composer: the takes of one ask (Overlay.takeRun),
 * with the Original toggle apart from them, as on the frame's bar. When
 * more than one ask has open takes, a label names the ask, and its frame
 * on the page reaches the others.
 */
function renderTakeBar(o: Overlay): HTMLElement | null {
  const run = o.takeRun();
  if (!run) return null;
  const open = o.openTakes();
  const takes = open.filter((t) => t.of === run).sort((a, b) => a.no - b.no);
  const runs = new Set(open.map((t) => t.of)).size;
  const asks = o.thread.entries.filter((e) => e.who === "person");
  const k = asks.findIndex((e) => e.id === run) + 1;
  const act: FrameActions = {
    show: (id, r) => void o.show(id, r),
    toggleOriginal: (r) => o.toggleOriginal(r),
    keep: (t) => void o.keep(t),
    skip: (t) => void o.skip(t),
    hideFrame: (r) => o.hideFrame(r),
    openFrame: (r) => o.openFrame(r),
    cancel: (r) => void o.cancel(r),
    again: (t) => void o.again(t),
  };
  const bar = h(
    "div",
    {
      class: "takebar",
      role: "group",
      "aria-label": runs > 1 && k ? `Takes of ask ${k}` : "Takes",
      "aria-busy": o.busy ? "true" : null,
      "data-takebar": run,
    },
    runs > 1 && k ? renderAskStep(o, k, asks[k - 1]?.text ?? "") : null,
  );
  const view = {
    showing: showingOf(o.thread),
    picked: o.picked,
    all: o.thread.takes,
    asks: asks.map((e) => e.id),
  };
  bar.append(renderTakeSwitch(run, takes, view, act, `p:${run}`));
  // The run that works still writes its takes: they switch, but keep and skip wait.
  if (run === o.thread.running)
    for (const b of bar.querySelectorAll("[data-frame-skip], [data-frame-keep]")) b.remove();
  return bar;
}

// ─── Composer ──────────────────────────────────────────────────────────

/** One icon button of the composer. */
interface IconButton {
  /** The aria-label, and the tooltip's first line. */
  label: string;
  /** The tooltip's second line: what the button acts on, or why it cannot act now. */
  more?: string;
  /** The shortcut's keys, one per key cap. */
  keys?: string[];
  /** The shortcut for aria-keyshortcuts. */
  shortcut?: string;
  icon: string;
  cls?: string;
  /** The button cannot act now. */
  off?: boolean;
  /** The data attribute that tests and the tooltip find the button by, such as "data-send". */
  hook: string;
  click: () => void;
  extra?: Node;
}

/**
 * An icon button of the composer (T-025): only the icon, with no fill in
 * any state. The aria-label names it. The tooltip (tooltip.ts) shows the
 * label, the shortcut keys and the more words. A button that cannot act
 * now is aria-disabled, not disabled: it keeps the focus, and its tooltip
 * can say why.
 */
function iconButton(b: IconButton): HTMLButtonElement {
  const el = h(
    "button",
    {
      class: `ib${b.cls ? ` ${b.cls}` : ""}`,
      type: "button",
      "aria-label": b.label,
      "aria-disabled": b.off ? "true" : null,
      "aria-keyshortcuts": b.shortcut ?? null,
      "data-tip": b.label,
      "data-tip-more": b.more || null,
      "data-tip-keys": b.keys?.join(" ") || null,
      "data-tip-key": b.hook,
      [b.hook]: "",
      on: {
        click: () => {
          if (el.getAttribute("aria-disabled") !== "true") b.click();
        },
      },
    },
    svg(b.icon),
    b.extra,
  );
  return el;
}

/**
 * The chips of the selected elements and the chosen comments. Each one has
 * an icon and an × to leave it out. An element's chip names its component,
 * so the chips fit on the quick chat's tab; the chip's tooltip names the
 * file and the line.
 */
function renderChips(o: Overlay): HTMLElement[] {
  const chip = (icon: string, text: string, where: string, leave: string, click: () => void) =>
    h(
      "span",
      { class: "chip", "data-tip": where || null },
      svg(icon),
      h("span", null, text),
      h("button", { class: "x", type: "button", "aria-label": leave, "data-tip": leave, on: { click } }, svg(ICONS.x)),
    );
  return [
    ...o.pins.map((el, i) => {
      const src = el.getAttribute("data-onsite-src") ?? "";
      const comp = el.getAttribute("data-onsite-comp") ?? undefined;
      return chip(
        ICONS.element,
        `${i + 1} · ${comp ?? stampChip(src)}`,
        stampWhere({ src, comp }),
        `Leave out element ${i + 1}`,
        () => o.togglePin(el),
      );
    }),
    ...o.chosen.map((id) => {
      const no = commentNo(o, id);
      const text = o.thread.comments.find((c) => c.id === id)?.text ?? "";
      return chip(ICONS.commentChip, `Comment ${no}`, text, `Leave out comment ${no}`, () => o.chooseComment(id));
    }),
  ];
}

/** The number of takes each overlay's composer showed last, so the badge bumps only when it changes. */
const shownCount = new WeakMap<Overlay, number>();

/**
 * The composer, in the panel and in the quick chat (T-025): version A
 * "Pill". A round box holds the text, which starts as one line and grows,
 * and icon buttons on the right: Takes, Pin as comment, Stop while a run
 * works, and Send, or Queue while a run works. There is no hint line: the
 * tooltips and the placeholder carry its words. In the panel the chips sit
 * inside the box, above the text. In the quick chat they ride on a tab that
 * docks to the element's frame (quick.ts), and only when there is more than
 * one target: two or more elements, or a chosen comment.
 */
function renderComposer(o: Overlay): HTMLElement {
  // The take that the ask builds on: the one that serves the selection, else the take shown last (T-022).
  const base = o.basePick();
  const running = Boolean(o.thread.running);
  const asks = o.thread.entries.filter((e) => e.who === "person").map((e) => e.id);
  const baseLabel = base ? nameIn(o, base.take.id) : "";
  const onBase = (queued: boolean) => (base ? baseWords(base, baseLabel, asks, queued) : "");
  // A comment belongs to one element: with more than one selected, it pins on the first.
  const first = o.pins[0];
  const firstName = first
    ? (first.getAttribute("data-onsite-comp") ?? stampChip(first.getAttribute("data-onsite-src") ?? ""))
    : "";

  const ta = o.textarea;
  if (ta.value !== o.draft) ta.value = o.draft;
  ta.rows = 1;
  ta.placeholder =
    o.mode === "select"
      ? "Click elements to mention them"
      : base
        ? `Refine ${baseLabel}, or ask for something else`
        : "Say what to change";
  // With no chip on the card, the label still tells a screen reader what the ask is about.
  const more = o.pins.length > 1 ? ` and ${plural(o.pins.length - 1, "more element")}` : "";
  ta.setAttribute("aria-label", first ? `Message to Onsite about ${firstName}${more}` : "Message to Onsite");

  const mac = isMac();
  const n = o.count;
  const bump = shownCount.has(o) && shownCount.get(o) !== n;
  shownCount.set(o, n);
  const takes = iconButton({
    label: `Takes to make: ${n}`,
    more: `Click for ${(n % MAX_TAKES) + 1}`,
    icon: ICONS.takes,
    cls: `takes${bump ? " bump" : ""}`,
    hook: "data-takes",
    click: () => o.setCount((o.count % MAX_TAKES) + 1),
    extra: h("b", { class: "tbadge", "aria-hidden": "true" }, `×${n}`),
  });
  takes.dataset.n = String(n);

  const pin = iconButton({
    label: "Pin as comment",
    more: !first
      ? "Choose an element to pin a comment on it"
      : o.pins.length > 1
        ? `Pins on ${firstName}, the first selected element. It starts no run.`
        : `Pins on ${firstName}. It starts no run.`,
    keys: mac ? ["⌥", "↵"] : ["Alt", "↵"],
    shortcut: "Alt+Enter",
    icon: ICONS.pinComment,
    hook: "data-pin-comment",
    off: !o.canPin(),
    click: () => void o.pinComment(),
  });

  const sendKeys = mac ? ["⌘", "↵"] : ["Ctrl", "↵"];
  // A run works: Stop ends it, and a new ask waits its turn in the queue.
  // A comment starts no run, so Pin as comment works as usual.
  const stop = running
    ? iconButton({
        label: "Stop",
        more: "The takes keep what the agent wrote.",
        icon: ICONS.stop,
        cls: "stop",
        hook: "data-stop",
        click: () => void o.stop(),
      })
    : null;
  const send = running
    ? iconButton({
        label: "Queue",
        more: o.queueFull()
          ? `${MAX_QUEUE} asks wait already. Send again when one starts.`
          : base
            ? `Waits its turn, and ${onBase(true)}`
            : "Waits its turn: it starts when the run before it ends",
        keys: sendKeys,
        shortcut: "Control+Enter Meta+Enter",
        icon: ICONS.queue,
        cls: "go",
        hook: "data-send",
        off: !o.canSend(),
        click: () => void o.send(),
      })
    : iconButton({
        label: "Send",
        more: onBase(false),
        keys: sendKeys,
        shortcut: "Control+Enter Meta+Enter",
        icon: ICONS.send,
        cls: "go",
        hook: "data-send",
        off: !o.canSend(),
        click: () => void o.send(),
      });

  const row = h(
    "div",
    { class: "prow" },
    h("label", { class: "field" }, ta),
    h("div", { class: "tools" }, takes, pin, stop, send),
  );
  const chips = renderChips(o);
  const tabbed = o.quick && (o.pins.length > 1 || o.chosen.length > 0);
  const box = h("div", { class: "pbox" }, !o.quick && chips.length ? h("div", { class: "chips" }, chips) : null, row);
  return h(
    "div",
    { class: "composer" },
    h(
      "div",
      { class: `pill${tabbed ? " tabbed" : ""}` },
      tabbed ? h("div", { class: "ptab", "data-tab": "" }, h("div", { class: "chips" }, chips)) : null,
      box,
    ),
  );
}

// ─── Quick chat ────────────────────────────────────────────────────────

/**
 * The quick chat: the composer in a small card beside the selected
 * element (quick.ts). `opening` plays the card's entrance once. It has no
 * Open in the chat and no Close button: Esc and a click outside close it,
 * and ⌘⇧↵ or a double tap of Alt opens the full chat.
 */
export function renderQuick(o: Overlay, opening: boolean): HTMLElement {
  return h(
    "div",
    {
      class: `quick${opening ? " opening" : ""}`,
      role: "dialog",
      "aria-label": "Quick chat",
      "data-quick": "",
    },
    renderComposer(o),
  );
}
