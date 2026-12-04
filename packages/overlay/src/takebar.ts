// The take bar: one row under the header of an ask's chat, in the panel
// and in the side-by-side page alike. It is the one place for a take's
// controls: Original, the takes as tabs, the version with its list, Skip
// and Keep. It shows once a take of the ask is ready. The chat's header
// holds the run's time, or the queue's place and Cancel, next to the
// ask's title (headTime). Every text of the agent goes in as text, never
// as HTML.

import type { RunId, TakeId, TakeView } from "@onsite/core";
import { altKey, h, svg } from "./dom.ts";
import { chosenTab, type FrameAsk, isReady, type TakeTab } from "./frames.ts";
import { ICONS } from "./icons.ts";
import { clock, fileNames, keepTip, queuedTag, skipTip, tagTip, takeName } from "./words.ts";

/** What the take bar of an ask shows now: the ask's frame, and what the overlay chose in it. */
export interface TakeBarView {
  f: FrameAsk;
  /** The tab that the bar stands for (frames.ts, chosenTab). */
  tab: TakeTab | undefined;
  /** The ask shows the original: the code on disk. */
  original: boolean;
  /** A take of the ask is ready: Original works from then on. */
  ready: boolean;
  /** A take was ready once: also after the person skipped the only ready take, Original stays pressed. */
  begun: boolean;
  /** How long the run that works has taken, such as "0:42"; else the place of the run that waits, such as "Queued · next"; else "". */
  time: string;
  /** The take that the ask shows, once it is ready: what Keep, Skip and Enter act on. */
  act: TakeView | undefined;
  /** The version that the bar stands for. */
  version: TakeView | undefined;
  /** The open versions of the tab's take, oldest first. */
  versions: TakeView[];
  /** The message that made a version: "" for the first take. Untrusted text. */
  made(t: TakeView): string;
  /** A newer ask's take holds a file of this take. */
  cover: { text: string; title: string } | null;
  /** The overlay waits for the server: the controls do nothing. */
  busy: boolean;
  /** The list of versions is open. */
  list: boolean;
}

/** What the take bar asks the overlay to do. */
export interface TakeActions {
  /** Shows a take for its ask. */
  show(take: TakeId): void;
  /** Shows the original for the ask, or its chosen take again. */
  toggleOriginal(ask: RunId): void;
  keep(take: TakeView): void;
  skip(take: TakeView): void;
  /** Asks again, on the code on disk, for a stale take. */
  again(take: TakeView): void;
  /** Opens or closes the list of versions. */
  toggleVersions(open?: boolean): void;
  /** Cancels a run that waits in the queue. */
  cancel(run: RunId): void;
}

/**
 * What the take bar shows for an ask's frame. The bar stands for the
 * chosen tab's take. Keep and Skip act on the take that the ask shows,
 * once it is ready.
 */
export function takeBarView(
  f: FrameAsk,
  o: {
    picked?: TakeId;
    running: readonly RunId[];
    made: (t: TakeView) => string;
    cover: (t: TakeView) => { text: string; title: string } | null;
    busy: boolean;
    list: boolean;
    now?: number;
  },
): TakeBarView {
  const tab = chosenTab(f, o.picked);
  const ready = f.tabs.some((t) => t.state === "ready");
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
  return {
    f,
    tab,
    original: !f.shown,
    ready,
    begun: ready || f.tabs.some((t) => t.why === "skipped"),
    time,
    act,
    version: act ?? tab?.take,
    versions: tab?.versions ?? [],
    made: o.made,
    cover: act ? o.cover(act) : null,
    busy: o.busy,
    list: o.list,
  };
}

/** ⌥O on a Mac, Alt+O elsewhere: the key of Original outside the take bar. */
const originalKey = () => (altKey() === "⌥" ? "⌥O" : "Alt+O");

/**
 * The take bar under the chat's header, while a take of the ask was ready
 * once; else null. Its keys work while the focus is in it (barKey).
 */
export function renderTakeBar(v: TakeBarView | undefined, act: TakeActions): HTMLElement | null {
  if (!v?.begun) return null;
  return h(
    "div",
    {
      class: "tbar",
      role: "toolbar",
      "aria-label": `The takes of ${v.f.title}`,
      "aria-busy": v.busy ? "true" : null,
      "data-key": `tbar-${v.f.ask}`,
      "data-takebar": v.f.ask,
      ...(v.version ? { "data-take": v.version.id } : {}),
    },
    takeControls(v, act),
  );
}

/** The list of the take's versions under the take bar, while it is open; else null. */
export function renderVersionList(v: TakeBarView | undefined, act: TakeActions): HTMLElement | null {
  if (!v?.begun || !v.list || v.versions.length < 2) return null;
  return h(
    "div",
    { class: "tvlist", role: "listbox", "aria-label": "Versions", "data-key": "versions" },
    versionItems(v, act),
  );
}

/**
 * The take's controls: Original as an icon, the takes as tabs while the
 * ask has more than one, the empty space, the version and its list, a thin
 * divider, then Skip and Keep as icons. Each control has a key, so a draw
 * keeps it and its focus.
 */
export function takeControls(v: TakeBarView, act: TakeActions): Node[] {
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
        [`data-${kind}`]: "",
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
            "data-again": "",
            on: { click: () => !busy && act.again(stale) },
          },
          "Ask again",
        )
      : null,
    version,
    h("span", { class: "tsep", "aria-hidden": "true", "data-key": "sep" }),
    icon("skip"),
    icon("keep"),
  ].filter((x): x is HTMLElement => x !== null);
}

/**
 * What the chat's header shows next to the ask's title: the time of the
 * run that works, such as "0:42"; or the place of the run that waits and
 * Cancel. Stop stays in the composer.
 */
export function headTime(v: TakeBarView | undefined, act: Pick<TakeActions, "cancel">): Node[] {
  if (!v?.time) return [];
  const f = v.f;
  const time = h(
    "span",
    { class: `htime${f.running ? " mono" : ""}`, "data-key": "time", "data-head-time": "", role: "timer" },
    v.time,
  );
  if (f.running || !f.queuedRun) return [time];
  const run = f.queuedRun;
  return [
    time,
    h(
      "button",
      {
        class: "link hcancel",
        type: "button",
        "aria-label": `Cancel ${f.title}. It has not started.`,
        title: "Cancel: it has not started",
        "data-key": "hcancel",
        "data-head-cancel": "",
        on: { click: () => act.cancel(run) },
      },
      "Cancel",
    ),
  ];
}

/**
 * The list of a take's versions, newest first: the version number, the
 * version's card title, the message that made it or "The first take",
 * and a check on the version that the bar stands for. Picking one shows
 * it by hot reload.
 */
export function versionItems(v: TakeBarView, act: TakeActions): Node[] {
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

/**
 * A key press in the take bar or its list of versions: ←/→ switch takes,
 * ↑/↓ step versions, O shows the original or goes back, Enter keeps the
 * shown take once it is ready. Enter on a button does what that button
 * does. Returns true when it used the key.
 */
export function barKey(v: TakeBarView, act: TakeActions, e: KeyboardEvent): boolean {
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
    // By node type, not `instanceof`: docked, the target comes from the studio's document.
    const target = e.composedPath()[0] as Node | undefined;
    const el = target?.nodeType === Node.ELEMENT_NODE ? (target as Element) : null;
    if (el?.matches("button:not([data-keep]), [role=option]")) return false;
    if (v.act && !v.busy) act.keep(v.act);
    return true;
  }
  return false;
}
