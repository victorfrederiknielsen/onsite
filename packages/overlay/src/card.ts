// The card of an ask's take: outside the frame, by its label. It is the
// one place for a take's controls: Original, the takes as tabs, the
// versions, Skip and Keep in its header; the agent's note card (a title, a
// muted why line and a few points), the take's options and a line to
// refine the take in its body. Until the ask has a take, the card shows
// what goes on instead: the ask's title, the run's time and Stop in its
// header; the person's message, the agent's step and the planned takes in
// its body. A moved option asks Onsite to rewrite that value in the take's
// file; the page updates by HMR. The card sets nothing on the app's
// elements. Every text of the agent goes in as text, never as HTML.

import type { OptionValue, OptionView, RunId, TakeId, TakeView } from "@onsite/core";
import type { Box, Viewport } from "./dock.ts";
import { altKey, h, morphChildren, svg } from "./dom.ts";
import { chosenTab, type FrameAsk, isReady, type TakeTab } from "./frames.ts";
import { ICONS } from "./icons.ts";
import { clock, fileNames, keepTip, queuedTag, skipTip, tagTip, takeName } from "./words.ts";

/** The card's width, in pixels. */
export const CARD_W = 320;
/** The space between the frame or the bar and the card, in pixels. */
export const CARD_GAP = 12;
/** The least space between the card and the viewport's edge, in pixels. */
export const CARD_EDGE = 8;
/** The narrowest card, in pixels: in a strip beside the frame, such as over a sidebar, the card narrows to this. */
export const CARD_MIN_W = 160;
/** How far past the block's top or bottom a row of the card may start or end, to clear the box of another ask. */
export const CARD_REACH = 120;
/**
 * How long the side that the card keeps may have no room while the page
 * scrolls, before the card changes sides, in milliseconds. A scroll
 * past the panel takes the room away for a moment only.
 */
export const CARD_HOLD = 300;
/**
 * How long after a card shows a change of its frame's size gives it a new
 * spot, in milliseconds. A take switch shows the new take's card a
 * frame or more before the page shows the take: the card then goes where
 * the new element leaves room, not where the old one did.
 */
export const CARD_SETTLE = 600;

/** A value as the card shows it: a choice's label, or a range's number with its unit, such as "320 ms". */
export function optionText(o: OptionView, v: OptionValue): string {
  if (o.kind === "choice") return o.values.find((x) => x.value === v)?.label ?? String(v);
  if (o.unit === "") return String(v);
  return o.unit === "%" ? `${v}%` : `${v} ${o.unit}`;
}

/**
 * The ask of a refine from the card: "Refine take 2.", then each moved
 * option with its value, then the person's words. Empty when there is
 * neither a moved option nor a word: the card then sends nothing.
 */
export function refineText(
  no: number,
  moved: Array<{ option: OptionView; value: OptionValue }>,
  words: string,
): string {
  const said = words.trim();
  if (moved.length === 0 && said === "") return "";
  const chips = moved.map((m) => `${m.option.label}: ${optionText(m.option, m.value)}`).join(", ");
  return [`Refine take ${no}.`, chips ? `${chips}.` : "", said].filter(Boolean).join(" ");
}

/** A point of the note: `**bold**` spans as strong elements, the rest as text. Never HTML. */
export function boldText(s: string): Array<Node | string> {
  const out: Array<Node | string> = [];
  let at = 0;
  for (const m of s.matchAll(/\*\*(.+?)\*\*/g)) {
    if (m.index > at) out.push(s.slice(at, m.index));
    out.push(h("strong", null, m[1]!));
    at = m.index + m[0].length;
  }
  if (at < s.length) out.push(s.slice(at));
  return out;
}

/** True when a take has a note to show: a card, or an older log's plain note. */
export const hasNote = (t: TakeView | undefined): t is TakeView => Boolean(t && (t.card || t.note));

/**
 * What decides the card's content, apart from the options' values: the
 * card is built again only when this changes. So a slider that the person
 * drags, and the words in the refine line, survive a state update.
 */
export function cardKey(t: TakeView): string {
  const opts = (t.options ?? []).map(({ value: _v, ...o }) => o);
  return JSON.stringify([t.id, t.card ?? null, t.card ? "" : (t.note ?? ""), t.card ? "" : (t.label ?? ""), opts]);
}

/** What the card shows now: the ask's frame, and what the overlay chose in it. */
export interface CardView {
  f: FrameAsk;
  /** The tab that the card stands for (frames.ts, chosenTab). */
  tab: TakeTab | undefined;
  /** The ask shows the original: the code on disk. */
  original: boolean;
  /** A take of the ask is ready: Original works from then on. */
  ready: boolean;
  /** A take was ready once: also after the person skipped the only ready take, Original stays pressed. */
  begun: boolean;
  /**
   * No take of the ask was ready yet, and a run of the ask works or waits.
   * The card shows what goes on, not the take's controls: the title, the
   * time and Stop, the message, the step and the planned takes.
   */
  working: boolean;
  /** How long the run that works has taken, such as "0:42"; else the place of the run that waits, such as "Queued · next"; else "". */
  time: string;
  /** The take that the ask shows, once it is ready: what Keep, Skip and Enter act on. */
  act: TakeView | undefined;
  /** The take whose note the body shows. While the ask shows the original, its options are off. */
  note: TakeView | undefined;
  /** The version that the card stands for. */
  version: TakeView | undefined;
  /** The open versions of the tab's take, oldest first. */
  versions: TakeView[];
  /** The message that made a version: "" for the first take. Untrusted text. */
  made(t: TakeView): string;
  /** A newer ask's take holds a file of this take. */
  cover: { text: string; title: string } | null;
  /** The overlay waits for the server: the controls do nothing. */
  busy: boolean;
  /** The person folded the description away. */
  fold: boolean;
  /** The list of versions is open. */
  list: boolean;
  /**
   * The card's header holds the take's controls. In the side-by-side page,
   * the chat's header holds them (deck.ts), and the card shows only the
   * step, the note, the options and the refine line.
   */
  controls: boolean;
}

