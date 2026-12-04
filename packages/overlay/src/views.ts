// The overlay's views, drawn from its state with plain DOM: the dock, and
// the panel with its header, the list of asks, an ask's chat, the Changes
// and Export views over them, and the composer. Layout and copy follow the design
// canvas ("Prototype") and the mock "Quiet panel". Text from the
// server goes in as text, never as HTML.

import type { AskView, ChangedFile, Entry, StepView, TakeView } from "@onsite/core";
import { MAX_QUEUE, MAX_TAKES } from "@onsite/core";
import { baseWords } from "./base.ts";
import { renderDeckHead } from "./deck.ts";
import { altKey, h, isMac, svg } from "./dom.ts";
import { showingOf } from "./frames.ts";
import { ICONS, mark } from "./icons.ts";
import { shotUrl } from "./lightbox.ts";
import { logoMark } from "./logo.ts";
import type { Overlay } from "./overlay.ts";
import { headTime, renderTakeBar, renderVersionList } from "./takebar.ts";
import { activityLine, optionText, refinedNo, renderTakeMsg, runTakes } from "./takemsg.ts";
import { renderReply } from "./text.ts";
import {
  baseName,
  changeLine,
  clock,
  dirName,
  doneMeta,
  KIND_TITLE,
  plural,
  queuedTag,
  shotName,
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
  // Hide Onsite: the dock stays, small and faded, with an eye-off. A click shows Onsite again. It keeps its class
  // and key, so a render keeps the same button and its focus.
  if (o.hideAll)
    return [
      h(
        "button",
        {
          class: "dock away",
          type: "button",
          "aria-label": `Show Onsite (${altKey()}H) · Onsite is hidden`,
          title: `Show Onsite · ${altKey()}H`,
          "data-dock": "",
          "data-hidden-all": "",
          on: { click: () => o.dockClick() },
        },
        svg(ICONS.hide),
      ),
    ];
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
      row("Hide Onsite", key(alt), "+", key("H")),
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
 * The panel: one header row, the list of asks or one ask's chat, and the
 * composer. With no ask selected, the panel shows the list of asks. An
 * ask's chat shows only that ask's messages, and the composer sends to
 * that ask. Changes and Export open from the menu over them, with a back
 * arrow; Escape goes back too. In an ask's chat, the take bar under the
 * header holds the take's controls, on a normal page and in the
 * side-by-side page alike (takebar.ts).
 */
export function renderPanel(o: Overlay, opening: boolean): HTMLElement {
  const view = o.tab === "thread" ? "" : VIEW_TITLE[o.tab];
  const ask = o.selectedAsk();
  // The take bar belongs to the ask's chat: Changes and Export over it have none.
  const bar = ask && !view ? o.takeBar(ask.id) : undefined;
  const panel = h(
    "aside",
    { class: `panel scroll${opening ? " opening" : ""}`, "aria-label": "Onsite", "data-panel": "" },
    o.docked ? renderDeckHead(o, ask) : renderHead(o, ask),
    renderTakeBar(bar, o.takeActs),
    renderVersionList(bar, o.takeActs),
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
      {
        class: "body scroll",
        id: "os-view",
        role: view ? "region" : null,
        "aria-label": view || null,
        "data-view": view ? o.tab : ask ? "chat" : "asks",
      },
      o.tab === "thread"
        ? ask
          ? renderThread(o, ask)
          : renderAskList(o)
        : o.tab === "changes"
          ? renderChanges(o)
          : renderExport(o),
    ),
    renderComposer(o),
  );
  return panel;
}

/** The parts of the header that are not a drag handle: its buttons and fields. The grip, the empty space, is one. */
export const NOT_A_HANDLE = "button:not(.grip), input, textarea, select, a, label";

/** "2 working · 1 waiting · 3 ready": what the asks do now. */
export function asksSummary(asks: readonly AskView[]): string {
  if (asks.length === 0) return "No asks yet";
  const n = (state: AskView["state"]) => asks.filter((a) => a.state === state).length;
  const parts = [
    n("working") ? `${n("working")} working` : "",
    n("waiting") ? `${n("waiting")} waiting` : "",
    n("ready") ? `${n("ready")} ready` : "",
  ].filter(Boolean);
  return parts.length ? parts.join(" · ") : plural(asks.length, "ask");
}

