// The overlay's views, drawn from its state with plain DOM: the dock, and
// the panel with its header, the thread, the Changes and Export views over
// it, the take bar and the composer. Layout and copy follow the design
// canvas ("Prototype") and the mock "Quiet panel". Text from the
// server goes in as text, never as HTML.

import type { ChangedFile, Entry, RunId, StepView } from "@onsite/core";
import { MAX_QUEUE, MAX_TAKES } from "@onsite/core";
import { baseWords } from "./base.ts";
import { renderDeckHead } from "./deck.ts";
import { altKey, h, isMac, svg } from "./dom.ts";
import { actTake, anyReady, chosenTake, showingOf, showsOriginal, type TakeTag, takeTags } from "./frames.ts";
import { BAR_ICONS, ICONS, mark } from "./icons.ts";
import { shotUrl } from "./lightbox.ts";
import { logoMark } from "./logo.ts";
import type { Overlay } from "./overlay.ts";
import { renderReply } from "./text.ts";
import {
  baseName,
  changeLine,
  coverNote,
  dirName,
  doneMeta,
  fileNames,
  KIND_TITLE,
  plural,
  queuedTag,
  STALE_TIP,
  shotName,
  stampChip,
  stampWhere,
  stepText,
  stoppedMeta,
  takeLabel,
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
  const running = o.anyRunning();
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
    // While a run works, the logo's brackets move round it, or its dot pulses (logo.ts).
    logoMark(26, 2.8, o.logo.pulse),
    // While a run works, the badge counts the runs that work and wait; after it, the takes to keep or skip.
    running && queued
      ? h("span", { class: "badge", "aria-hidden": "true", title: `1 working, ${queued} waiting` }, String(queued + 1))
      : !running && waiting
        ? h("span", { class: "badge", "aria-hidden": "true" }, String(waiting))
        : null,
  );
  return [dock, renderMenuButton(o, "dockmore")];
}