/** What the card asks the overlay to do. */
export interface CardActions {
  /** Shows a take for its ask. */
  show(take: TakeId): void;
  /** Shows the original for the ask, or its chosen take again. */
  toggleOriginal(ask: RunId): void;
  keep(take: TakeView): void;
  skip(take: TakeView): void;
  /** Asks again, on the code on disk, for a stale take. */
  again(take: TakeView): void;
  /** Closes the card. The label opens it again. */
  closeCard(): void;
  /** Moves an option of a take. Resolves false when Onsite refused the move. */
  setOption(take: TakeView, option: string, value: OptionValue): Promise<boolean>;
  /** Sends a message to the take's ask that refines the take: it makes the next version. Resolves false when Onsite refused it. */
  refine(take: TakeView, message: string): Promise<boolean>;
  /** Folds the description and the points away, or back. */
  setFold(fold: boolean): void;
  /** Opens or closes the list of versions. */
  toggleVersions(open?: boolean): void;
  /** Stops a run that works. The takes keep what the agent wrote. */
  stop(run: RunId): void;
  /** Cancels a run that waits in the queue. */
  cancel(run: RunId): void;
}

/**
 * What the card shows for an ask's frame. The card stands for the chosen
 * tab's take. Keep and Skip act on the take that the ask shows, once it is
 * ready. While the ask shows the original, the body shows the chosen
 * take's note with its options off.
 */
export function cardView(
  f: FrameAsk,
  o: {
    picked?: TakeId;
    running: readonly RunId[];
    made: (t: TakeView) => string;
    cover: (t: TakeView) => { text: string; title: string } | null;
    busy: boolean;
    fold: boolean;
    list: boolean;
    controls?: boolean;
    now?: number;
  },
): CardView {
  const tab = chosenTab(f, o.picked);
  const original = !f.shown;
  const ready = f.tabs.some((t) => t.state === "ready");
  const begun = ready || f.tabs.some((t) => t.why === "skipped");
  const since = Date.parse(f.since);
  const time = f.running
    ? Number.isFinite(since)
      ? clock((o.now ?? Date.now()) - since)
      : ""
    : f.queued
      ? queuedTag(f.queued - 1)
      : "";
  const shown = f.takes.find((t) => t.id === f.shown);
  const act = shown && isReady(shown, o.running) ? shown : undefined;
  const chosen = tab?.state === "ready" ? tab.take : undefined;
  const pick = act ?? (original ? chosen : undefined);
  const note = hasNote(pick) ? pick : undefined;
  const version = act ?? tab?.take;
  return {
    f,
    tab,
    original,
    ready,
    begun,
    working: !begun && Boolean(f.running || f.queued),
    time,
    act,
    note,
    version,
    versions: tab?.versions ?? [],
    made: o.made,
    cover: act ? o.cover(act) : null,
    busy: o.busy,
    fold: o.fold,
    list: o.list,
    controls: o.controls ?? true,
  };
}

/** A card on the page: its element, and how to give it the newer state of its ask. */
export interface DrawnCard {
  /** The ask that the card belongs to. */
  ask: RunId;
  el: HTMLElement;
  /** Shows the view: the header, the step, the note and the options' values. */
  sync(view: CardView): void;
  /**
   * The height that the chips row adds when it shows and it is hidden now,
   * in pixels; 0 for a card with no options. The card is placed with this
   * room, so a moved option does not move it (A2-5).
   */
  chipsRoom(): number;
  /** The tab, the version or the original that a key moves to: ←/→, ↑/↓ and O. Returns true when it used the key. */
  key(e: KeyboardEvent): boolean;
}

/** ⌥O on a Mac, Alt+O elsewhere: the key of Original outside the card. */
const originalKey = () => (altKey() === "⌥" ? "⌥O" : "Alt+O");

/**
 * The card of an ask's take: the one place for its controls.
 * The header holds Original as an icon, the takes as tabs (hidden when the
 * ask has one take), the version with a list of the take's versions, and
 * Skip and Keep as icons. The body holds the take's title, which folds the
 * description and the points away, the options, and a line to refine the
 * take. While a run works, the body shows its step in one line. Until
 * the ask has a take (CardView.working), the header holds the title, the
 * time and Stop, and the body holds the message, the step and the planned
 * takes. The card keeps its element while the ask stays: a state update
 * only changes what differs, so a slider that the person drags and the
 * words in the refine line survive it.
 */