/**
 * The header, one row. On the list of asks: "Asks" and what they do now.
 * In an ask's chat: "‹ Asks" back to the list, the ask's title, and while
 * a run of the ask works, its time; while one waits, its place in the
 * queue and Cancel. Then the empty space, Select, Changes, ⋯ and close.
 * The buttons show only an icon; the tooltip gives the name and the keys.
 * The empty space is the grip: drag it to move the panel, or focus it and
 * press Shift and an arrow key.
 */
function renderHead(o: Overlay, ask: AskView | undefined): HTMLElement {
  const alt = altKey();
  const time = ask ? headTime(o.takeBar(ask.id), o.takeActs) : [];
  return h(
    "div",
    { class: "head", "data-head": "", on: { pointerdown: (e) => o.dragStart(e as PointerEvent, "head") } },
    ask
      ? h(
          "button",
          {
            class: "hback",
            type: "button",
            "aria-label": "Back to the list of asks",
            "data-key": "hback",
            "data-back-list": "",
            on: { click: () => o.showList() },
          },
          svg(ICONS.back),
          "Asks",
        )
      : null,
    h(
      "div",
      { class: "htitle", "data-key": ask ? `t-${ask.id}` : "t-asks" },
      h("h2", { title: ask?.title ?? null }, ask ? ask.title : "Asks"),
      ask ? null : h("span", { class: "hsum", "data-summary": "" }, asksSummary(o.thread.asks ?? [])),
    ),
    time.length ? h("div", { class: "hwhen", "data-key": "hwhen" }, time) : null,
    h("button", {
      class: "grip",
      type: "button",
      "aria-label": "Move Onsite: drag to move, or press Shift and an arrow key",
      "data-grip": "",
    }),
    hideAllButton(o),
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

/**
 * The eye in the panel's header, next to Select: Hide Onsite (⌥H). Only
 * the docked panel in the side-by-side page stays while Onsite is hidden:
 * there it is pressed, and a press shows Onsite again.
 */
export function hideAllButton(o: Overlay): HTMLButtonElement {
  return iconButton({
    label: "Hide Onsite",
    keys: [altKey(), "H"],
    shortcut: "Alt+H",
    icon: ICONS.show,
    pressed: o.hideAll,
    hook: "data-hide-all",
    key: "hide-all",
    click: () => o.toggleHideAll(),
  });
}

/** The row over Changes or Export: a back arrow, and the view's title. */
function renderViewHead(o: Overlay, title: string): HTMLElement {
  return h(
    "div",
    { class: "vhead", "data-vhead": "" },
    iconButton({
      label: o.selectedAsk() ? "Back to the chat" : "Back to the list of asks",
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

// ─── The list of asks ──────────────────────────────────────────────────

/** "0:42", "12:05": the time since an ISO time, in minutes and seconds. */
export function elapsed(from: string, now = Date.now()): string {
  return clock(now - Date.parse(from));
}

/**
 * The list of asks, newest first. Each row holds the title, the first
 * message, the state and a dot for news. Working says the time and the
 * step; waiting says its place, with Cancel. A click on a row goes to the
 * ask (Overlay.openAsk).
 */
function renderAskList(o: Overlay): HTMLElement {
  const asks = [...(o.thread.asks ?? [])].reverse();
  if (!asks.length) {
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
  const frames = new Map(o.frames().map((f) => [f.ask, f]));
  return h(
    "ul",
    { class: "asks", "aria-label": "Asks", "data-asks": "" },
    asks.map((a) => {
      const first = o.thread.entries.find((e) => e.id === a.runs[0] && e.who === "person");
      const f = frames.get(a.id);
      const news = o.hasNews(a.id);
      const run = f?.running ? o.thread.entries.find((e) => e.id === f.running && e.who === "person") : undefined;
      const state =
        a.state === "working"
          ? h(
              "span",
              { class: "astate working" },
              h("span", { class: "spin", "aria-hidden": "true" }),
              h("span", null, ["Working", run ? elapsed(run.at) : "", f?.step ?? ""].filter(Boolean).join(" · ")),
            )
          : a.state === "waiting"
            ? h("span", { class: "astate waiting" }, queuedTag((f?.queued ?? 1) - 1))
            : h("span", { class: `astate ${a.state}` }, a.state === "ready" ? "Ready" : "Done");
      return h(
        "li",
        { class: `arow${fresh(o, `a:${a.id}`)}`, "data-key": `a-${a.id}`, "data-ask": a.id },
        h(
          "button",
          {
            class: "aopen",
            type: "button",
            "aria-label": `${a.title}: ${first?.text ?? ""}${news ? ". Has news" : ""}`,
            on: { click: () => o.openAsk(a.id) },
          },
          h(
            "span",
            { class: "aline" },
            h("span", { class: "atitle" }, a.title),
            news ? h("span", { class: "anews", "aria-hidden": "true", "data-news": "" }) : null,
            state,
          ),
          first ? h("span", { class: "afirst" }, first.text) : null,
        ),
        a.state === "waiting" && f?.queuedRun
          ? h(
              "button",
              {
                class: "link acancel",
                type: "button",
                "aria-label": `Cancel ${a.title}. It has not started.`,
                "data-key": "cancel",
                "data-cancel": f.queuedRun,
                on: { click: () => void o.cancel(f.queuedRun) },
              },
              "Cancel",
            )
          : null,
      );
    }),
  );
}

// ─── Thread ────────────────────────────────────────────────────────────

/** Adds the "in" motion only to a line drawn for the first time. */
function fresh(o: Overlay, key: string): string {
  if (o.drawn.has(key)) return "";
  o.drawn.add(key);
  return " in";
}

/**
 * One ask's chat: each message of the ask with the agent's steps and
 * reply, the errors of its runs, and its keeps, skips and undos.
 */
function renderThread(o: Overlay, ask: AskView): HTMLElement {
  const change = (e: Entry) => e.kind === "keep" || e.kind === "skip" || e.kind === "undo";
  const entries = o.thread.entries.filter(
    (e) => ask.runs.includes(e.id) || (e.who === "agent" && change(e) && o.changeAsk(e) === ask.id),
  );
  const list = h("div", { class: "thread", role: "log", "aria-label": `Chat of ${ask.title}` });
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

/**
 * One turn of an ask's chat: the person's message, the run's steps, the
 * reply, the take messages and a status line. A refine turn has a chip
 * over the message: "Refine · Take 1". While the run works, one line says
 * what it does now, with the chat's only spinner. After the run, the
 * whole activity folds into one line, such as "Looked at the page, read 5
 * files, wrote 2 takes". A click on either line opens every step, the
 * looks at the page with their pictures too.
 */
function renderTurn(o: Overlay, ask: Entry, reply: Entry | undefined, failed: Entry | undefined): HTMLElement {
  const running = o.thread.running.includes(ask.id);
  const f = o.frames().find((x) => x.runs.includes(ask.id));
  const takes = runTakes(ask.id, f, o.thread.takes, o.thread.running);
  const many = ask.kind === "takes" || (reply?.takes?.length ?? 0) > 1 || takes.length > 1;
  const steps = ask.steps ?? [];
  const opened = o.openSteps.has(ask.id);
  const refined = refinedNo(ask.id, f, o.thread.takes);
  // No chip for the selected elements: the frame on the page shows them. A comment has no frame.
  const chips = (ask.comments ?? []).map((id) =>
    h("span", { class: "chip-dark" }, `Comment ${commentNo(o, id) || "?"}`),
  );
  const turn = h(
    "div",
    { class: `turn${fresh(o, `t:${ask.id}`)}`, "data-run": ask.id, "data-key": `t:${ask.id}` },
    refined
      ? h(
          "span",
          { class: "rchip", "data-key": "rchip", "data-refine-of": String(refined) },
          // With one take, the chip names no take, as the take message has no number then (runTakes, numbered).
          (f ? f.tabs.length : takes.length) > 1 ? `Refine · ${takeName(refined)}` : "Refine",
        )
      : null,
    h("div", { class: "ask", "data-key": "ask" }, ask.text, chips.length ? h("div", { class: "chips" }, chips) : null),
  );
  const stepLine = (s: StepView, i: number) => {
    if (s.tool === "page_look") return renderLookStep(o, s, `s:${ask.id}:${i}`);
    const write = s.tool === "src_write" || s.tool === "src_edit";
    return h(
      "li",
      { class: `step${write ? " write" : ""}${fresh(o, `s:${ask.id}:${i}`)}`, "data-key": `s${i}` },
      svg(write ? ICONS.write : s.tool === "src_list" ? ICONS.list : ICONS.read),
      h("span", null, stepText(s, many)),
    );
  };
  /** A line that opens or folds the steps of this run. */
  const foldButton = (text: string, icon: string, hook: string) =>
    h(
      "button",
      {
        class: "sfold",
        type: "button",
        "aria-expanded": String(opened),
        "data-key": hook,
        [`data-${hook}`]: "",
        on: { click: () => o.toggleSteps(ask.id) },
      },
      svg(icon),
      h("span", null, text),
      svg(ICONS.next),
    );
  if (running) {
    // While the run works: one line, what it does now. It is the chat's only spinner. A click opens every step
    // under it, the looks with their pictures too. The words are held steady (steady.ts), and the line always
    // has the same three children, so a render only changes its text node: the line, its spinner and its
    // height stay from the run's start to its end.
    turn.append(
      h(
        "button",
        {
          class: "sfold now",
          type: "button",
          "aria-expanded": String(opened),
          "data-key": "now",
          "data-now": "",
          "data-steps-fold": "",
          on: { click: () => o.toggleSteps(ask.id) },
        },
        h("span", { class: "spin", "aria-hidden": "true" }),
        h("span", null, o.stepNow(ask.id) || "Working…"),
        svg(ICONS.next),
      ),
    );
    if (opened && steps.length)
      turn.append(h("ul", { class: "steps", "aria-label": "Steps", "data-key": "steps" }, steps.map(stepLine)));
  } else if (steps.length) {
    // After the run: its whole activity in one line, and every step under it once opened.
    const looked = steps.some((s) => s.tool === "page_look");
    const made = takes.filter((t) => t.take).length;
    turn.append(foldButton(activityLine(steps, made), looked ? ICONS.look : ICONS.read, "activity"));
    if (opened)
      turn.append(h("ul", { class: "steps", "aria-label": "Steps", "data-key": "steps" }, steps.map(stepLine)));
  }

  const text = running ? (o.live.get(ask.id) ?? "") : (reply?.text ?? "");
  // The live reply has the final reply's shape, so the end of the run moves no line,
  // and the reply stays one element: a selection in it holds.
  if (running)
    turn.append(
      h("div", { class: "reply", "data-key": "reply", "data-live": ask.id, "aria-live": "off" }, liveReply(text)),
    );
  else if (text) turn.append(h("div", { class: "reply", "data-key": "reply" }, renderReply(text)));

  // The takes of the run, where the reply is: planned ones while it works, filled in when ready.
  for (const m of takes) {
    const id = m.take?.id ?? "";
    const show = { open: o.openNotes.has(id), busy: Boolean(o.busy), options: Boolean(m.take?.options?.length) };
    turn.append(renderTakeMsg(ask.id, m, show, o.takeMsgActs));
  }

  const status = h("div", { class: "status", "data-key": "status", role: running ? "status" : null });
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
          "data-key": "cancel",
          "data-cancel": ask.id,
          on: { click: () => void o.cancel(ask.id) },
        },
        "Cancel",
      ),
    );
  } else if (running) {
    // The take messages and the chat's header say what goes on: no status line.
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
  if (status.childNodes.length) turn.append(status);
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
 * kept takes of every ask: "Take 2", or "Take 2 · Budget" when they span
 * more than one ask (words.ts, takeRef).
 */
function nameIn(o: Overlay, id: string): string {
  const t = o.thread.takes.find((x) => x.id === id);
  if (!t) return "Take";
  return takeRef(t, o.exportable(), (run) => o.titleOf(run));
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

/**
 * The chips of a refine, first in the panel's composer: "Refine · Take 1
 * v2" with an × that drops it, so the next message asks for new takes
 * instead; then each option of the take that the person moved, with its
 * value. The next message sends them with its words.
 */
function refineChips(o: Overlay, t: TakeView): HTMLElement[] {
  const name = `${takeName(t.no)}${t.version > 1 ? ` v${t.version}` : ""}`;
  const drop = "Ask for new takes instead";
  return [
    h(
      "span",
      { class: "chip rchip", "data-key": `refine-${t.id}`, "data-refine-chip": t.id, "data-tip": `Refines ${name}` },
      h("span", null, `Refine · ${name}`),
      h(
        "button",
        {
          class: "x",
          type: "button",
          "aria-label": drop,
          "data-tip": drop,
          "data-refine-drop": "",
          on: { click: () => o.dropRefine() },
        },
        svg(ICONS.x),
      ),
    ),
    ...o
      .movedOptions(t)
      .map((m) =>
        h(
          "span",
          { class: "chip ochip", "data-key": `opt-${m.option.id}`, "data-moved": m.option.id },
          h("span", null, `${m.option.label}: ${optionText(m.option, m.value)}`),
        ),
      ),
  ];
}

/** "take 2 · ask 1" from "Take 2 · ask 1": a name in the middle of a hint. */
const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

/** The number of takes each overlay's composer showed last, so the badge bumps only when it changes. */
const shownCount = new WeakMap<Overlay, number>();

/**
 * The composer, in the panel and in the quick chat: version A
 * "Pill". A round box holds the text, which starts as one line and grows,
 * and the buttons: Takes, Pin as comment, Stop while a run works, and
 * Send, or Queue while a run works. There is no hint line: the tooltips
 * and the placeholder carry its words. In the panel the box has three
 * rows: the chips (the selected elements, the chosen comments and the
 * refine), the text, and a toolbar with Takes and Pin as comment, which
 * show a short label, then Stop and Send on the right. In the quick chat
 * the buttons sit right of the text, and the chips ride on a tab that
 * docks to the element's frame (quick.ts), only when there is more than
 * one target: two or more elements, or a chosen comment.
 */
function renderComposer(o: Overlay): HTMLElement {
  // The take that the ask builds on: the one that serves the selection, else the take shown last.
  const base = o.basePick();
  // The next ask waits in the queue: every run at once works.
  const waits = o.wouldQueue();
  const baseLabel = base ? nameIn(o, base.take.id) : "";
  const onBase = (queued: boolean) => (base ? baseWords(base, baseLabel, (run) => o.titleOf(run), queued) : "");
  // The ask that the composer sends to, and the take that a message to it refines.
  const target = o.thread.asks?.find((a) => a.id === o.target());
  const refines = o.refines(target?.id ?? "");
  // A comment belongs to one element: with more than one selected, it pins on the first.
  const first = o.pins[0];
  const firstName = first
    ? (first.getAttribute("data-onsite-comp") ?? stampChip(first.getAttribute("data-onsite-src") ?? ""))
    : "";

  const ta = o.textarea;
  if (ta.value !== o.draft) ta.value = o.draft;
  ta.rows = 1;
  // Short hints, at most four words.
  // A message to an ask refines the take that it shows, or asks for new takes while it shows the original.
  const refineName = refines ? `${takeName(refines.no)}${refines.version > 1 ? ` v${refines.version}` : ""}` : "";
  ta.placeholder =
    o.mode === "select"
      ? "Click elements to mention them"
      : target
        ? refines
          ? `Refine ${lower(refineName)}`
          : "Ask for new takes"
        : o.askId
          ? "Start a new ask"
          : "Say what to change";
  // What Send does: in an ask, the next version or new takes; for a new ask, the take it builds on.
  const sendWhat = target
    ? refines
      ? `Makes the next version of ${lower(refineName)} in ${target.title}`
      : `Makes new takes in ${target.title}`
    : onBase(false);
  // With no chip on the card, the label still tells a screen reader what the ask is about.
  const more = o.pins.length > 1 ? ` and ${plural(o.pins.length - 1, "more element")}` : "";
  ta.setAttribute("aria-label", first ? `Message to Onsite about ${firstName}${more}` : "Message to Onsite");

  const mac = isMac();
  const n = o.count;
  const bump = shownCount.has(o) && shownCount.get(o) !== n;
  shownCount.set(o, n);
  const takes = iconButton({
    label: `Takes to make: ${n}`,
    more: refines ? "A refine makes one take: the next version" : `Click for ${(n % MAX_TAKES) + 1}`,
    off: Boolean(refines),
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
          : target
            ? `Waits its turn. ${sendWhat}`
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
        more: sendWhat,
        keys: sendKeys,
        shortcut: "Control+Enter Meta+Enter",
        icon: ICONS.send,
        cls: "go",
        hook: "data-send",
        key: "send",
        off: !o.canSend(),
        click: () => void o.send(),
      });

  // The overlay puts its one textarea in this slot, so a render never moves it.
  const field = h("label", { class: "field", "data-slot": "" });
  const chips = renderChips(o);
  if (!o.quick) {
    // The panel has room: the chips in a row of their own, the text under them, and a toolbar under the text.
    takes.classList.add("labelled");
    takes.insertBefore(h("span", { class: "iblabel", "aria-hidden": "true" }, "Takes"), takes.querySelector(".tbadge"));
    pin.classList.add("labelled");
    pin.append(h("span", { class: "iblabel", "aria-hidden": "true" }, "Comment"));
    const top = [...(refines && target ? refineChips(o, refines) : []), ...chips];
    return h(
      "div",
      { class: "composer" },
      h(
        "div",
        { class: "pill" },
        h(
          "div",
          { class: "pbox roomy" },
          top.length ? h("div", { class: "chips", "data-key": "chips" }, top) : null,
          h("div", { class: "prow", "data-key": "prow" }, field),
          h(
            "div",
            { class: "ptools", "data-key": "ptools" },
            takes,
            pin,
            h("span", { class: "grow", "data-key": "grow" }),
            stop,
            send,
          ),
        ),
      ),
    );
  }
  const row = h("div", { class: "prow" }, field, h("div", { class: "tools" }, takes, pin, stop, send));
  const tabbed = o.pins.length > 1 || o.chosen.length > 0;
  const box = h("div", { class: "pbox" }, row);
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
  const near = o.quickNear ? o.titleOf(o.quickNear) : "";
  return h(
    "div",
    {
      class: `quick${opening ? " opening" : ""}`,
      role: "dialog",
      "aria-label": o.quickAsk ? `Quick chat: refine ${near}` : "Quick chat: a new ask",
      "data-quick": "",
    },
    renderComposer(o),
    // An element inside an ask's frame starts a new ask; a link sends the message to that ask instead.
    near
      ? h(
          "div",
          { class: "qnear", "data-qnear": "" },
          o.quickAsk
            ? [
                h("span", null, `Refines ${near}`),
                h(
                  "button",
                  {
                    class: "link",
                    type: "button",
                    "data-key": "qnew",
                    "data-quick-new": "",
                    on: { click: () => o.setQuickAsk("") },
                  },
                  "New ask instead",
                ),
              ]
            : h(
                "button",
                {
                  class: "link",
                  type: "button",
                  "data-key": "qrefine",
                  "data-quick-refine": "",
                  on: { click: () => o.setQuickAsk(o.quickNear) },
                },
                `Refine ${near} instead`,
              ),
        )
      : null,
  );
}
