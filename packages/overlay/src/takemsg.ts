// The take messages of an ask's chat: each take that a run makes is a
// message in that run's turn, where the reply is. While the run works, its
// planned takes show at once, as "Being written" or "Waits its turn"; when
// a take is ready, the same message fills in. The message of the take that
// the page shows says "Showing" and holds the take's note and its options;
// another take has Show. This file also holds the words of a run's steps
// when they fold into one line. Every text of the agent goes in as text,
// never as HTML.

import type { OptionValue, OptionView, RunId, StepView, TakeView } from "@onsite/core";
import { h, svg } from "./dom.ts";
import { type FrameAsk, isReady } from "./frames.ts";
import { ICONS } from "./icons.ts";
import { plural, stepText, takeName } from "./words.ts";

/** A value as a take's options show it: a choice's label, or a range's number with its unit, such as "320 ms". */
export function optionText(o: OptionView, v: OptionValue): string {
  if (o.kind === "choice") return o.values.find((x) => x.value === v)?.label ?? String(v);
  if (o.unit === "") return String(v);
  return o.unit === "%" ? `${v}%` : `${v} ${o.unit}`;
}

/** An option that the person moved off its default, with its value. */
export interface Moved {
  option: OptionView;
  value: OptionValue;
}

/**
 * The ask of a refine with moved options: "Refine take 2.", then each
 * moved option with its value, then the person's words. Empty when there
 * is neither a moved option nor a word.
 */
export function refineText(no: number, moved: Moved[], words: string): string {
  const said = words.trim();
  if (moved.length === 0 && said === "") return "";
  const chips = moved.map((m) => `${m.option.label}: ${optionText(m.option, m.value)}`).join(", ");
  return [`Refine take ${no}.`, chips ? `${chips}.` : "", said].filter(Boolean).join(" ");
}

/** A point of a take's note: `**bold**` spans as strong elements, the rest as text. Never HTML. */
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

/**
 * What decides a take's options block, apart from the options' values:
 * the block is built again only when this changes. So a slider that the
 * person drags survives a state update.
 */
export function optionsKey(t: TakeView): string {
  return JSON.stringify([t.id, (t.options ?? []).map(({ value: _v, ...o }) => o)]);
}

/**
 * The state of a take message. wait and writing: the run has not noted
 * the take yet. ready: it can show, keep or skip. kept, skipped, aside:
 * the person, or a later keep, acted on it.
 */
export type TakeMsgState = "wait" | "writing" | "ready" | "kept" | "skipped" | "aside";

/** One take message in a run's turn. */
export interface TakeMsg {
  /** The take's number within its ask. */
  no: number;
  /** The run's take, once the run wrote into it. */
  take?: TakeView;
  state: TakeMsgState;
  /** The take's title: its note's title, else its concept, else "". Untrusted text. */
  title: string;
  /** What the run does now, while it writes this take, such as "Writing Header.tsx · 4 kB". */
  step: string;
  /** The page shows this take, and it is ready. */
  shown: boolean;
  /** The take has more than one version: the message says which one it is. */
  versioned: boolean;
  /** A newer version of the take exists. */
  older: boolean;
}

/**
 * The take messages of a run, by take number: each take that the run
 * made, and while it works, each take that it plans (frames.ts, TakeTab.run).
 */
export function runTakes(
  run: RunId,
  f: FrameAsk | undefined,
  takes: readonly TakeView[],
  running: readonly RunId[],
): TakeMsg[] {
  const mine = takes.filter((t) => t.of === run);
  const live = running.includes(run);
  const nos = new Set(mine.map((t) => t.no));
  if (live) for (const tab of f?.tabs ?? []) if (tab.run === run) nos.add(tab.no);
  return [...nos]
    .sort((a, b) => a - b)
    .map((no): TakeMsg => {
      const t = mine.find((x) => x.no === no);
      const tab = f?.tabs.find((x) => x.no === no);
      const line = t ? takes.filter((x) => x.line === t.line) : [];
      let state: TakeMsgState;
      if (t && t.state !== "open") state = t.state;
      else if (t && isReady(t, running)) state = "ready";
      else state = tab?.state === "writing" || tab?.busy ? "writing" : "wait";
      return {
        no,
        ...(t ? { take: t } : {}),
        state,
        title: t?.card?.title ?? t?.label ?? tab?.label ?? "",
        step: state === "writing" ? (tab?.step ?? "") : "",
        // A take shows on the page from its first write; its message says so once it is ready.
        shown: Boolean(t && t.id === f?.shown && state === "ready"),
        versioned: line.length > 1,
        older: Boolean(t && line.some((x) => x.version > t.version)),
      };
    });
}

/**
 * The take that a run refines, by its number: the run made a version
 * after the first, or, while it works, it writes the next version of a
 * ready take. 0 for a run that makes new takes.
 */