export function renderCard(ask: RunId, act: CardActions): DrawnCard {
  let view: CardView | null = null;
  let body: NoteBody | null = null;
  const head = h("div", { class: "tch", role: "toolbar" });
  const list = h("div", { class: "tvlist", role: "listbox", "aria-label": "Versions", hidden: true });
  const message = h("p", { class: "twmsg", "data-card-message": "", hidden: true });
  const step = h("div", { class: "tstep", role: "status", hidden: true });
  const plans = h("ul", { class: "tplans", "aria-label": "Planned takes", "data-card-plans": "", hidden: true });
  const main = h("div", { class: "tcb" });
  const chips = h("div", { class: "tchips", "data-card-chips": "" });
  chips.hidden = true;
  const input = h("input", { type: "text", autocomplete: "off", "data-card-refine": "" });
  const form = h(
    "form",
    {
      class: "tin",
      on: {
        submit: (e) => {
          e.preventDefault();
          const t = view?.version;
          if (!t || view?.busy) return;
          const text = refineText(t.no, body?.take.id === t.id ? body.moved() : [], input.value);
          if (!text) {
            input.focus();
            return;
          }
          void act.refine(t, text).then((ok) => {
            if (ok) input.value = "";
          });
        },
      },
    },
    input,
    h(
      "button",
      { class: "fib send", type: "submit", "aria-label": "Send", title: "Send", "data-card-send": "" },
      svg(ICONS.send),
    ),
  );
  const foot = h("div", { class: "tcf" }, chips, form);
  const el = h(
    "div",
    { class: "tcard", role: "dialog", tabindex: -1, "data-tcard": ask },
    head,
    list,
    message,
    step,
    plans,
    main,
    foot,
  );

  const drawChips = () => {
    const moved = body?.moved() ?? [];
    chips.replaceChildren(
      ...moved.map((m) => h("span", { class: "tchip" }, `${m.option.label}: ${optionText(m.option, m.value)}`)),
    );
    chips.hidden = chips.childElementCount === 0;
  };

  function sync(v: CardView) {
    view = v;
    const f = v.f;
    const name = v.version ? takeName(v.version.no) : "";
    el.setAttribute("aria-label", name ? `${f.title}: ${name.toLowerCase()}` : f.title);
    el.toggleAttribute("aria-busy", v.busy);
    if (v.version) el.dataset.take = v.version.id;
    else delete el.dataset.take;
    el.classList.toggle("working", v.working);
    morphChildren(head, v.controls ? (v.working ? [cardTitle(f), ...workControls(v, act)] : cardControls(v, act)) : []);
    head.hidden = !v.controls;
    const listed = v.controls && v.list && v.versions.length > 1;
    morphChildren(list, listed ? versionItems(v, act) : []);
    list.hidden = !listed;
    // The person's message, while no take is ready: two lines at most, the whole message in the tooltip.
    const said = v.working ? f.message : "";
    if (message.textContent !== said) message.textContent = said;
    if (said) message.title = said;
    else message.removeAttribute("title");
    message.hidden = !said;
    // Morphed, not built again: the spinner keeps turning while the step and the time change.
    morphChildren(
      step,
      f.running
        ? [h("span", { class: "spin", "aria-hidden": "true" }), h("span", { class: "ttext" }, stepNodes(f.step))]
        : [],
    );
    step.hidden = !f.running;
    const planned = v.working && f.tabs.some((t) => t.label);
    morphChildren(plans, planned ? planRows(f) : []);
    plans.hidden = !planned;
    // The body: built again only when its take or its content changes.
    const t = v.note;
    if (!t) {
      body = null;
      main.replaceChildren();
    } else if (body && body.key === cardKey(t)) {
      body.sync(t, v.original);
    } else {
      body = noteBody(t, v.original, act, drawChips);
      main.replaceChildren(body.el);
    }
    body?.fold(v.fold);
    main.hidden = !t;
    el.classList.toggle("off", Boolean(t && v.original));
    drawChips();
    // The refine line refines the version that the card stands for, once it is ready.
    const can = Boolean(v.version && v.tab?.state === "ready");
    foot.hidden = !can;
    const placeholder = v.version ? `Refine ${takeName(v.version.no).toLowerCase()}…` : "Refine";
    input.placeholder = placeholder;
    input.setAttribute("aria-label", placeholder.replace("…", ""));
  }

  /** Shows a chips row with one chip for a moment, and measures how much taller the card is. */
  const chipsRoom = () => {
    if (!body?.hasOptions() || !chips.hidden) return 0;
    const before = el.offsetHeight;
    chips.hidden = false;
    // A chip with a real space: a chip of white space only would collapse and measure too low.
    const chip = chips.appendChild(h("span", { class: "tchip" }, "\u00a0"));
    const room = el.offsetHeight - before;
    chip.remove();
    chips.hidden = true;
    return Math.max(0, room);
  };

  /** The keys of the card: ←/→ takes, ↑/↓ versions, O original, Enter keep. */
  function key(e: KeyboardEvent): boolean {
    const v = view;
    if (!v) return false;
    const f = v.f;
    if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
      const at = v.tab?.no ?? 0;
      const ready = f.tabs.filter((t) => t.state === "ready" && t.take);
      const next = e.key === "ArrowLeft" ? ready.findLast((t) => t.no < at) : ready.find((t) => t.no > at);
      if (next?.take && next.take.id !== f.shown && !v.busy) act.show(next.take.id);
      return true;
    }
    if (e.key === "ArrowUp" || e.key === "ArrowDown") {
      // Up goes to the newer version, down to the older one.
      const ready = v.versions.filter((t) => t.note !== undefined || t.of !== f.running);
      const i = ready.findIndex((t) => t.id === v.version?.id);
      const next = ready[e.key === "ArrowUp" ? i + 1 : i - 1];
      if (i >= 0 && next && next.id !== f.shown && !v.busy) act.show(next.id);
      return true;
    }
    if (e.key === "o" || e.key === "O") {
      if (!v.busy && v.ready) act.toggleOriginal(f.ask);
      return true;
    }
    if (e.key === "Enter") {
      // Enter on a button does what that button does; elsewhere it keeps the shown take, as ✓ does.
      const target = e.composedPath()[0];
      if (target instanceof HTMLElement && target.matches("button:not([data-card-keep]), [role=option]")) return false;
      if (v.act && !v.busy) act.keep(v.act);
      return true;
    }
    return false;
  }

  return { ask, el, sync, chipsRoom, key };
}

/**
 * The take's controls: Original as an icon, the takes as tabs while the
 * ask has more than one, the version and its list, a thin divider, then
 * Skip and Keep as icons. Each control has a key, so a draw keeps it and
 * its focus. The card's header holds them; in the side-by-side page, the
 * chat's header does (deck.ts).
 */
