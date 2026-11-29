// The overlay's views, drawn from its state with plain DOM: the dock, and
// the panel with its header, the Thread, Changes and Export views, the take
// bar and the composer. Layout and copy follow the design canvas
// ("Prototype"). Text from the server goes in as text, never as HTML.

import type { ChangedFile, Entry, TakeView } from "@onsite/core";
import { altKey, h, isMac, svg } from "./dom.ts";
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
  stampChip,
  stampWhere,
  stepText,
  stoppedMeta,
  takeLabel,
  takeName,
} from "./words.ts";

/** The most takes the take bar shows before it folds the rest into a menu. */
export const BAR_TAKES = 3;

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
  const state = running ? " · working" : waiting ? ` · ${plural(waiting, "take")} to keep or skip` : "";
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
    !running && waiting ? h("span", { class: "badge", "aria-hidden": "true" }, String(waiting)) : null,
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
      row("Comment", key("C")),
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
    mode(o.mode === "comment", ICONS.comment, "Comment", "C", "Click an element to pin a comment on it. Key: C", () =>
      o.setMode(o.mode === "comment" ? "idle" : "comment"),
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
  if (running) {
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

/** The number the next take gets. */
function nextTakeNo(o: Overlay): number {
  const run = o.thread.running;
  const mine = o.thread.takes.filter((t) => t.of === run);
  if (mine.length) return Math.max(...mine.map((t) => t.no));
  return o.thread.takes.reduce((n, t) => Math.max(n, t.no), 0) + 1;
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
          const on = c.take ? ` · on ${takeName(c.takeNo ?? 0)}` : "";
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
        f.takes.map((t) => h("span", { class: "chip" }, takeName(t.no))),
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
          `${takeName(t.no)} `,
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
      const isShown = o.thread.shown === d.take;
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
              isShown ? `${takeName(t.no)} shows` : `Show ${takeName(t.no)}`,
            ),
          ),
        );
    }
  }
  return card;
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
            `${takeName(t.no)}${t.state === "kept" ? " · kept" : ""}`,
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

/**
 * The takes the bar shows. Up to BAR_TAKES takes show as they are. Past
 * that, the bar shows the newest two and a "+N" button for the rest, so it
 * keeps the width of three takes. The shown take always stays in view.
 */
export function barTakes(open: TakeView[], shown: string): { visible: TakeView[]; folded: TakeView[] } {
  if (open.length <= BAR_TAKES) return { visible: open, folded: [] };
  let visible = open.slice(-(BAR_TAKES - 1));
  const s = open.find((t) => t.id === shown);
  if (s && !visible.includes(s)) visible = [s, ...visible.slice(1)].sort((a, b) => a.no - b.no);
  return { visible, folded: open.filter((t) => !visible.includes(t)) };
}

function renderTakeBar(o: Overlay): HTMLElement | null {
  const open = o.openTakes();
  if (!open.length) return null;
  const shown = o.thread.shown;
  const { visible, folded } = barTakes(open, shown);
  const item = (id: string, label: string, title: string) =>
    h(
      "button",
      {
        type: "button",
        "aria-pressed": String(shown === id),
        title,
        disabled: Boolean(o.busy),
        on: { click: () => void o.show(id) },
      },
      label,
    );
  const seg = h(
    "div",
    { class: "seg", role: "group", "aria-label": "Shown version", "data-takebar": "" },
    item("", "Original", "Your code as it is on disk"),
    visible.map((t) =>
      item(t.id, takeName(t.no), [takeLabel(t, true), t.stopped ? "stopped" : ""].filter(Boolean).join(" · ")),
    ),
  );
  if (folded.length) {
    const on = folded.some((t) => t.id === shown);
    seg.append(
      h(
        "button",
        {
          type: "button",
          "aria-pressed": String(on),
          "aria-haspopup": "menu",
          "aria-expanded": String(o.moreOpen),
          "data-more": "",
          title: `${plural(folded.length, "more take")}`,
          on: {
            click: () => {
              o.moreOpen = !o.moreOpen;
              o.render();
            },
          },
        },
        `+${folded.length}`,
        svg(ICONS.more),
      ),
    );
  }
  const bar = h("div", { class: "takebar" }, seg);
  const take = o.shownTake();
  if (take && take.state === "open" && take.of !== o.thread.running) {
    bar.append(
      h(
        "button",
        {
          class: "btn ghost",
          type: "button",
          disabled: Boolean(o.busy),
          title: `Drop ${takeName(take.no)}. No file changes.`,
          on: { click: () => void o.skip(take) },
        },
        "Skip",
      ),
      h(
        "button",
        {
          class: "btn primary",
          type: "button",
          disabled: Boolean(o.busy),
          title: `Write ${takeName(take.no)} to your files`,
          on: { click: () => void o.keep(take) },
        },
        "Keep",
      ),
    );
  }
  return bar;
}

/** The menu of the takes that the bar folds, above the bar's "+N" button. */
export function renderMoreMenu(o: Overlay): HTMLElement | null {
  const { folded } = barTakes(o.openTakes(), o.thread.shown);
  if (!folded.length) return null;
  const btn = o.ui.querySelector<HTMLElement>("[data-more]");
  const r = btn?.getBoundingClientRect();
  const menu = h(
    "div",
    { class: "menu", role: "menu", "aria-label": "More takes" },
    folded.map((t) =>
      h(
        "button",
        {
          type: "button",
          role: "menuitemradio",
          "aria-checked": String(o.thread.shown === t.id),
          on: {
            click: () => {
              o.moreOpen = false;
              void o.show(t.id);
            },
          },
        },
        h("span", null, takeLabel(t, true)),
        h("span", { class: "on" }, o.thread.shown === t.id ? "Shown" : ""),
      ),
    ),
  );
  // Placed once it is in the page, above the button.
  requestAnimationFrame(() => {
    const b = o.ui.querySelector<HTMLElement>("[data-more]")?.getBoundingClientRect() ?? r;
    if (!b) return;
    menu.style.left = `${Math.max(8, Math.min(b.right - 220, innerWidth - 228))}px`;
    menu.style.top = `${Math.max(8, b.top - menu.offsetHeight - 6)}px`;
  });
  return menu;
}