/** The "⋯" button that opens the menu: beside the dock, or in the panel's header as an icon with a tooltip. */
export function renderMenuButton(o: Overlay, cls: "dockmore" | "ib"): HTMLElement {
  return h(
    "button",
    {
      class: cls,
      type: "button",
      "aria-label": "Onsite menu: changes, export, skills, presets, settings",
      "aria-haspopup": "menu",
      "aria-expanded": String(o.menu.open),
      "data-menu-button": "",
      ...(cls === "dockmore"
        ? { "data-dockmore": "" }
        : { "data-tip": "Menu", "data-key": "menu", "data-tip-key": "data-menu-button" }),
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

/**
 * The toast, if one shows: its words and Undo. They go in the dock's pill
 * (pill.ts), or at the bottom centre while the icon is hidden. Its
 * key is new for each toast, so a render keeps the one that shows and new
 * words fade in. The whole text stays in it for screen readers, also when
 * the pill shows only two lines.
 */
export function renderToast(o: Overlay): HTMLElement | null {
  const t = o.toast;
  if (!t) return null;
  const undo = t.undo;
  return h(
    "div",
    { class: `toast${undo ? "" : " plain"}`, role: "status", "data-key": t.id ?? null },
    h("span", null, t.text),
    undo ? h("button", { class: "btn ghost", type: "button", on: { click: () => void o.undo(undo) } }, "Undo") : null,
  );
}

// ─── Panel ─────────────────────────────────────────────────────────────

/** The titles of the views that open over the thread. */
const VIEW_TITLE = { changes: "Changes", export: "Export" } as const;

/**
 * The panel: one header row, the thread, the take bar and the
 * composer. Changes and Export open from the menu over the thread, with a
 * back arrow; Escape goes back too.
 */
export function renderPanel(o: Overlay, opening: boolean): HTMLElement {
  const view = o.tab === "thread" ? "" : VIEW_TITLE[o.tab];
  const panel = h(
    "aside",
    { class: `panel scroll${opening ? " opening" : ""}`, "aria-label": "Onsite", "data-panel": "" },
    o.docked ? renderDeckHead(o) : renderHead(o),
    o.hidden
      ? h(
          "div",
          { class: "hiddenbar", "data-hiddenbar": "" },
          svg(ICONS.hide),
          h("span", { class: "grow" }, `The icon is hidden. Double-tap ${altKey()} opens Onsite.`),
          h("button", { class: "link", type: "button", on: { click: () => void o.setHidden(false) } }, "Show icon"),
        )
      : null,
    view ? renderViewHead(o, view) : null,
    // The body stays across renders and views, so the thread keeps its scroll.
    h(
      "div",
      { class: "body scroll", id: "os-view", role: view ? "region" : null, "aria-label": view || null },
      o.tab === "thread" ? renderThread(o) : o.tab === "changes" ? renderChanges(o) : renderExport(o),
    ),
    // Docked in the side-by-side page, the header holds the take controls (deck.ts).
    o.docked ? null : renderTakeBar(o),
    renderComposer(o),
  );
  return panel;
}

/** The parts of the header that are not a drag handle: its buttons and fields. The grip, the empty space, is one. */
export const NOT_A_HANDLE = "button:not(.grip), input, textarea, select, a, label";

/**
 * The header, one row: Select, Changes, the empty space, ⋯ and close. The
 * buttons show only an icon; the tooltip gives the name and the keys. The
 * empty space is the grip: drag it to move the panel, or focus it and
 * press Shift and an arrow key.
 */
function renderHead(o: Overlay): HTMLElement {
  const alt = altKey();
  return h(
    "div",
    { class: "head", "data-head": "", on: { pointerdown: (e) => o.dragStart(e as PointerEvent, "head") } },
    iconButton({
      label: "Select",
      keys: [alt],
      icon: ICONS.select,
      pressed: o.mode === "select",
      hook: "data-select",
      key: "select",
      click: () => o.setMode(o.mode === "select" ? "idle" : "select"),
    }),
    iconButton({
      label: "Changes",
      tip: "Changes · hold",
      keys: [alt],
      icon: ICONS.alt,
      pressed: o.alt !== "off",
      hook: "data-changes",
      key: "changes",
      click: () => o.toggleAltView(),
    }),
    h("button", {
      class: "grip",
      type: "button",
      "aria-label": "Move Onsite: drag to move, or press Shift and an arrow key",
      "data-grip": "",
    }),
    renderMenuButton(o, "ib"),
    iconButton({
      label: "Close Onsite",
      tip: "Close",
      icon: ICONS.close,
      hook: "data-close",
      key: "close",
      click: () => o.setOpen(false),
    }),
  );
}

/** The row over Changes or Export: a back arrow to the thread, and the view's title. */
function renderViewHead(o: Overlay, title: string): HTMLElement {
  return h(
    "div",
    { class: "vhead", "data-vhead": "" },
    iconButton({
      label: "Back to the thread",
      keys: ["Esc"],
      icon: ICONS.back,
      hook: "data-back",
      key: "back",
      click: () => {
        o.setTab("thread");
        o.textarea.focus();
      },
    }),
    h("h2", null, title),
  );
}

const openComments = (o: Overlay) => o.thread.comments.filter((c) => !c.resolved);

/** The count on the menu's Changes item: the files that the open takes change, and the open comments. */
export const changeCount = (o: Overlay) =>
  (o.changes?.groups.reduce((n, g) => n + g.files.length, 0) ?? 0) + openComments(o).length;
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
      list.append(
        h("div", { class: `system error${fresh(o, `x:${e.id}`)}`, "data-key": `x:${e.id}` }, svg(ICONS.error), e.text),
      );
    else list.append(renderChange(o, e, e.id === lastChange));
  }
  return list;
}

function renderTurn(o: Overlay, ask: Entry, reply: Entry | undefined, failed: Entry | undefined): HTMLElement {
  const running = o.thread.running.includes(ask.id);
  const many = ask.kind === "takes" || (reply?.takes?.length ?? 0) > 1;
  const steps = ask.steps ?? [];
  // No chip for the selected elements: the frame on the page shows them. A comment has no frame.
  const chips = (ask.comments ?? []).map((id) =>
    h("span", { class: "chip-dark" }, `Comment ${commentNo(o, id) || "?"}`),
  );
  const turn = h(
    "div",
    { class: `turn${fresh(o, `t:${ask.id}`)}`, "data-run": ask.id, "data-key": `t:${ask.id}` },
    h("div", { class: "ask" }, ask.text, chips.length ? h("div", { class: "chips" }, chips) : null),
  );
  const stepList = (all: boolean) =>
    h(
      "ul",
      { class: "steps", "aria-label": "Steps" },
      (all ? steps : []).map((s, i) => {
        if (s.tool === "page_look") return renderLookStep(o, s, `s:${ask.id}:${i}`);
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

  const text = running ? (o.live.get(ask.id) ?? "") : (reply?.text ?? "");
  // The live reply has the final reply's shape, so the end of the run moves no line,
  // and the reply stays one element: a selection in it holds.
  if (running) turn.append(h("div", { class: "reply", "data-live": ask.id, "aria-live": "off" }, liveReply(text)));
  else if (text) turn.append(h("div", { class: "reply" }, renderReply(text)));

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
          // Cancel and "N steps" share a place: the keys keep them two nodes.
          "data-key": "cancel",
          "data-cancel": ask.id,
          on: { click: () => void o.cancel(ask.id) },
        },
        "Cancel",
      ),
    );
  } else if (running) {
    const writes = steps.filter((s) => s.take);
    const no = writes.at(-1)?.take ?? nextTakeNo(o, ask.id);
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
          "data-key": "steps",
          on: { click: () => o.toggleSteps(ask.id) },
        },
        plural(steps.length, "step"),
      ),
    );
  }
  if (status.childNodes.length) turn.append(status);
  if (!running && o.openSteps.has(ask.id)) turn.append(stepList(true));
  return turn;
}