export function cardControls(v: CardView, act: CardActions): Node[] {
  const f = v.f;
  const busy = v.busy;
  const tip =
    v.original && v.ready
      ? `Original: your code on disk. Press to show ${v.tab ? takeName(v.tab.no).toLowerCase() : "the take"} again.`
      : "Original: your code on disk";
  const orig = h(
    "button",
    {
      class: "tib torig",
      type: "button",
      "aria-pressed": String(v.original && v.begun),
      "aria-disabled": v.ready ? null : "true",
      "aria-keyshortcuts": "O Alt+O",
      "aria-label": "Original",
      title: v.ready ? `${tip} · O or ${originalKey()}` : "Original: your code on disk. It works once a take is ready.",
      "data-key": "orig",
      "data-fkey": `orig:${f.ask}`,
      "data-original": "",
      on: { click: () => v.ready && !busy && act.toggleOriginal(f.ask) },
    },
    svg(ICONS.commit),
  );
  const tabs =
    f.tabs.length > 1
      ? h(
          "div",
          { class: "ttabs", role: "group", "aria-label": "Takes", "data-key": "tabs" },
          f.tabs.map((t) => {
            const on = t.state === "ready" && t.take !== undefined;
            const pressed = !v.original && t.no === v.tab?.no;
            const name = tagTip(t.no, t.state, {
              ...(t.label ? { label: t.label } : {}),
              ...(t.step ? { step: t.step } : {}),
              ...(t.why ? { why: t.why } : {}),
              stopped: Boolean(t.take?.stopped),
              stale: Boolean(t.take?.stale?.length),
            });
            return h(
              "button",
              {
                class: [
                  "ttab",
                  t.state,
                  t.take?.stale?.length ? "stale" : "",
                  v.original && t.no === v.tab?.no && v.ready ? "chosen" : "",
                ]
                  .filter(Boolean)
                  .join(" "),
                type: "button",
                "aria-pressed": String(pressed),
                "aria-disabled": on ? null : "true",
                "aria-label": name,
                title: [name, on ? (t.take?.note ?? "") : ""].filter(Boolean).join("\n"),
                "data-key": `tab-${t.no}`,
                "data-fkey": `tab:${f.ask}:${t.no}`,
                "data-take-tab": String(t.no),
                ...(t.take ? { "data-take": t.take.id } : {}),
                on: { click: () => on && !busy && t.take!.id !== f.shown && act.show(t.take!.id) },
              },
              String(t.no),
              // The spinner sits on the tab's corner: it never changes the tab's size.
              t.state === "writing" || t.busy ? h("span", { class: "spin", "aria-hidden": "true" }) : null,
            );
          }),
        )
      : null;
  const many = v.versions.length > 1 && v.version !== undefined;
  const version = many
    ? h(
        "button",
        {
          class: "tver",
          type: "button",
          "aria-haspopup": "listbox",
          "aria-expanded": String(v.list),
          "aria-label": `Version ${v.version!.version} of ${takeName(v.version!.no).toLowerCase()}. Up and Down step versions.`,
          title: "Versions: up and down step them",
          "data-key": "version",
          "data-fkey": `version:${f.ask}`,
          "data-version": String(v.version!.version),
          on: { click: () => act.toggleVersions() },
        },
        `v${v.version!.version}`,
        svg(ICONS.chevron),
      )
    : null;
  const no = v.act?.no ?? 0;
  const icon = (kind: "skip" | "keep") =>
    h(
      "button",
      {
        class: `fib ${kind}`,
        type: "button",
        "aria-disabled": v.act ? null : "true",
        "aria-label": no ? `${kind === "skip" ? "Skip" : "Keep"} take ${no}` : kind === "skip" ? "Skip" : "Keep",
        ...(kind === "keep" ? { "aria-keyshortcuts": "Enter" } : {}),
        title: (kind === "skip" ? skipTip : keepTip)(
          no || (v.tab?.no ?? 0),
          Boolean(v.act),
          f.running !== "",
          v.original,
        ),
        "data-key": kind,
        "data-fkey": `${kind}:${f.ask}`,
        [`data-card-${kind}`]: "",
        on: { click: () => v.act && !busy && (kind === "skip" ? act.skip(v.act) : act.keep(v.act)) },
      },
      svg(kind === "skip" ? ICONS.skip : ICONS.check),
    );
  const stale = v.version?.stale?.length && !f.running ? v.version : undefined;
  return [
    orig,
    tabs,
    h("span", { class: "tgrow", "data-key": "grow" }),
    // A newer ask's take holds a file of this take: its version shows.
    v.cover
      ? h(
          "span",
          {
            class: "covered",
            role: "img",
            "aria-label": v.cover.text,
            title: `${v.cover.text}. ${v.cover.title}`,
            "data-covered": "",
            "data-key": "covered",
          },
          svg(ICONS.layers),
        )
      : null,
    // A stale take cannot be kept: offer its ask again, on the new code.
    stale
      ? h(
          "button",
          {
            class: "btn ghost again",
            type: "button",
            title: `Ask again on the new code. ${takeName(stale.no)} was made on an older version of ${fileNames(stale.stale ?? [])}.`,
            "data-key": "again",
            "data-fkey": `again:${f.ask}`,
            "data-card-again": "",
            on: { click: () => !busy && act.again(stale) },
          },
          "Ask again",
        )
      : null,
    version,
    // While a run of the ask works, such as one that writes take 2, Stop sits next to Skip and Keep, before
    // the divider: the divider, Skip and Keep keep their place when the run ends and Stop goes.
    f.running ? stopButton(f, act) : null,
    h("span", { class: "tsep", "aria-hidden": "true", "data-key": "sep" }),
    icon("skip"),
    icon("keep"),
  ].filter((x): x is HTMLElement => x !== null);
}

/** The ask's title in the header of a card that has no take yet. Untrusted text, as text. */
function cardTitle(f: FrameAsk): HTMLElement {
  return h("span", { class: "twtitle", title: f.title, "data-key": "title" }, f.title);
}

/** Stop as an icon: a filled square. It stops the run of the ask that works. */
function stopButton(f: FrameAsk, act: CardActions): HTMLElement {
  return h(
    "button",
    {
      class: "tib tstop",
      type: "button",
      "aria-label": "Stop this run",
      title: "Stop",
      "data-key": "stop",
      "data-fkey": `stop:${f.ask}`,
      "data-card-stop": "",
      on: { click: () => f.running && act.stop(f.running) },
    },
    svg(ICONS.stop),
  );
}

/**
 * What goes on while the ask has no take yet: the time of the run that
 * works and Stop, or the place of the run that waits and Cancel. The
 * card's header holds them after the ask's title; in the side-by-side
 * page, the chat's header does (deck.ts).
 */
export function workControls(v: CardView, act: CardActions): Node[] {
  const f = v.f;
  const time = h("span", { class: "twtime", "data-key": "time", "data-card-time": "" }, v.time);
  if (f.running) return [time, stopButton(f, act)];
  if (!f.queuedRun) return [time];
  const run = f.queuedRun;
  return [
    time,
    h(
      "button",
      {
        class: "btn ghost tcancel",
        type: "button",
        "aria-label": `Cancel ${f.title}. It has not started.`,
        title: "Cancel: it has not started",
        "data-key": "cancel",
        "data-fkey": `cancel:${f.ask}`,
        "data-card-cancel": "",
        on: { click: () => act.cancel(run) },
      },
      "Cancel",
    ),
  ];
}

/** A file name in a step, such as "ActionBar.tsx" or "CLAUDE.md". */
const FILE_NAME = /[\w@-]+(?:\.[\w-]+)*\.[A-Za-z]\w{0,5}\b/g;

/** A step as the card shows it: text in the UI font, each file name in the mono font. Never HTML. */
export function stepNodes(step: string): Array<Node | string> {
  const out: Array<Node | string> = [];
  let at = 0;
  for (const m of step.matchAll(FILE_NAME)) {
    if (m.index > at) out.push(step.slice(at, m.index));
    out.push(h("span", { class: "mono" }, m[0]));
    at = m.index + m[0].length;
  }
  if (at < step.length) out.push(step.slice(at));
  return out;
}