// ─── Composer ──────────────────────────────────────────────────────────

function renderComposer(o: Overlay): HTMLElement {
  const commenting = o.mode === "comment";
  const shown = o.shownTake();
  const running = Boolean(o.thread.running);
  const ta = o.textarea;
  if (ta.value !== o.draft) ta.value = o.draft;
  ta.placeholder = commenting
    ? o.commentTarget
      ? "Write the comment"
      : "Click an element on the page to comment on it"
    : shown
      ? `Refine ${takeName(shown.no)}, or ask for something else`
      : "Say what to change";
  ta.setAttribute("aria-label", commenting ? "Comment" : "Message to Onsite");
  ta.disabled = commenting && !o.commentTarget;

  const chips = [
    ...o.pins.map((el, i) =>
      h(
        "span",
        { class: "chip", title: stampWhere({ src: el.getAttribute("data-onsite-src") ?? "" }) },
        h("span", null, `${i + 1} · ${stampChip(el.getAttribute("data-onsite-src") ?? "")}`),
        h(
          "button",
          { type: "button", "aria-label": `Leave out element ${i + 1}`, on: { click: () => o.togglePin(el) } },
          "×",
        ),
      ),
    ),
    ...o.chosen.map((id) =>
      h(
        "span",
        { class: "chip" },
        h("span", null, `Comment ${commentNo(o, id)}`),
        h(
          "button",
          {
            type: "button",
            "aria-label": `Leave out comment ${commentNo(o, id)}`,
            on: { click: () => o.chooseComment(id) },
          },
          "×",
        ),
      ),
    ),
  ];

  const send = isMac() ? "⌘↵" : "Ctrl+↵";
  const hint =
    o.mode === "select"
      ? "Click elements to mention them"
      : commenting
        ? "Comments start no run"
        : running
          ? "Working…"
          : shown
            ? `On ${takeName(shown.no)}`
            : `${send} to send`;

  const takes = h(
    "div",
    { class: "takes" },
    h("span", { "aria-hidden": "true" }, "Takes"),
    h(
      "div",
      { class: "seg small", role: "group", "aria-label": "Takes to make" },
      [1, 2, 3].map((n) =>
        h(
          "button",
          { type: "button", "aria-pressed": String(o.count === n), on: { click: () => o.setCount(n) } },
          String(n),
        ),
      ),
    ),
  );

  const bar = h("div", { class: "bar" }, h("span", { class: "hint" }, hint));
  if (commenting) {
    bar.append(
      h(
        "button",
        {
          class: "btn primary",
          type: "button",
          "data-add-comment": "",
          disabled: !o.commentTarget || !o.draft.trim() || Boolean(o.busy),
          on: { click: () => void o.addComment() },
        },
        "Add comment",
      ),
    );
  } else if (running) {
    bar.append(
      h(
        "button",
        {
          class: "btn",
          type: "button",
          title: "Stop the agent. The takes keep what it wrote.",
          on: { click: () => void o.stop() },
        },
        h("span", { class: "stopdot", "aria-hidden": "true" }),
        "Stop",
      ),
    );
  } else {
    bar.append(
      takes,
      h(
        "button",
        {
          class: "btn primary",
          type: "button",
          "data-send": "",
          disabled: !o.canSend(),
          on: { click: () => void o.send() },
        },
        "Send",
      ),
    );
  }

  return h(
    "div",
    { class: "composer" },
    commenting && o.commentTarget
      ? h(
          "span",
          { class: "target" },
          `Comment on ${stampWhere({
            src: o.commentTarget.getAttribute("data-onsite-src") ?? "",
            comp: o.commentTarget.getAttribute("data-onsite-comp") ?? undefined,
          } as { src: string; comp?: string })}`,
        )
      : null,
    o.quick ? renderQuickHead(o, chips) : chips.length ? h("div", { class: "chips" }, chips) : null,
    h("label", null, ta),
    bar,
  );
}

// ─── Quick chat ────────────────────────────────────────────────────────

/** The quick chat's top row: the selection's chips, Open in chat, and Close. */
function renderQuickHead(o: Overlay, chips: HTMLElement[]): HTMLElement {
  const expand = isMac() ? "⌘⇧↵" : "Ctrl+Shift+↵";
  return h(
    "div",
    { class: "qhead" },
    h("div", { class: "chips" }, chips),
    h(
      "button",
      {
        class: "btn ghost icon",
        type: "button",
        "aria-label": "Open in the chat",
        title: `Open in the chat · ${expand}`,
        "data-quick-expand": "",
        on: { click: () => o.expandQuick() },
      },
      svg(ICONS.expand),
    ),
    h(
      "button",
      {
        class: "btn ghost icon",
        type: "button",
        "aria-label": "Close. The draft stays.",
        title: "Close · Esc. The draft stays.",
        "data-quick-close": "",
        on: { click: () => o.closeQuick() },
      },
      "×",
    ),
  );
}

/**
 * The quick chat: the composer in a small card beside the selected
 * element (quick.ts). `opening` plays the card's entrance once.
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