export function refinedNo(run: RunId, f: FrameAsk | undefined, takes: readonly TakeView[]): number {
  const made = takes.find((t) => t.of === run && t.version > 1);
  if (made) return made.no;
  const busy = f?.tabs.find((t) => t.run === run && t.busy);
  return busy?.no ?? 0;
}

/** What a take message asks the overlay to do. */
export interface TakeMsgActions {
  show(take: TakeView): void;
  /** Opens or folds the note of a take that does not show. */
  toggle(take: TakeView): void;
}

/** The words of a take message's state, when it has no Show button. */
const STATE_WORDS: Record<Exclude<TakeMsgState, "ready">, string> = {
  wait: "Waits its turn",
  writing: "Being written",
  kept: "Kept",
  skipped: "Skipped",
  aside: "Set aside",
};

/**
 * A take message: the number in a badge, the title, the version when the
 * take has more than one, and the state. The take that the page shows
 * says "Showing" and is open: its why line, its points and a slot for its
 * options (the overlay fills it). Another ready take has Show, and its
 * title opens or folds its note; folded, the newest version shows its why
 * line in one line. A planned take says "Being written", with what the run
 * does now under it, or "Waits its turn". The key is the run's and the
 * take's number, so a planned take's message fills in where it is.
 */
export function renderTakeMsg(
  run: RunId,
  m: TakeMsg,
  o: { open: boolean; busy: boolean; options: boolean },
  act: TakeMsgActions,
): HTMLElement {
  const t = m.take;
  const ready = m.state === "ready" && t !== undefined;
  const open = ready && (m.shown || o.open);
  const title = m.title || takeName(m.no);
  const why = t?.card?.why ?? t?.note ?? "";
  const name = [takeName(m.no), m.versioned && t ? `version ${t.version}` : "", m.shown ? "showing" : ""]
    .filter(Boolean)
    .join(", ");
  const head = h(
    "div",
    { class: "tmhead" },
    h("span", { class: "tmno", "aria-hidden": "true" }, String(m.no)),
    // The title of a ready take that does not show opens or folds its note.
    ready && !m.shown
      ? h(
          "button",
          {
            class: "tmtitle",
            type: "button",
            "aria-expanded": String(open),
            title: open ? "Fold the note" : "Open the note",
            "data-key": "title",
            "data-take-open": "",
            on: { click: () => act.toggle(t) },
          },
          title,
        )
      : h("strong", { class: "tmtitle", "data-key": "title" }, title),
    m.versioned && t ? h("span", { class: "tmver", "data-key": "ver" }, `v${t.version}`) : null,
    m.shown
      ? h("span", { class: "tmshow", "data-key": "state", "data-showing": "" }, svg(ICONS.show), "Showing")
      : ready
        ? h(
            "button",
            {
              class: "tmbtn",
              type: "button",
              "aria-label": `Show ${takeName(m.no).toLowerCase()}${m.versioned ? ` v${t.version}` : ""}`,
              "aria-disabled": o.busy ? "true" : null,
              "data-key": "state",
              "data-show-take": t.id,
              on: { click: () => !o.busy && act.show(t) },
            },
            "Show",
          )
        : m.state === "ready"
          ? null
          : h(
              "span",
              { class: `tmstate ${m.state}`, "data-key": "state" },
              m.state === "writing" ? h("span", { class: "spin", "aria-hidden": "true" }) : null,
              STATE_WORDS[m.state],
            ),
  );
  const body: Array<HTMLElement | null> = [];
  if (m.state === "writing" && m.step) body.push(h("span", { class: "tmstep mono", "data-key": "step" }, m.step));
  if (ready && !open && why && !m.older)
    body.push(h("span", { class: "tmsum one", "data-key": "sum", title: why }, why));
  if (open) {
    if (why) body.push(h("p", { class: "tmsum", "data-key": "why" }, why));
    const points = t.card?.points ?? [];
    if (points.length)
      body.push(
        h(
          "ul",
          { class: "tmpoints", "data-key": "points" },
          points.map((p) => h("li", null, boldText(p))),
        ),
      );
    // The options block lasts across renders (overlay.ts): the slot keeps it.
    if (m.shown && o.options)
      body.push(h("div", { class: "tmopts", "data-slot": "", "data-options-slot": t.id, "data-key": `opts-${t.id}` }));
  }
  return h(
    "article",
    {
      class: ["tmsg", m.state, m.shown ? "on" : "", open ? "open" : ""].filter(Boolean).join(" "),
      "aria-label": `${name}${title !== takeName(m.no) ? `: ${title}` : ""}`,
      "data-key": `tm:${run}:${m.no}`,
      "data-take-msg": String(m.no),
      ...(t ? { "data-take": t.id } : {}),
    },
    head,
    body,
  );
}