/** The state of a planned take, in the words of its tab's tooltip (tagTip). */
function planState(t: TakeTab): string {
  if (t.state === "wait") return "Waits its turn";
  if (t.state === "writing") return "Being written";
  if (t.state === "ready") return "Ready";
  const why = t.why ?? "stopped";
  return why.charAt(0).toUpperCase() + why.slice(1);
}

/**
 * The takes that the agent plans, from the "Take N: …" lines of its reply:
 * one row each with the number, the concept and the state. The take being
 * written has a spinner.
 */
function planRows(f: FrameAsk): Node[] {
  return f.tabs.map((t) =>
    h(
      "li",
      { class: `tplan ${t.state}`, "data-key": `plan-${t.no}`, "data-plan": String(t.no) },
      h("span", { class: "tpno" }, String(t.no)),
      h("span", { class: "tpname", title: t.label ?? null }, t.label ?? ""),
      h(
        "span",
        { class: "tpstate" },
        t.state === "writing" ? h("span", { class: "spin", "aria-hidden": "true" }) : null,
        planState(t),
      ),
    ),
  );
}

/**
 * The list of a take's versions, newest first: the version number, the
 * version's card title, the message that made it or "The first take",
 * and a check on the version that the card stands for. Picking one shows
 * it by hot reload.
 */
export function versionItems(v: CardView, act: CardActions): Node[] {
  return [...v.versions].reverse().map((t) => {
    const on = t.id === v.version?.id;
    const ready = t.note !== undefined || t.of !== v.f.running;
    const made = v.made(t);
    return h(
      "div",
      {
        class: "tvitem",
        role: "option",
        tabindex: -1,
        "aria-selected": String(on),
        "aria-disabled": ready ? null : "true",
        "data-key": `v-${t.id}`,
        "data-take": t.id,
        on: {
          click: () => {
            if (!ready || v.busy) return;
            act.toggleVersions(false);
            if (t.id !== v.f.shown) act.show(t.id);
          },
          keydown: (e) => {
            const k = (e as KeyboardEvent).key;
            if (k !== "Enter" && k !== " ") return;
            e.preventDefault();
            (e.currentTarget as HTMLElement).click();
          },
        },
      },
      h("span", { class: "tvno" }, `v${t.version}`),
      h(
        "span",
        { class: "tvtext" },
        h("span", { class: "tvtitle" }, t.card?.title ?? t.label ?? takeName(t.no)),
        h("span", { class: "tvmade" }, ready ? made || "The first take" : "Being written"),
      ),
      on ? svg(ICONS.tick) : h("span", { class: "tvnone" }),
    );
  });
}

/** The body of a take's note: its title, which folds the rest, the why line, the points and the options. */
interface NoteBody {
  key: string;
  take: TakeView;
  el: HTMLElement;
  /** Shows the take's option values now, and turns the options off while the ask shows the original. */
  sync(take: TakeView, off: boolean): void;
  fold(on: boolean): void;
  /** The options that the person moved off their default, with their values. */
  moved(): Array<{ option: OptionView; value: OptionValue }>;
  hasOptions(): boolean;
}

/**
 * The note of a take: the title as a button with a chevron, which folds
 * the why line and the points away; then "Options": a choice as small
 * buttons, a range as a slider with its value. A moved option shows its
 * value in orange. With `off`, the ask shows the original: the options
 * are off.
 */
function noteBody(take: TakeView, off: boolean, act: CardActions, drawChips: () => void): NoteBody {
  let current = take;
  let isOff = off;
  /** The values that the person set here and Onsite has not answered yet. */
  const pending = new Map<string, OptionValue>();
  /** The value of each option as the card shows it. */
  const shown = new Map<string, OptionValue>();
  /** The range that the person drags now: a state update does not move it. */
  let dragging = "";
  const options = take.options ?? [];
  const title = take.card?.title ?? (take.label || takeName(take.no));
  const moved = () =>
    options.flatMap((o) => {
      const v = shown.get(o.id) ?? o.value;
      return v === o.default ? [] : [{ option: o, value: v }];
    });

  /** Each option's row, with the function that shows a value in it. */
  const rows = options.map((o) => {
    const id = `os-opt-${o.id}`;
    if (o.kind === "range") {
      const range = h("input", {
        type: "range",
        id,
        min: o.min,
        max: o.max,
        step: o.step,
        value: String(o.value),
        "data-option": o.id,
      });
      const out = h("output", { for: id }, optionText(o, o.value));
      const show = (v: OptionValue) => {
        if (dragging !== o.id) range.value = String(v);
        out.textContent = optionText(o, v);
        out.classList.toggle("moved", v !== o.default);
      };
      range.addEventListener("pointerdown", () => {
        dragging = o.id;
      });
      range.addEventListener("input", () => {
        const v = Number(range.value);
        shown.set(o.id, v);
        out.textContent = optionText(o, v);
        out.classList.toggle("moved", v !== o.default);
        drawChips();
      });
      // The value goes to Onsite when the person lets go, or on each key press.
      range.addEventListener("change", () => {
        dragging = "";
        void move(o, Number(range.value));
      });
      const row = h("div", { class: "op", "data-op": o.id }, h("label", { for: id }, o.label), range, out);
      return { o, row, show, inputs: [range] as HTMLElement[] };
    }
    const buttons = o.values.map((v) =>
      h(
        "button",
        {
          type: "button",
          "aria-pressed": String(v.value === o.value),
          "data-option": o.id,
          "data-value": v.value,
          on: {
            click: () => {
              if (isOff) return;
              void move(o, v.value);
            },
          },
        },
        v.label,
      ),
    );
    const show = (val: OptionValue) => {
      for (const [i, b] of buttons.entries()) {
        const on = o.values[i]!.value === val;
        b.setAttribute("aria-pressed", String(on));
        b.classList.toggle("moved", on && val !== o.default);
      }
    };
    const row = h(
      "div",
      { class: "op", "data-op": o.id },
      h("span", { class: "oplabel", id }, o.label),
      h("div", { class: "choices", role: "group", "aria-labelledby": id }, buttons),
    );
    return { o, row, show, inputs: buttons as HTMLElement[] };
  });

  /** Shows a value at once, and asks Onsite to write it. */
  async function move(o: OptionView, v: OptionValue) {
    if (isOff) return;
    shown.set(o.id, v);
    rows.find((r) => r.o.id === o.id)?.show(v);
    drawChips();
    if (v === current.options?.find((x) => x.id === o.id)?.value) return;
    pending.set(o.id, v);
    const ok = await act.setOption(current, o.id, v);
    if (pending.get(o.id) === v) pending.delete(o.id);
    // A refused move shows the take's value again.
    if (!ok) sync(current, isOff);
  }

  function sync(t: TakeView, offNow: boolean) {
    current = t;
    isOff = offNow;
    for (const r of rows) {
      const now = t.options?.find((x) => x.id === r.o.id)?.value ?? r.o.value;
      const want = pending.get(r.o.id);
      if (want !== undefined && want === now) pending.delete(r.o.id);
      const v = pending.get(r.o.id) ?? now;
      shown.set(r.o.id, v);
      r.show(v);
      for (const el of r.inputs) {
        if (offNow) el.setAttribute("disabled", "");
        else el.removeAttribute("disabled");
      }
    }
    drawChips();
  }

  let folded = false;
  const desc = h(
    "div",
    { class: "tdesc", id: `os-desc-${take.id}` },
    take.card
      ? [
          h("p", { class: "why" }, take.card.why),
          h(
            "ul",
            null,
            take.card.points.map((p) => h("li", null, boldText(p))),
          ),
        ]
      : // An older log's plain note: one paragraph, with the take's label as the title.
        h("p", { class: "text" }, take.note ?? ""),
  );
  const titleButton = h(
    "button",
    {
      class: "ttitle",
      type: "button",
      "aria-expanded": "true",
      "aria-controls": `os-desc-${take.id}`,
      title: "Fold the description away, or show it",
      "data-card-title": "",
      on: { click: () => act.setFold(!folded) },
    },
    h("h3", null, title),
    svg(ICONS.chevron),
  );
  const el = h(
    "div",
    { class: "tnote", "data-take": take.id },
    titleButton,
    desc,
    rows.length > 0
      ? h(
          "div",
          { class: "opts" },
          h("h4", null, "Options"),
          rows.map((r) => r.row),
        )
      : null,
  );
  sync(take, off);
  return {
    key: cardKey(take),
    get take() {
      return current;
    },
    el,
    sync,
    fold(on: boolean) {
      folded = on;
      desc.hidden = on;
      titleButton.setAttribute("aria-expanded", String(!on));
      el.classList.toggle("folded", on);
    },
    moved,
    hasOptions: () => rows.length > 0,
  };
}