/**
 * A look's step: "Looked at the page", and a small thumbnail of each
 * picture. A click on a thumbnail opens the picture in the full view
 * (lightbox.ts). A look with no picture says why.
 */
function renderLookStep(o: Overlay, s: StepView, key: string): HTMLElement {
  const shots = s.shots ?? [];
  return h(
    "li",
    { class: `step look${fresh(o, key)}`, "data-look": s.look ?? "" },
    svg(ICONS.look),
    h("span", { title: s.missed ?? null }, stepText(s, false)),
    shots.length
      ? h(
          "div",
          { class: "shots" },
          shots.map((sh, j) => {
            const name = shotName(sh.kind, sh.file);
            return h(
              "button",
              {
                class: "shot",
                type: "button",
                "aria-label": `Open the picture: ${name}`,
                title: name,
                "data-shot": sh.file,
                on: { click: (e) => o.openShot(shots, j, e.currentTarget as HTMLElement) },
              },
              h("img", { src: shotUrl(sh), alt: "", loading: "lazy", decoding: "async", width: sh.w, height: sh.h }),
            );
          }),
        )
      : null,
  );
}

/**
 * The blocks of the reply so far: the same paragraphs, lines and code
 * blocks as the final reply (text.ts, renderReply), with the caret at the
 * end of the last block.
 */
export function liveReply(text: string): Node[] {
  const blocks = [...renderReply(text).childNodes];
  const caret = h("span", { class: "caret", "aria-hidden": "true" });
  const last = blocks.at(-1);
  if (last) last.appendChild(caret);
  else blocks.push(h("p", null, caret));
  return blocks;
}

/** The number of the take that a working run writes now: each run numbers its takes from 1. */
function nextTakeNo(o: Overlay, run: RunId): number {
  const mine = o.thread.takes.filter((t) => t.of === run);
  return mine.length ? Math.max(...mine.map((t) => t.no)) : 1;
}