/** A take's options block in its message: it lasts across renders, so a slider that the person drags stays under the pointer. */
export interface OptionsBlock {
  key: string;
  take: TakeView;
  el: HTMLElement;
  /** Shows the take's option values now. */
  sync(take: TakeView): void;
  /** The options that the person moved off their default, with their values. */
  moved(): Moved[];
}

/**
 * The options of a take: a choice as small buttons, a range as a slider
 * with its value. A moved option shows its value in the accent colour. A
 * move asks Onsite to rewrite the value in the take's file, and the page
 * updates by HMR; `changed` says that the moved options changed.
 */
export function optionsBlock(
  take: TakeView,
  act: { setOption(take: TakeView, option: string, value: OptionValue): Promise<boolean> },
  changed: () => void,
): OptionsBlock {
  let current = take;
  /** The values that the person set here and Onsite has not answered yet. */
  const pending = new Map<string, OptionValue>();
  /** The value of each option as the block shows it. */
  const shown = new Map<string, OptionValue>();
  /** The range that the person drags now: a state update does not move it. */
  let dragging = "";
  const options = take.options ?? [];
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
        changed();
      });
      // The value goes to Onsite when the person lets go, or on each key press.
      range.addEventListener("change", () => {
        dragging = "";
        void move(o, Number(range.value));
      });
      const row = h("div", { class: "op", "data-op": o.id }, h("label", { for: id }, o.label), range, out);
      return { o, row, show };
    }
    const buttons = o.values.map((v) =>
      h(
        "button",
        {
          type: "button",
          "aria-pressed": String(v.value === o.value),
          "data-option": o.id,
          "data-value": v.value,
          on: { click: () => void move(o, v.value) },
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
    return { o, row, show };
  });

  /** Shows a value at once, and asks Onsite to write it. */
  async function move(o: OptionView, v: OptionValue) {
    shown.set(o.id, v);
    rows.find((r) => r.o.id === o.id)?.show(v);
    changed();
    if (v === current.options?.find((x) => x.id === o.id)?.value) return;
    pending.set(o.id, v);
    const ok = await act.setOption(current, o.id, v);
    if (pending.get(o.id) === v) pending.delete(o.id);
    // A refused move shows the take's value again.
    if (!ok) sync(current);
  }

  function sync(t: TakeView) {
    current = t;
    for (const r of rows) {
      const now = t.options?.find((x) => x.id === r.o.id)?.value ?? r.o.value;
      const want = pending.get(r.o.id);
      if (want !== undefined && want === now) pending.delete(r.o.id);
      const v = pending.get(r.o.id) ?? now;
      shown.set(r.o.id, v);
      r.show(v);
    }
  }

  const el = h(
    "div",
    { class: "opts", "data-take": take.id },
    h("h4", null, "Options"),
    rows.map((r) => r.row),
  );
  sync(take);
  return {
    key: optionsKey(take),
    get take() {
      return current;
    },
    el,
    sync,
    moved,
  };
}

/** A tool step that folds into the run's one line: a read, a list or a write. A look stays visible. */
const folds = (s: StepView) => s.tool !== "page_look";

/**
 * The one line that a working run's tool steps fold into: the first step
 * and how many more, such as "Read CLAUDE.md and 4 more". "" with no tool step.
 */
export function foldLine(steps: readonly StepView[], manyTakes: boolean): string {
  const tools = steps.filter(folds);
  const first = tools[0];
  if (!first) return "";
  const text = stepText(first, manyTakes);
  return tools.length > 1 ? `${text} and ${tools.length - 1} more` : text;
}

/**
 * The one line that a finished run's whole activity folds into, such as
 * "Looked at the page, read 5 files, wrote 2 takes". A run that made no
 * take but wrote files says how many files it edited.
 */
export function activityLine(steps: readonly StepView[], takesMade: number): string {
  const looks = steps.filter((s) => s.tool === "page_look").length;
  const reads = new Set(steps.filter((s) => s.tool === "src_read").map((s) => s.path)).size;
  const lists = steps.filter((s) => s.tool === "src_list").length;
  const writes = new Set(steps.filter((s) => s.tool === "src_write" || s.tool === "src_edit").map((s) => s.path)).size;
  const parts = [
    looks ? "looked at the page" : "",
    reads ? `read ${plural(reads, "file")}` : "",
    lists ? `listed ${plural(lists, "folder")}` : "",
    takesMade ? `wrote ${plural(takesMade, "take")}` : writes ? `edited ${plural(writes, "file")}` : "",
  ].filter(Boolean);
  const line = parts.join(", ");
  return line ? line.charAt(0).toUpperCase() + line.slice(1) : "";
}