const overlaps = (a: Box, b: Box) =>
  a.left < b.left + b.width && a.left + a.width > b.left && a.top < b.top + b.height && a.top + a.height > b.top;

/** The area that two boxes share, in square pixels. */
const shared = (a: Box, b: Box) =>
  Math.max(0, Math.min(a.left + a.width, b.left + b.width) - Math.max(a.left, b.left)) *
  Math.max(0, Math.min(a.top + a.height, b.top + b.height) - Math.max(a.top, b.top));

/** True when `a` holds all of `b`. */
const holds = (a: Box, b: Box) =>
  a.left <= b.left && a.top <= b.top && a.left + a.width >= b.left + b.width && a.top + a.height >= b.top + b.height;

/** The distance between two boxes along x plus the distance along y; 0 when they touch or overlap. */
const apart = (a: Box, b: Box) =>
  Math.max(0, b.left - (a.left + a.width), a.left - (b.left + b.width)) +
  Math.max(0, b.top - (a.top + a.height), a.top - (b.top + b.height));

/** The smallest box that holds both boxes. */
function union(a: Box, b: Box): Box {
  const left = Math.min(a.left, b.left);
  const top = Math.min(a.top, b.top);
  return {
    left,
    top,
    width: Math.max(a.left + a.width, b.left + b.width) - left,
    height: Math.max(a.top + a.height, b.top + b.height) - top,
  };
}

/**
 * Where the card sits, and on which side of the frame. "least" is the last
 * resort: no spot was free, so the card sits where it covers the least.
 */
export type CardSide = "right" | "left" | "below" | "above" | "least";

/** A place for the card. `width` is set when the card narrows into a strip. */
export interface CardSpot {
  left: number;
  top: number;
  side: CardSide;
  width?: number;
  /** Which spot on its side: the edge and the row that the card lines up with, such as "block/bar". */
  key?: string;
}

/** What the card keeps clear of, besides its own frame. */
export interface CardRoom {
  /** The bars and tags of every frame, the card's own bar too. */
  bars: Box[];
  /** The frames of the other asks. */
  frames: Box[];
  /** The panel at the place where it ends up, while it is open. */
  panel: Box | null;
  /** The dock at its anchor. A covered pixel of it counts as much as one of the panel. */
  dock?: Box | null;
}

/** What else decides the card's place. */
export interface CardSpotOptions {
  /** Where the card opened: that spot, then that side, come first while they have room, also narrowed. */
  prefer?: Pick<CardSpot, "side" | "key">;
  /** The card's height at a narrower width, as measured. Without it, an estimate from the text that wraps. */
  heightAt?: (width: number) => number;
  /**
   * Where the card is now, beside its frame. It stays there while that
   * spot is free and near the block: so a take or an option that changes
   * the element's width does not move the card under the pointer.
   */
  stay?: CardSpot;
}

/** How far the card may be from its frame and label and still stay where it is, in pixels. */
export const CARD_STAY = 96;

/**
 * How much a covered pixel counts when no spot is free. The panel counts
 * most: it is drawn over the card, so a card under it cannot be read. A
 * covered bar loses its controls. A covered frame hides part of a change.
 */
const COVER = { panel: 8, bar: 4, own: 2, frame: 1 };

/**
 * Where the card sits for a frame. The frame and its bar
 * count as one block: the card goes right of the block, else left of it,
 * else below it, else above it. So a bar that is wider than its element
 * does not push the card to another side when the element's width changes.
 * Right and left line the card up with the block's top, else the frame's
 * top, else just under the bar; then they try the frame's own edge, next
 * to a bar that sticks out. A spot is free when the whole card fits inside
 * the viewport, off its own frame, the bars, the frames of other asks, the
 * panel and the dock. The quick chat does not count: the card goes first,
 * and the quick chat keeps off it. When the strip right or left is
 * narrower than the card but at least CARD_MIN_W, such as a sidebar beside
 * a frame on the whole page, the card narrows into it: `width` says how
 * wide. The spot and the side that the card opened on (`prefer`) come
 * first, so a change on the page, such as the panel that closes, does not
 * move the card while it has room there. When no spot is free, the card
 * goes where it covers the least: the panel and the bars count most, it
 * covers a bar only when every spot covers one, and it never sits inside
 * its own frame while another spot exists. The card is at most as tall as
 * the viewport allows; it scrolls inside.
 */