function renderChange(o: Overlay, e: Entry, undoable: boolean): HTMLElement {
  const icon = e.kind === "undo" ? ICONS.undo : ICONS.keep;
  const extra = e.text && !/^(Kept|Skipped|Undone)\.?$/.test(e.text) ? e.text : "";
  return h(
    "div",
    { class: `system${fresh(o, `c:${e.id}`)}`, "data-key": `c:${e.id}` },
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
  const view = h("div", { class: "view", "data-key": "changes" });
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
  // Each group, file and comment has a key: when one goes, the next does not take its place and its focus.
  for (const g of groups) {
    view.append(
      h(
        "section",
        { class: "group", "data-key": `g-${g.kind}` },
        h("h3", null, KIND_TITLE[g.kind]),
        g.files.map((f) => renderFile(o, f)),
      ),
    );
  }
  if (comments.length) {
    view.append(
      h(
        "section",
        { class: "group", "data-key": "g-comments" },
        h("h3", null, "Comments"),
        comments.map((c) => {
          const no = commentNo(o, c.id);
          const chosen = o.chosen.includes(c.id);
          const on = c.take ? ` · on ${nameIn(o, c.take)}` : "";
          return h(
            "div",
            { class: "card", "data-key": `m-${c.id}` },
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
                    { class: "link", type: "button", "data-key": "choose", on: { click: () => o.chooseComment(c.id) } },
                    chosen ? "Leave out of the ask" : "Add to the ask",
                  ),
                  h(
                    "button",
                    {
                      class: "link",
                      type: "button",
                      "data-key": "resolve",
                      on: { click: () => void o.resolve(c.id, true) },
                    },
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
    { class: "card", "data-key": `f-${f.path}` },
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
      { class: "actions", "data-key": "takes" },
      f.takes.map((t) => {
        const shown = o.diff?.path === f.path && o.diff.take === t.take;
        return h(
          "button",
          {
            class: "btn",
            type: "button",
            "aria-pressed": String(shown),
            "data-key": `d-${t.take}`,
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
      // A key by take and file: another diff is a new element, so it opens at its top.
      const pre = h("pre", {
        class: "diff scroll",
        "aria-label": `Diff of ${baseName(d.path)}`,
        "data-key": `diff-${d.take}-${d.path}`,
      });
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
            { class: "actions", "data-key": "show" },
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
  // The view is as tall as the body, and the prompt shrinks to the room that is left: the buttons stay in view (styles.ts).
  const view = h(
    "div",
    { class: "view export", style: "gap:12px", "data-key": "export" },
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
              "data-key": `x-${t.id}`,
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
            { class: "check", "data-key": `x-${c.id}` },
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
        {
          class: "btn primary grow",
          type: "button",
          disabled: !md,
          "data-key": "copy",
          on: { click: () => void o.copyExport() },
        },
        o.copied ? "Copied" : "Copy prompt",
      ),
      h(
        "button",
        {
          class: "btn",
          type: "button",
          disabled: !md,
          "data-key": "download",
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
          "data-key": "save",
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

/** "‹ Ask 2 ›": moves the take bar to the previous or next ask with open takes. */
function renderAskStep(o: Overlay, k: number, text: string): HTMLElement {
  const step = (dir: -1 | 1) =>
    h(
      "button",
      {
        class: "askstep",
        type: "button",
        "aria-label": dir < 0 ? "Takes of the previous ask" : "Takes of the next ask",
        title: dir < 0 ? "Takes of the previous ask" : "Takes of the next ask",
        // Not the ask's: the focus stays on ‹ or › while the bar moves from ask to ask.
        "data-key": dir < 0 ? "prev" : "next",
        "data-askstep": String(dir),
        on: { click: () => o.stepAsk(dir) },
      },
      svg(dir < 0 ? ICONS.back : ICONS.next),
    );
  return h("span", { class: "takeof" }, step(-1), h("span", { title: text }, `Ask ${k}`), step(1));
}

/**
 * The take bar above the composer: the takes of one ask (Overlay.takeRun),
 * with the look of the frame's bar: `[O] | [1] [2]  ✕ ✓`. The
 * tags are small squares with only the number. [O], the original, is a
 * toggle apart from the takes, after a thin divider. The shown take is
 * filled; while the ask shows the original, the chosen take keeps an
 * outline, so the person sees what [O] toggles back to and what ✓ keeps. A
 * skipped take stays in its place, struck through. ✕ skips and ✓ keeps
 * the chosen take; both are plain icons. When more than one ask has open
 * takes, a label names the ask, and its frame on the page reaches the
 * others.
 */
export function renderTakeBar(o: Overlay): HTMLElement | null {
  const run = o.takeRun();
  if (!run) return null;
  const open = o.openTakes();
  const takes = open.filter((t) => t.of === run);
  const runs = new Set(open.map((t) => t.of)).size;
  const asks = o.thread.entries.filter((e) => e.who === "person");
  const k = asks.findIndex((e) => e.id === run) + 1;
  const ask = asks[k - 1];
  const showing = showingOf(o.thread);
  const original = showsOriginal(takes, showing);
  // The run that works still writes its takes: its tags carry the frame bar's states.
  const working = o.thread.running.includes(run);
  const reply = o.thread.entries.find((e) => e.id === run && e.who === "agent");
  const tags: TakeTag[] = ask ? takeTags(ask, o.thread, working, Boolean(reply?.stopped)) : [];
  const ready = anyReady({ tags });
  const chosen = chosenTake(run, takes, showing, o.picked);
  // ✕ and ✓ act on the shown take once it is ready; after the run, on the chosen take.
  const take = working ? actTake({ tags }, showing) : chosen;
  const no = take?.no ?? chosen?.no ?? 0;
  const cover =
    !original && chosen
      ? coverNote(
          chosen,
          o.thread.takes,
          asks.map((e) => e.id),
        )
      : null;

  const tag = (t: TakeTag) => {
    const x = t.take;
    const id = x?.id ?? o.thread.takes.find((y) => y.of === run && y.no === t.no)?.id;
    const on = t.state === "ready" && x !== undefined;
    const stale = Boolean(x?.stale?.length);
    const name = takeName(t.no);
    const why = t.state === "gone" ? (t.why ?? "skipped") : "";
    const tip =
      t.state === "wait"
        ? [t.label ? `${name}: ${t.label}` : name, "waits"].join(" · ")
        : t.state === "writing"
          ? [t.label ? `${name}: ${t.label}` : name, t.step || "being written"].join(" · ")
          : why
            ? `${name} · ${why}`
            : [x ? takeLabel(x, true) : name, x?.stopped ? "stopped" : "", stale ? STALE_TIP : ""]
                .filter(Boolean)
                .join(" · ");
    return h(
      "button",
      {
        class: ["ptag", t.state, stale ? "stale" : ""].filter(Boolean).join(" "),
        type: "button",
        "aria-pressed": String(Boolean(x && x.id === chosen?.id && t.state !== "gone")),
        "aria-disabled": on ? null : "true",
        "aria-label": why ? `${name}, ${why}` : stale ? `${name}, ${STALE_TIP.toLowerCase()}` : tip,
        "data-tip": tip,
        // The take's note, when it has one, is the tooltip's second line.
        "data-tip-more": on ? (x?.note ?? null) : null,
        "data-key": `ptag-${run}-${t.no}`,
        "data-tip-key": `ptag-${run}-${t.no}`,
        // A gone tag has no open take; it keeps its take's id, so it stays findable in its place.
        ...(id ? { "data-take": id } : {}),
        on: { click: () => on && void o.show(x.id) },
      },
      String(t.no),
      // The spinner sits on the tag's corner: it never changes the tag's size.
      t.state === "writing" ? h("span", { class: "spin", "aria-hidden": "true" }) : null,
    );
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
    h(
      "button",
      {
        class: `ptag orig${ready ? "" : " wait"}`,
        type: "button",
        "aria-pressed": String(original && ready),
        "aria-disabled": ready ? null : "true",
        "aria-label": "Original",
        "data-tip": "Original",
        "data-tip-keys": `${altKey()} O`,
        "data-tip-more": !ready
          ? "Works when the first take is ready"
          : original
            ? `Your code on disk. Press to show ${chosen ? takeName(chosen.no).toLowerCase() : "the take"} again.`
            : "Your code on disk",
        "data-key": `orig-${run}`,
        "data-tip-key": `orig-${run}`,
        "data-original": "",
        on: { click: () => ready && o.toggleOriginal(run) },
      },
      "O",
    ),
    h("span", { class: "psep", "aria-hidden": "true" }),
    h("div", { class: `ptags${original ? " dim" : ""}`, role: "group", "aria-label": "Takes" }, tags.map(tag)),
    // A newer ask's take holds a file of this take: its version shows.
    cover
      ? h("span", { class: "covered", title: cover.title, "data-covered": "" }, svg(ICONS.layers), cover.text)
      : null,
    // A stale take cannot be kept: offer its ask again, on the new code.
    chosen?.stale?.length && !working
      ? h(
          "button",
          {
            class: "btn ghost",
            type: "button",
            title: `Ask again on the new code. ${takeName(chosen.no)} was made on an older version of ${fileNames(chosen.stale)}.`,
            "data-frame-again": "",
            on: { click: () => void o.again(chosen) },
          },
          "Ask again",
        )
      : null,
    iconButton({
      label: no ? `Skip take ${no}` : "Skip",
      more: !take
        ? working
          ? "Works when the shown take is ready"
          : "No take to skip"
        : working
          ? "The run goes on"
          : undefined,
      icon: BAR_ICONS.skip,
      cls: "pskip",
      hook: "data-frame-skip",
      // ✕ and ✓ name their ask: when the bar moves to another ask, the focus does not keep or skip its take.
      key: `skip-${run}`,
      off: !take,
      click: () => take && void o.skip(take),
    }),
    iconButton({
      label: no ? `Keep take ${no}` : "Keep",
      more: !take
        ? working
          ? "Works when the shown take is ready"
          : "No take to keep"
        : working
          ? "Keep it and stop the rest"
          : undefined,
      icon: BAR_ICONS.keep,
      cls: "go pkeep",
      hook: "data-frame-keep",
      key: `keep-${run}`,
      off: !take,
      click: () => take && void o.keep(take),
    }),
  );
  return bar;
}

// ─── Composer ──────────────────────────────────────────────────────────

/** One icon button of the composer, the panel's header or the take bar. */
export interface IconButton {
  /** The aria-label, and the tooltip's first line unless `tip` is set. */
  label: string;
  /** The tooltip's first line, when it is not the label. */
  tip?: string;
  /** A toggle: its aria-pressed. */
  pressed?: boolean;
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
  /** The data attribute that tests find the button by, such as "data-send". */
  hook: string;
  /**
   * Names what the button does, and the ask it acts on when it has one,
   * such as "stop-r3". It is the button's data-key: a render never turns a
   * button into one with another key, so Send never becomes Stop under the
   * focus.
   */
  key: string;
  /**
   * The key of the buttons that take this one's focus and tooltip when a
   * render puts one in its place (data-tip-key). By default only a button
   * with the same key does.
   */
  like?: string;
  click: () => void;
  extra?: Node;
}

/**
 * An icon button of the composer: only the icon, with no fill in
 * any state. The aria-label names it. The tooltip (tooltip.ts) shows the
 * label, the shortcut keys and the more words. A button that cannot act
 * now is aria-disabled, not disabled: it keeps the focus, and its tooltip
 * can say why.
 */
export function iconButton(b: IconButton): HTMLButtonElement {
  return h(
    "button",
    {
      class: `ib${b.cls ? ` ${b.cls}` : ""}`,
      type: "button",
      "aria-label": b.label,
      "aria-pressed": b.pressed === undefined ? null : String(b.pressed),
      "aria-disabled": b.off ? "true" : null,
      "aria-keyshortcuts": b.shortcut ?? null,
      "data-tip": b.tip ?? b.label,
      "data-tip-more": b.more || null,
      "data-tip-keys": b.keys?.join(" ") || null,
      "data-key": b.key,
      "data-tip-key": b.like ?? b.key,
      [b.hook]: "",
      on: {
        // The button on the page: a render may keep an older one, and typing updates its aria-disabled.
        click: (e) => {
          if ((e.currentTarget as Element).getAttribute("aria-disabled") !== "true") b.click();
        },
      },
    },
    svg(b.icon),
    b.extra,
  );
}

/**
 * The chips of the selected elements and the chosen comments. Each one has
 * an icon and an × to leave it out. An element's chip names its component,
 * so the chips fit on the quick chat's tab; the chip's tooltip names the
 * file and the line.
 */
function renderChips(o: Overlay): HTMLElement[] {
  // The key names the element or the comment, so a chip never takes the place of another's chip.
  const chip = (key: string, icon: string, text: string, where: string, leave: string, click: () => void) =>
    h(
      "span",
      { class: "chip", "data-key": key, "data-tip": where || null },
      svg(icon),
      h("span", null, text),
      h("button", { class: "x", type: "button", "aria-label": leave, "data-tip": leave, on: { click } }, svg(ICONS.x)),
    );
  // Items of one list share a stamp: the key adds the element's number among the chips with that stamp.
  const seen = new Map<string, number>();
  return [
    ...o.pins.map((el, i) => {
      const src = el.getAttribute("data-onsite-src") ?? "";
      const comp = el.getAttribute("data-onsite-comp") ?? undefined;
      const twin = seen.get(src) ?? 0;
      seen.set(src, twin + 1);
      return chip(
        `p-${src}-${twin}`,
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
      return chip(`c-${id}`, ICONS.commentChip, `Comment ${no}`, text, `Leave out comment ${no}`, () =>
        o.chooseComment(id),
      );
    }),
  ];
}

/** "take 2 · ask 1" from "Take 2 · ask 1": a name in the middle of a hint. */
const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

/** The number of takes each overlay's composer showed last, so the badge bumps only when it changes. */
const shownCount = new WeakMap<Overlay, number>();

/**
 * The composer, in the panel and in the quick chat: version A
 * "Pill". A round box holds the text, which starts as one line and grows,
 * and icon buttons on the right: Takes, Pin as comment, Stop while a run
 * works, and Send, or Queue while a run works. There is no hint line: the
 * tooltips and the placeholder carry its words. In the panel the chips sit
 * inside the box, above the text. In the quick chat they ride on a tab that
 * docks to the element's frame (quick.ts), and only when there is more than
 * one target: two or more elements, or a chosen comment.
 */
function renderComposer(o: Overlay): HTMLElement {
  // The take that the ask builds on: the one that serves the selection, else the take shown last.
  const base = o.basePick();
  // The next ask waits in the queue: every run at once works.
  const waits = o.wouldQueue();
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
  // Short hints, at most four words.
  ta.placeholder =
    o.mode === "select" ? "Click elements to mention them" : base ? `Refine ${lower(baseLabel)}` : "Say what to change";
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
    key: "takes",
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
    key: "pin",
    off: !o.canPin(),
    click: () => void o.pinComment(),
  });

  const sendKeys = mac ? ["⌘", "↵"] : ["Ctrl", "↵"];
  // A run works: Stop ends the newest run. When every run at once works, a
  // new ask waits its turn in the queue. A comment starts no run, so Pin
  // as comment works as usual. Send, Queue and Stop are three nodes. Stop
  // names its run: when a queued ask starts, its Stop is a new node, and
  // the focus does not stay on it.
  const newest = o.thread.running.at(-1);
  const stop = newest
    ? iconButton({
        label: "Stop",
        more:
          o.thread.running.length > 1
            ? "Stops the newest run. The takes keep what the agent wrote."
            : "The takes keep what the agent wrote.",
        icon: ICONS.stop,
        cls: "stop",
        hook: "data-stop",
        key: `stop-${newest}`,
        click: () => void o.stop(newest),
      })
    : null;
  const send = waits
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
        key: "queue",
        // Queue and Send both send the draft: the focus and the tooltip go from one to the other.
        like: "send",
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
        key: "send",
        off: !o.canSend(),
        click: () => void o.send(),
      });

  const row = h(
    "div",
    { class: "prow" },
    // The overlay puts its one textarea in this slot, so a render never moves it.
    h("label", { class: "field", "data-slot": "" }),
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