export function cardSpot(
  frame: Box,
  bar: Box | null,
  size: { w: number; h: number },
  v: Viewport,
  room: CardRoom,
  opts: CardSpotOptions = {},
): CardSpot {
  type Side = Exclude<CardSide, "least">;
  const g = CARD_GAP;
  const m = CARD_EDGE;
  const w = Math.min(size.w, v.w - m * 2);
  // The frame and its bar as one block.
  const c = bar ? union(frame, bar) : frame;
  const panel = room.panel;
  const bars = room.bars;
  const dock = room.dock ?? null;
  const hard = [...bars, ...room.frames, ...(panel ? [panel] : []), ...(dock ? [dock] : [])];
  const heights = new Map<number, number>();
  /** The card's height at a width: its own at its own width, else measured or estimated. */
  const tall = (cw: number): number => {
    if (cw >= w) return Math.min(size.h, v.h - m * 2);
    let ht = heights.get(cw);
    if (ht === undefined) {
      ht = Math.min(opts.heightAt?.(cw) ?? Math.ceil((size.h * w) / cw), v.h - m * 2);
      heights.set(cw, ht);
    }
    return ht;
  };
  const box = (left: number, top: number, cw: number): Box => ({ left, top, width: cw, height: tall(cw) });
  const clampX = (x: number, cw: number) => Math.max(m, Math.min(x, v.w - cw - m));
  const clampY = (y: number, ht: number) => Math.max(m, Math.min(y, v.h - ht - m));
  const free = (b: Box) =>
    b.left >= m &&
    b.top >= m &&
    b.left + b.width <= v.w - m &&
    b.top + b.height <= v.h - m &&
    !overlaps(b, frame) &&
    !hard.some((a) => overlaps(b, a));
  /** A spot to try, with its key: the edge and the row that it lines up with. */
  type Try = { box: Box; key: string };
  /** The values with their names, once each: a later name with the same value goes. */
  const once = (named: Array<[string, number]>) =>
    named.filter(([, x], i) => !named.slice(0, i).some(([, y]) => y === x));
  /**
   * The rows just past each bar and frame that the card keeps clear of, nearest to the block's top
   * first. The card still reaches within CARD_REACH of the block's top and bottom (A2-6). Not
   * past the panel: the panel stays put while the page scrolls, and the card would stay with it.
   */
  const past = (ht: number): Array<[string, number]> =>
    [...bars, ...room.frames]
      .flatMap((a) => [a.top + a.height + g, a.top - g - ht])
      .filter((y) => y >= m && y + ht <= v.h - m && y <= c.top + c.height + CARD_REACH && y + ht >= c.top - CARD_REACH)
      .sort((a, b) => Math.abs(a - c.top) - Math.abs(b - c.top))
      .map((y): [string, number] => ["clear", y]);
  /**
   * The rows of a card beside the block: the block's top, the frame's top, and just under the bar.
   * With `more`, the rows past the other boxes that are not among those.
   */
  const rows = (ht: number, more = false) => {
    const main: Array<[string, number]> = once([
      ["block", clampY(c.top, ht)],
      ["frame", clampY(frame.top, ht)],
      ...(bar ? [["bar", clampY(bar.top + bar.height + g, ht)] as [string, number]] : []),
    ]);
    return more ? once(past(ht)).filter(([, y]) => !main.some(([, x]) => x === y)) : main;
  };
  /** The right or left edge of the block, then of the frame. */
  const edges = (side: "right" | "left") =>
    once(
      side === "right"
        ? [
            ["block", c.left + c.width],
            ["frame", frame.left + frame.width],
          ]
        : [
            ["block", c.left],
            ["frame", frame.left],
          ],
    );
  /** The spots on one side for a card `cw` wide, in the order of preference. With `more`, the rows past other boxes. */
  const spots = (side: Side, cw: number, more = false): Try[] => {
    const ht = tall(cw);
    if (more && (side === "below" || side === "above")) return [];
    if (side === "below") return [{ box: box(clampX(frame.left, cw), c.top + c.height + g, cw), key: "block" }];
    if (side === "above") return [{ box: box(clampX(frame.left, cw), c.top - g - ht, cw), key: "block" }];
    return edges(side).flatMap(([e, x]) =>
      rows(ht, more).map(([r, y]) => ({ box: box(side === "right" ? x + g : x - g - cw, y, cw), key: `${e}/${r}` })),
    );
  };
  /** The first free spot, the one with `key` first. */
  const pick = (side: Side, list: Try[], key?: string): CardSpot | null => {
    const s = [...list.filter((t) => t.key === key), ...list.filter((t) => t.key !== key)].find((t) => free(t.box));
    return s
      ? {
          left: s.box.left,
          top: s.box.top,
          side,
          ...(s.box.width < w ? { width: s.box.width } : {}),
          key: s.key,
        }
      : null;
  };
  /** A free spot on a side, at the card's own width. */
  const whole = (side: Side, key?: string, more = false) => pick(side, spots(side, w, more), key);
  /**
   * A free spot in the strip right or left of the block or the frame, when the strip is narrower than
   * the card. The strip ends at the viewport's edge, or at the panel's edge when the panel is on that
   * side (A2-2).
   */
  const strip = (side: Side, key?: string): CardSpot | null => {
    if (side !== "right" && side !== "left") return null;
    const list = edges(side).flatMap(([e, edge]): Try[] => {
      const start = side === "right" ? edge + g : edge - g;
      const ends = [side === "right" ? v.w - m : m];
      if (panel && side === "right" && panel.left - g > start) ends.push(panel.left - g);
      if (panel && side === "left" && panel.left + panel.width + g < start) ends.push(panel.left + panel.width + g);
      return ends.flatMap((end): Try[] => {
        const space = Math.floor(Math.abs(end - start));
        if (space < CARD_MIN_W || space >= w) return [];
        const x = side === "right" ? start : start - space;
        const ht = tall(space);
        return [...rows(ht), ...rows(ht, true)].map(([r, y]) => ({ box: box(x, y, space), key: `${e}/${r}` }));
      });
    });
    return pick(side, list, key);
  };
  const stay = opts.stay;
  if (stay && stay.side !== "least") {
    const sw = stay.width ?? w;
    const b = box(stay.left, stay.top, sw);
    if (free(b) && apart(b, c) <= g + CARD_STAY) return stay;
    // The element grew into the card: the card moves out beside it, at the same height.
    const x = stay.side === "right" ? c.left + c.width + g : stay.side === "left" ? c.left - g - sw : stay.left;
    if (free(box(x, stay.top, sw))) return { ...stay, left: x };
  }
  const prefer = opts.prefer;
  if (prefer && prefer.side !== "least") {
    const first =
      whole(prefer.side, prefer.key) ?? whole(prefer.side, prefer.key, true) ?? strip(prefer.side, prefer.key);
    if (first) return first;
  }
  for (const side of ["right", "left", "below", "above"] as const) {
    const s = whole(side);
    if (s) return s;
  }
  // More rows beside the block, past the boxes in the way, before the card narrows (A2-6).
  for (const side of ["right", "left"] as const) {
    const s = whole(side, undefined, true);
    if (s) return s;
  }
  for (const side of ["right", "left"] as const) {
    const s = strip(side);
    if (s) return s;
  }
  // No spot is free: the spot that covers the least. Beside the bar and the block, in the corners of
  // the viewport, and beside the panel, narrowed to the space there.
  const ht = tall(w);
  const near: Box[] = [];
  const add = (x: number, y: number, cw = w) => near.push(box(clampX(x, cw), clampY(y, tall(cw)), cw));
  for (const b of bar ? [bar, c] : [c]) {
    add(b.left + b.width + g, b.top);
    add(b.left - g - w, b.top);
    add(frame.left, b.top + b.height + g);
    add(frame.left, b.top - g - ht);
  }
  for (const [x, y] of [
    [m, m],
    [v.w, m],
    [m, v.h],
    [v.w, v.h],
  ] as const)
    add(x, y);
  if (panel) {
    const ys = (h: number) => [c.top, frame.top, c.top + c.height + g, c.top - g - h, m, v.h];
    const lw = Math.min(w, Math.floor(panel.left - g - m));
    const rw = Math.min(w, Math.floor(v.w - m - (panel.left + panel.width + g)));
    if (lw >= CARD_MIN_W) for (const y of ys(tall(lw))) add(panel.left - g - lw, y, lw);
    if (rw >= CARD_MIN_W) for (const y of ys(tall(rw))) add(panel.left + panel.width + g, y, rw);
  }
  // A spot that covers a bar's buttons, such as Keep and Skip, counts only when every spot covers one (B14).
  const cost = (b: Box) =>
    (holds(frame, b) ? 1e12 : 0) +
    (bars.some((a) => overlaps(b, a)) ? 1e9 : 0) +
    (panel ? COVER.panel * shared(b, panel) : 0) +
    (dock ? COVER.panel * shared(b, dock) : 0) +
    COVER.bar * bars.reduce((n, a) => n + shared(b, a), 0) +
    COVER.frame * room.frames.reduce((n, a) => n + shared(b, a), 0) +
    COVER.own * shared(b, frame) +
    apart(b, c);
  let best = near[0]!;
  let low = cost(best);
  for (const b of near.slice(1)) {
    const k = cost(b);
    if (k < low) {
      best = b;
      low = k;
    }
  }
  return { left: best.left, top: best.top, side: "least", ...(best.width < w ? { width: best.width } : {}) };
}

/** What the layer keeps of the card's place. */
export interface CardMemory {
  run: RunId;
  take: TakeId;
  /** The spot that the card opened on: its side and its key. */
  at: CardSpot;
  /** The spot where the card is now. */
  cur: CardSpot;
  /** When the card of this take showed. */
  since: number;
  /** When the card's side first had no room while the page scrolled, or 0. */
  lost: number;
  /** The size of the card's frame at the last placement. */
  frame: { width: number; height: number };
}

/** The card to place now: its run and take, the time, its frame's box, and whether the page scrolls. */
export interface CardNow {
  run: RunId;
  take: TakeId;
  now: number;
  frame: Box;
  scrolling: boolean;
}

/**
 * The spot that a card keeps, as `prefer` for cardSpot.
 * While the page scrolls, that is the spot where the card is now, so the
 * card does not go back to the spot it opened on and away again. Else it
 * is the spot that it opened on. There is none for another card, or for a
 * card that opened where it covers the least. In the first CARD_SETTLE
 * after a card shows, a frame that changed size since the last placement
 * gives it none either: the page now shows the take.
 */
export function keptSpot(mem: CardMemory | null, c: CardNow): CardSpot | undefined {
  if (!mem || mem.run !== c.run || mem.take !== c.take) return undefined;
  if (c.scrolling && mem.cur.side !== "least") return mem.cur;
  if (mem.at.side === "least") return undefined;
  const resized = Math.abs(mem.frame.width - c.frame.width) > 1 || Math.abs(mem.frame.height - c.frame.height) > 1;
  if (resized && c.now - mem.since < CARD_SETTLE) return undefined;
  return mem.at;
}

/**
 * What the layer does with a spot from cardSpot. `mem` is the
 * memory after this placement. With `hold`, the card stays where it is
 * beside its frame: the page scrolls and the card's side has had no room
 * for less than CARD_HOLD. `wait` says when to place it again. After that,
 * the card goes to the new spot, and stays on that side while the page
 * scrolls. When the scroll rests, the spot it opened on comes first again.
 */
export function nextCardMemory(
  mem: CardMemory | null,
  at: CardSpot,
  c: CardNow,
): { mem: CardMemory; hold: boolean; wait: number } {
  const frame = { width: c.frame.width, height: c.frame.height };
  const own = mem && mem.run === c.run && mem.take === c.take ? mem : null;
  const moved = { hold: false, wait: 0 };
  if (!own) return { mem: { run: c.run, take: c.take, at, cur: at, since: c.now, lost: 0, frame }, ...moved };
  const kept = keptSpot(own, c);
  // While the card settles, or when it opened where it covers the least, the new spot is the one it keeps.
  if (!kept) return { mem: { ...own, at, cur: at, lost: 0, frame }, ...moved };
  if (at.side !== kept.side && c.scrolling) {
    const lost = own.lost || c.now;
    if (c.now - lost < CARD_HOLD) return { mem: { ...own, lost, frame }, hold: true, wait: lost + CARD_HOLD - c.now };
  }
  return { mem: { ...own, cur: at, lost: 0, frame }, ...moved };
}
