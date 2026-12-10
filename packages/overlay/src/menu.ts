// The menu on the Onsite button. A right-click on the dock, the
// "⋯" button beside it, or the "⋯" in the panel's header opens it. It holds
// Changes, Export, Side by side (or Back to the page in the side-by-side
// page), "Show the original everywhere" while a take shows,
// Skills, Presets, Settings and Hide icon. Skills, Presets and Settings
// open as sections inside the same card, with a way back.
//
// The menu keeps its own element across the overlay's renders, so focus,
// scroll and typed text survive the server's state events. It draws again
// only when the menu's own state or data change.

import type {
  DesignBase,
  DockAnchor,
  FrameLabels,
  FrameMotion,
  FrameOutline,
  InfoResponse,
  MotionPref,
  Preset,
  SchemePref,
  ShowChanges,
  SkillInfo,
  WorkingLogo,
} from "@onsite/core";
import { DESIGN_BASE_NAMES, DESIGN_BASES, MAX_RUNNING, MAX_TAKES } from "@onsite/core";
import { SPLIT_ICON } from "./deck.ts";
import { ANCHORS } from "./dock.ts";
import { altKey, h, isTyping, svg } from "./dom.ts";
import { showingOf } from "./frames.ts";
import { ICONS, mark } from "./icons.ts";
import type { Overlay } from "./overlay.ts";
import { changeCount } from "./views.ts";
import { plural } from "./words.ts";

export type MenuView = "root" | "skills" | "presets" | "settings";

/** The models the Settings section offers, besides the plugin's default. */
export const MODELS: readonly string[] = ["claude-haiku-4-5", "claude-sonnet-5-5", "claude-opus-5-5"];

/** The menu's width when the viewport has room, in pixels. */
export const MENU_W = 340;

/** Keys that are no action alone: one of them while Export waits does not drop it. */
const MODIFIERS: readonly string[] = ["Shift", "Control", "Alt", "Meta", "CapsLock"];

/** A preset that the person makes or edits. `id` is unset for a new one. */
interface Draft {
  id?: string;
  name: string;
  message: string;
  /** Unset: the default number of takes. */
  count?: number;
}

const SECTION_TITLE: Record<Exclude<MenuView, "root">, string> = {
  skills: "Skills",
  presets: "Presets",
  settings: "Settings",
};

const ANCHOR_NAME: Record<DockAnchor, string> = {
  "top-left": "Top left",
  "top-center": "Top middle",
  "top-right": "Top right",
  "bottom-left": "Bottom left",
  "bottom-center": "Bottom middle",
  "bottom-right": "Bottom right",
};

export class SettingsMenu {
  /** The menu's card. It stays in the overlay's UI layer and is hidden while the menu is closed. */
  readonly el: HTMLElement;
  open = false;
  view: MenuView = "root";
  info: InfoResponse | null = null;
  skills: SkillInfo[] | null = null;
  presets: Preset[] | null = null;
  /** The data that did not load, by section. */
  failed = new Set<"info" | "skills" | "presets">();
  draft: Draft | null = null;
  /** The project preset whose Delete button asks once more. */
  confirmDelete = "";
  private confirmTimer = 0;
  /** While Export waits for its prompt (openTab): drops the Export, because the person moved on. */
  private moveOn: (() => void) | null = null;

  constructor(private readonly o: Overlay) {
    this.el = h("div", { class: "smenu", hidden: true, "data-menu": "" });
  }

  /** Opens the menu at its root and loads its data. An open panel stays open: the menu opens over it. */
  show() {
    this.o.setTip(false);
    this.open = true;
    this.view = "root";
    this.draft = null;
    this.confirmDelete = "";
    this.el.hidden = false;
    this.el.classList.add("opening");
    this.expanded();
    this.draw();
    this.o.place();
    this.focusFirst();
    void this.load();
  }

  /** Closes the menu. With `toDock`, the focus goes back to the dock, or to the open panel's ⋯ button. */
  close(toDock = false) {
    if (!this.open) return;
    this.open = false;
    this.draft = null;
    this.el.hidden = true;
    this.el.replaceChildren();
    clearTimeout(this.confirmTimer);
    this.expanded();
    if (toDock) this.o.focusDock();
  }

  /** The ⋯ buttons say whether the menu is open. No render opens or closes the menu, so it sets them itself. */
  private expanded() {
    for (const b of this.o.uiRoot.querySelectorAll("[data-menu-button]"))
      b.setAttribute("aria-expanded", String(this.open));
  }

  toggle() {
    if (this.open) this.close(true);
    else this.show();
  }

  /** Reads the menu's data from the server. Each part that fails says so in its section. */
  async load() {
    const c = this.o.client;
    const [info, skills, presets, changes] = await Promise.allSettled([
      c.call("GET info", {}),
      c.call("GET skills", {}),
      c.call("GET presets", {}),
      c.call("GET changes", {}),
    ]);
    // The Changes item counts the changes; the panel loads them only while it is open.
    if (changes.status === "fulfilled") this.o.changes = changes.value;
    this.failed.clear();
    if (info.status === "fulfilled") this.info = info.value;
    else this.failed.add("info");
    if (skills.status === "fulfilled") this.skills = skills.value.skills;
    else this.failed.add("skills");
    if (presets.status === "fulfilled") this.presets = presets.value.presets;
    else this.failed.add("presets");
    if (this.open) this.draw();
  }

  /** Opens a section, or goes back to the root, and puts the focus on its first control. */
  go(view: MenuView) {
    const from = this.view;
    this.view = view;
    this.draft = null;
    this.confirmDelete = "";
    this.draw();
    if (view === "root" && from !== "root") this.focus(`[data-mkey="item:${from}"]`);
    else this.focusFirst();
  }

  // ─── Drawing ─────────────────────────────────────────────────────────

  /** Draws the card again from the menu's state. The focused control keeps the focus. */
  draw() {
    if (!this.open) return;
    this.readDraft();
    const active = this.o.uiRoot.activeElement;
    const key = active && this.el.contains(active) ? active.getAttribute("data-mkey") : null;
    const body = this.el.querySelector<HTMLElement>(".sbody");
    const scroll = body?.scrollTop ?? 0;
    const sameView = this.el.dataset.view === this.view;
    this.el.dataset.view = this.view;
    this.el.setAttribute("role", this.view === "root" ? "menu" : "dialog");
    this.el.setAttribute("aria-label", this.view === "root" ? "Onsite menu" : SECTION_TITLE[this.view]);
    this.el.replaceChildren(...(this.view === "root" ? this.root() : this.section(this.view)));
    if (sameView) {
      const next = this.el.querySelector<HTMLElement>(".sbody");
      if (next) next.scrollTop = scroll;
    }
    if (key) this.focus(`[data-mkey="${CSS.escape(key)}"]`);
    // The pop-in plays once, on open.
    setTimeout(() => this.el.classList.remove("opening"), 200);
  }

  private root(): HTMLElement[] {
    const on = this.skills?.filter((s) => s.enabled).length;
    const presets = this.presets?.length;
    const item = (
      key: string,
      icon: string,
      label: string,
      opts: { hint?: string; sub?: boolean; click: () => void },
    ) =>
      h(
        "button",
        {
          class: "mitem",
          type: "button",
          role: "menuitem",
          "aria-haspopup": opts.sub ? "dialog" : null,
          "data-mnav": "",
          "data-mkey": `item:${key}`,
          ...(opts.sub ? { "data-sub": key } : {}),
          on: { click: opts.click },
        },
        svg(icon),
        h("span", { class: "grow" }, label),
        opts.hint ? h("span", { class: "mhint" }, opts.hint) : null,
        opts.sub ? svg(ICONS.next) : null,
      );
    const hidden = this.o.hidden;
    const everywhere = this.o.everywhere();
    return [
      h(
        "div",
        { class: "mbrand", "aria-hidden": "true" },
        svg(mark(14, 3.2)),
        h("span", null, "onsite"),
        this.info ? h("span", { class: "mhint" }, `v${this.info.version}`) : null,
      ),
      h(
        "div",
        { class: "mlist" },
        // The count that the panel's Changes tab showed before the quiet panel.
        item("changes", ICONS.alt, "Changes", {
          hint: changeCount(this.o) ? String(changeCount(this.o)) : "",
          click: () => void this.openTab("changes"),
        }),
        item("export", ICONS.export, "Export", { click: () => void this.openTab("export") }),
        // The app in a frame with the chat beside it (studio.ts); in it, back to the normal page.
        item("studio", SPLIT_ICON, this.o.docked ? "Back to the page" : "Side by side", {
          click: () => this.o.sideBySide(),
        }),
        // One press shows the original for every ask; the next press shows their takes again.
        everywhere
          ? item(
              "original",
              everywhere === "original" ? ICONS.original : ICONS.undo,
              everywhere === "original" ? "Show the original everywhere" : "Show the takes again",
              { hint: this.everywhereHint(everywhere), click: () => void this.toggleEverywhere() },
            )
          : null,
        h("div", { class: "msep", role: "separator" }),
        item("skills", ICONS.skills, "Skills", {
          sub: true,
          hint: on === undefined ? "" : `${on} on`,
          click: () => this.go("skills"),
        }),
        item("presets", ICONS.preset, "Presets", {
          sub: true,
          hint: presets === undefined ? "" : String(presets),
          click: () => this.go("presets"),
        }),
        item("settings", ICONS.settings, "Settings", { sub: true, click: () => this.go("settings") }),
        h("div", { class: "msep", role: "separator" }),
        // Hides every part of Onsite to see the page; not the setting under it, which hides only the icon.
        item("hide-all", ICONS.hide, "Hide Onsite", {
          hint: `${altKey()}H`,
          click: () => {
            this.close();
            this.o.toggleHideAll();
          },
        }),
        item("hide", hidden ? ICONS.show : ICONS.hide, hidden ? "Show icon" : "Hide icon", {
          hint: hidden ? "" : `2× ${altKey()} opens`,
          click: () => {
            this.close();
            void this.o.setHidden(!hidden);
          },
        }),
      ),
    ];
  }

  /** How many asks a press of "Show the original everywhere" or "Show the takes again" switches. */
  private everywhereHint(now: "original" | "back"): string {
    const o = this.o;
    const ids = now === "original" ? showingOf(o.thread) : (o.beforeOriginal?.showing ?? []);
    const runs = new Set(ids.map((id) => o.thread.takes.find((t) => t.id === id)?.of ?? id));
    return plural(runs.size, "ask");
  }

  /** Shows the original for every ask, or their takes again. The menu stays open, so one more press undoes it. */
  async toggleEverywhere() {
    await this.o.toggleEverywhere();
    this.draw();
  }

  /**
   * Opens the panel on Changes or Export, with the panel's entrance and at
   * the view's final height: the view is set before the panel
   * opens, and the export's prompt loads first. A key or a click while the
   * prompt loads means the person moved on: Export does not open.
   */
  private async openTab(tab: "changes" | "export") {
    this.close();
    if (tab === "export") {
      let moved = false;
      const stop = () => {
        moved = true;
      };
      const key = (e: KeyboardEvent) => {
        if (!MODIFIERS.includes(e.key)) stop();
      };
      addEventListener("keydown", key, true);
      addEventListener("pointerdown", stop, true);
      this.moveOn = stop;
      try {
        await this.o.prepareExport();
      } finally {
        removeEventListener("keydown", key, true);
        removeEventListener("pointerdown", stop, true);
        if (this.moveOn === stop) this.moveOn = null;
      }
      if (moved) return;
    }
    this.o.setTab(tab);
    this.o.setOpen(true);
  }

  private section(view: Exclude<MenuView, "root">): HTMLElement[] {
    const head = h(
      "div",
      { class: "mhead" },
      h(
        "button",
        {
          class: "btn ghost icon",
          type: "button",
          "aria-label": "Back to the menu",
          "data-mnav": "",
          "data-mkey": "back",
          on: { click: () => this.go("root") },
        },
        svg(ICONS.back),
      ),
      h("h2", null, SECTION_TITLE[view]),
    );
    const body = h("div", { class: "sbody scroll" });
    if (view === "skills") body.append(...this.skillsView());
    else if (view === "presets") body.append(...this.presetsView());
    else body.append(...this.settingsView());
    return [head, body];
  }

  // ─── Skills ──────────────────────────────────────────────────────────

  private skillsView(): HTMLElement[] {
    if (!this.skills) return [this.waiting("skills")];
    const intro = h(
      "p",
      { class: "mnote" },
      "The agent sees the name and description of each skill that is on, and reads it when your ask matches. Onsite never runs a skill's scripts.",
    );
    if (this.skills.length === 0) {
      return [
        intro,
        h(
          "p",
          { class: "mnote" },
          "No skills found. Add a folder with a SKILL.md to .claude/skills/ in your project, or to ~/.claude/skills/.",
        ),
      ];
    }
    const group = (source: SkillInfo["source"], title: string, where: string) => {
      const list = this.skills!.filter((s) => s.source === source);
      if (!list.length) return null;
      return h(
        "section",
        { class: "mgroup" },
        h("h3", null, title, h("span", { class: "mhint" }, where)),
        list.map((s) => this.skillRow(s)),
      );
    };
    return [
      intro,
      ...[
        group("project", "This project", ".claude/skills"),
        group("user", "Your own", "~/.claude/skills · off by default"),
      ].filter((x): x is HTMLElement => x !== null),
    ];
  }

  private skillRow(s: SkillInfo): HTMLElement {
    const id = `os-skill-${s.id.replace(/[^A-Za-z0-9_-]/g, "-")}`;
    return h(
      "div",
      { class: "mrow" },
      h(
        "div",
        { class: "grow" },
        h("div", { class: "mname mono", id }, s.name),
        h("div", { class: "mdesc", title: s.path }, s.description),
      ),
      h(
        "button",
        {
          class: "switch",
          type: "button",
          role: "switch",
          "aria-checked": String(s.enabled),
          "aria-labelledby": id,
          "data-mnav": "",
          "data-mkey": `skill:${s.id}`,
          on: { click: () => void this.toggleSkill(s) },
        },
        h("span", { class: "knob", "aria-hidden": "true" }),
      ),
    );
  }

  async toggleSkill(s: SkillInfo) {
    const want = !s.enabled;
    s.enabled = want;
    this.draw();
    try {
      await this.o.savePrefs({ skills: { [s.id]: want } });
    } catch (e) {
      s.enabled = !want;
      this.draw();
      this.o.showToast(`Could not change the skill: ${(e as Error).message}`);
    }
  }

  // ─── Presets ─────────────────────────────────────────────────────────

  private presetsView(): HTMLElement[] {
    if (!this.presets) return [this.waiting("presets")];
    if (this.draft) return [this.presetForm(this.draft)];
    const n = this.o.pins.length;
    const intro = h(
      "p",
      { class: "mnote" },
      n
        ? `A preset runs as an ask on the ${plural(n, "selected element")}.`
        : `A preset runs as an ask. Select elements first (${altKey()}-click) to aim it.`,
    );
    const builtin = this.presets.filter((p) => p.source === "builtin");
    const mine = this.presets.filter((p) => p.source === "project");
    return [
      intro,
      h(
        "section",
        { class: "mgroup" },
        h("h3", null, "Onsite"),
        builtin.map((p) => this.presetRow(p)),
      ),
      h(
        "section",
        { class: "mgroup" },
        h("h3", null, "This project", h("span", { class: "mhint" }, ".onsite/presets.json")),
        mine.length ? mine.map((p) => this.presetRow(p)) : h("p", { class: "mnote" }, "None yet."),
        h(
          "button",
          {
            class: "btn",
            type: "button",
            "data-mnav": "",
            "data-mkey": "preset:new",
            on: { click: () => this.edit({ name: "", message: "" }) },
          },
          svg(ICONS.plus),
          "New preset",
        ),
      ),
    ];
  }

  private presetRow(p: Preset): HTMLElement {
    const takes = p.count ?? this.o.takes;
    const run = h(
      "button",
      {
        class: "mrun",
        type: "button",
        title: p.message,
        "data-mnav": "",
        "data-mkey": `preset:${p.id}`,
        on: { click: () => void this.runPreset(p) },
      },
      h("span", { class: "mname" }, p.name, h("span", { class: "mhint" }, plural(takes, "take"))),
      h("span", { class: "mdesc" }, p.message),
    );
    if (p.source !== "project") return h("div", { class: "mrow" }, run);
    const asking = this.confirmDelete === p.id;
    return h(
      "div",
      { class: "mrow" },
      run,
      h(
        "button",
        {
          class: "btn ghost icon",
          type: "button",
          "aria-label": `Edit ${p.name}`,
          title: "Edit",
          "data-mkey": `edit:${p.id}`,
          on: {
            click: () =>
              this.edit({ id: p.id, name: p.name, message: p.message, ...(p.count ? { count: p.count } : {}) }),
          },
        },
        svg(ICONS.edit),
      ),
      h(
        "button",
        {
          class: `btn ghost${asking ? " danger" : " icon"}`,
          type: "button",
          "aria-label": asking ? `Delete ${p.name}: press again to delete` : `Delete ${p.name}`,
          title: asking ? "Press again to delete" : "Delete",
          "data-mkey": `delete:${p.id}`,
          on: { click: () => void this.deletePreset(p) },
        },
        asking ? "Delete?" : svg(ICONS.trash),
      ),
    );
  }

  private presetForm(d: Draft): HTMLElement {
    const takes = (n: number | undefined, label: string) =>
      h(
        "button",
        {
          type: "button",
          "aria-pressed": String(d.count === n),
          "data-mkey": `count:${n ?? "default"}`,
          on: {
            click: () => {
              d.count = n;
              this.draw();
            },
          },
        },
        label,
      );
    return h(
      "form",
      {
        class: "mform",
        "aria-label": d.id ? "Edit the preset" : "New preset",
        on: {
          submit: (e) => {
            e.preventDefault();
            void this.savePreset();
          },
        },
      },
      h(
        "label",
        null,
        h("span", null, "Name"),
        h("input", { type: "text", name: "name", maxlength: 60, required: true, value: d.name, "data-mkey": "f:name" }),
      ),
      h(
        "label",
        null,
        h("span", null, "Ask"),
        h(
          "textarea",
          { name: "message", rows: 4, maxlength: 4000, required: true, "data-mkey": "f:message" },
          d.message,
        ),
      ),
      h(
        "div",
        { class: "mfield" },
        h("span", null, "Takes"),
        h(
          "div",
          { class: "seg small", role: "group", "aria-label": "Takes" },
          takes(undefined, `Default (${this.o.takes})`),
          Array.from({ length: MAX_TAKES }, (_, i) => takes(i + 1, String(i + 1))),
        ),
      ),
      h(
        "div",
        { class: "buttons" },
        h("span", { class: "grow" }),
        h(
          "button",
          { class: "btn ghost", type: "button", "data-mkey": "f:cancel", on: { click: () => this.edit(null) } },
          "Cancel",
        ),
        h("button", { class: "btn primary", type: "submit", "data-mkey": "f:save" }, d.id ? "Save" : "Add preset"),
      ),
    );
  }

  /** Copies what the person typed in the preset form into the draft, so a new draw keeps it. */
  private readDraft() {
    const form = this.el.querySelector<HTMLFormElement>(".mform");
    if (!form || !this.draft) return;
    this.draft.name = (form.elements.namedItem("name") as HTMLInputElement | null)?.value ?? this.draft.name;
    this.draft.message =
      (form.elements.namedItem("message") as HTMLTextAreaElement | null)?.value ?? this.draft.message;
  }

  edit(d: Draft | null) {
    // Without the old form, the draw does not copy its text into the new draft.
    this.el.querySelector(".mform")?.remove();
    this.draft = d;
    this.confirmDelete = "";
    this.draw();
    if (d) this.focus('[data-mkey="f:name"]');
    else this.focusFirst();
  }

  async savePreset() {
    this.readDraft();
    const d = this.draft;
    if (!d) return;
    try {
      const saved = await this.o.client.call("POST preset", {
        ...(d.id ? { id: d.id } : {}),
        name: d.name,
        message: d.message,
        ...(d.count ? { count: d.count } : {}),
      });
      const list = this.presets ?? [];
      const i = list.findIndex((p) => p.id === saved.id);
      this.presets = i >= 0 ? list.map((p) => (p.id === saved.id ? saved : p)) : [...list, saved];
      this.draft = null;
      this.draw();
      this.focus(`[data-mkey="preset:${CSS.escape(saved.id)}"]`);
    } catch (e) {
      this.o.showToast((e as Error).message);
    }
  }

  async deletePreset(p: Preset) {
    if (this.confirmDelete !== p.id) {
      this.confirmDelete = p.id;
      this.draw();
      clearTimeout(this.confirmTimer);
      this.confirmTimer = window.setTimeout(() => {
        if (this.confirmDelete !== p.id) return;
        this.confirmDelete = "";
        this.draw();
      }, 4000);
      return;
    }
    this.confirmDelete = "";
    try {
      await this.o.client.call("POST delete-preset", { id: p.id });
      this.presets = (this.presets ?? []).filter((x) => x.id !== p.id);
      this.draw();
      this.focus('[data-mkey="preset:new"]');
      this.o.showToast(`Deleted the preset ${p.name}`);
    } catch (e) {
      this.draw();
      this.o.showToast((e as Error).message);
    }
  }

  async runPreset(p: Preset) {
    if (this.o.wouldQueue()) {
      this.o.showToast("A change is running. Wait for it, or stop it.");
      return;
    }
    this.close();
    this.o.setOpen(true);
    await this.o.ask(p.message, p.count ?? this.o.takes);
  }

  // ─── Settings ────────────────────────────────────────────────────────

  private settingsView(): HTMLElement[] {
    const o = this.o;
    const info = this.info;
    const plugin = info?.pluginModel ? `Plugin default · ${info.pluginModel}` : "Plugin default";
    const select = h(
      "select",
      {
        id: "os-model",
        "data-mkey": "set:model",
        on: { change: (e) => void this.setModel((e.target as HTMLSelectElement).value) },
      },
      h("option", { value: "" }, plugin),
      MODELS.map((m) => h("option", { value: m }, m)),
    );
    // A model the prefs hold that the list does not offer still shows as chosen.
    if (o.model && !MODELS.includes(o.model)) select.append(h("option", { value: o.model }, o.model));
    select.value = o.model ?? "";
    const base = h(
      "select",
      {
        id: "os-design-base",
        "data-mkey": "set:design-base",
        on: { change: (e) => void this.setDesignBase((e.target as HTMLSelectElement).value) },
      },
      h("option", { value: "" }, "Off"),
      DESIGN_BASES.map((b) => h("option", { value: b }, DESIGN_BASE_NAMES[b])),
    );
    base.value = o.designBase ?? "";
    const baseNote = o.designBase
      ? `New asks follow ${DESIGN_BASE_NAMES[o.designBase]}. Your words and the app's brand colours and fonts still win. Onsite adds no packages.`
      : "Gives new asks a known look: spacing, type, states and icons. Off follows the app's own look.";
    const seg = <T extends string | number>(label: string, now: T, items: Array<[T, string]>, pick: (v: T) => void) =>
      h(
        "div",
        { class: "seg small", role: "group", "aria-label": label },
        items.map(([v, text]) =>
          h(
            "button",
            {
              type: "button",
              "aria-pressed": String(now === v),
              "data-key": String(v),
              "data-mkey": `set:${label}:${v}`,
              on: { click: () => pick(v) },
            },
            text,
          ),
        ),
      );
    const row = (label: string, control: HTMLElement, note?: string | null, forId?: string) =>
      h(
        "div",
        { class: "mset" },
        forId ? h("label", { for: forId }, label) : h("span", null, label),
        control,
        note ? h("p", { class: "mhint" }, note) : null,
      );
    const grid = h(
      "div",
      { class: "anchors", role: "group", "aria-label": "Dock position" },
      ANCHORS.map((a) =>
        h(
          "button",
          {
            type: "button",
            "aria-pressed": String(o.saved === a),
            "aria-label": ANCHOR_NAME[a],
            title: ANCHOR_NAME[a],
            "data-mkey": `set:dock:${a}`,
            on: {
              click: () => {
                o.moveDock(a);
                this.draw();
              },
            },
          },
          h("span", { class: "dot", "aria-hidden": "true" }),
        ),
      ),
    );
    const now = info ? `Next runs use ${info.model || "the Agent SDK's default"}.` : null;
    return [
      row("Model", select, this.failed.has("info") ? "Could not read the current model." : now, "os-model"),
      row("Design base", base, baseNote, "os-design-base"),
      row(
        "Default takes",
        seg(
          "Default takes",
          o.takes,
          [1, 2, 3].map((n) => [n, String(n)] as [number, string]),
          (n) => void this.setTakes(n),
        ),
        "How many takes the composer asks for, until you change it.",
      ),
      row(
        "Runs at once",
        seg(
          "Runs at once",
          o.runsAtOnce,
          Array.from({ length: MAX_RUNNING }, (_, i) => [i + 1, String(i + 1)] as [number, string]),
          (n) => void this.setRunsAtOnce(n),
        ),
        "How many asks the agent works on at the same time. More asks wait in the queue.",
      ),
      row(
        "Show changes",
        seg<ShowChanges>(
          "Show changes",
          o.showChanges,
          [
            ["live", "As they're written"],
            ["end", "When the run ends"],
          ],
          (v) => void this.setShowChanges(v),
        ),
        "As they're written updates the page after each edit. When the run ends updates it once: no half-done code, and the page's effects run once.",
      ),
      row(
        "Scheme",
        seg<SchemePref>(
          "Scheme",
          o.pref,
          [
            ["auto", "Auto"],
            ["light", "Light"],
            ["dark", "Dark"],
          ],
          (v) => {
            void o.setScheme(v);
            this.draw();
          },
        ),
        "Auto follows the page under the icon.",
      ),
      row("Dock position", grid, "Or drag the icon, or press Shift and an arrow key."),
      row(
        "Working animation",
        seg<WorkingLogo>(
          "Working animation",
          o.working,
          [
            ["hops", "Corner hops"],
            ["relay", "Relay"],
            ["pulse", "Pulse"],
          ],
          (v) => {
            void o.setWorking(v);
            this.draw();
          },
        ),
        "How the icon moves while the agent works. With reduced motion, the dot pulses.",
      ),
      row(
        "Frame animation",
        seg<FrameMotion>(
          "Frame animation",
          o.framePrefs.motion,
          [
            ["icon", "Same as icon"],
            ["off", "Off"],
          ],
          (v) => {
            void o.setFramePrefs({ motion: v });
            this.draw();
          },
        ),
        "How a frame's corners move while the agent works on it.",
      ),
      row(
        "Frame outline",
        seg<FrameOutline>(
          "Frame outline",
          o.framePrefs.outline,
          [
            ["corners", "Corners"],
            ["line", "Line"],
            ["none", "None"],
          ],
          (v) => {
            void o.setFramePrefs({ outline: v });
            this.draw();
          },
        ),
        "What marks the elements that an ask works on.",
      ),
      row(
        "Frame labels",
        seg<FrameLabels>(
          "Frame labels",
          o.framePrefs.labels,
          [
            ["hover", "On hover"],
            ["always", "Always"],
            ["off", "Off"],
          ],
          (v) => {
            void o.setFramePrefs({ labels: v });
            this.draw();
          },
        ),
        "On hover shows an ask's label while the pointer is on its frame, and while its chat is open.",
      ),
      row(
        "Motion",
        seg<MotionPref>(
          "Motion",
          o.motion,
          [
            ["system", "System"],
            ["full", "Full"],
            ["reduce", "Reduced"],
          ],
          (v) => {
            void o.setMotionPref(v);
            this.draw();
          },
        ),
        "System follows your computer's reduced motion setting. Reduced turns off the slides and glides of Onsite.",
      ),
      h(
        "dl",
        { class: "minfo" },
        h("dt", null, "Version"),
        h("dd", { class: "mono" }, info?.version ?? "…"),
        h("dt", null, "Source folders"),
        h("dd", { class: "mono" }, info ? info.src.join(", ") : "…"),
      ),
    ];
  }

  async setModel(model: string) {
    try {
      await this.o.savePrefs({ model: model || null });
      this.info = await this.o.client.call("GET info", {});
    } catch (e) {
      this.o.showToast(`Could not change the model: ${(e as Error).message}`);
    }
    this.draw();
  }

  /** Saves the design base for new asks. "" is Off. */
  async setDesignBase(value: string) {
    const b = (DESIGN_BASES as readonly string[]).includes(value) ? (value as DesignBase) : null;
    try {
      await this.o.savePrefs({ designBase: b });
    } catch (e) {
      this.o.showToast(`Could not change the design base: ${(e as Error).message}`);
    }
    this.draw();
  }

  async setTakes(n: number) {
    try {
      await this.o.savePrefs({ takes: n });
      this.o.setCount(n);
    } catch (e) {
      this.o.showToast(`Could not change the default takes: ${(e as Error).message}`);
    }
    this.draw();
  }

  /** Saves how many runs work at once. More runs start the asks that wait at once; fewer stop none. */
  async setRunsAtOnce(n: number) {
    try {
      await this.o.savePrefs({ runsAtOnce: n });
    } catch (e) {
      this.o.showToast(`Could not change the runs at once: ${(e as Error).message}`);
    }
    this.draw();
    this.o.render();
  }

  /** Saves when a run's take shows in the page. */
  async setShowChanges(v: ShowChanges) {
    try {
      await this.o.savePrefs({ showChanges: v });
    } catch (e) {
      this.o.showToast(`Could not change when changes show: ${(e as Error).message}`);
    }
    this.draw();
  }

  // ─── Shared ──────────────────────────────────────────────────────────

  private waiting(what: "skills" | "presets"): HTMLElement {
    return h(
      "p",
      { class: "mnote" },
      this.failed.has(what) ? `Could not read the ${what}. Close the menu and open it again.` : "Reading…",
    );
  }

  private focus(sel: string) {
    this.el.querySelector<HTMLElement>(sel)?.focus({ preventScroll: true });
  }

  private focusFirst() {
    this.el.querySelector<HTMLElement>("[data-mnav]")?.focus({ preventScroll: true });
  }

  /**
   * A key press while the menu is open: Up and Down move between its
   * controls, Right opens a section, Left goes back, Escape goes back or
   * closes. Returns true when it used the key.
   */
  key(e: KeyboardEvent): boolean {
    // Escape while Export waits for its prompt drops the Export, and does nothing more (openTab).
    if (e.key === "Escape" && this.moveOn) {
      this.moveOn();
      return true;
    }
    if (!this.open) return false;
    const target = e.composedPath()[0];
    const typing = target instanceof Element && isTyping(target);
    if (e.key === "Escape") {
      if (this.draft) this.edit(null);
      else if (this.view !== "root") this.go("root");
      else this.close(true);
      return true;
    }
    if (typing) return false;
    const inMenu = target instanceof Node && this.el.contains(target);
    if (!inMenu) return false;
    const nav = [...this.el.querySelectorAll<HTMLElement>("[data-mnav]")];
    const i = nav.indexOf(target as HTMLElement);
    const move = (to: number) => nav[(to + nav.length) % nav.length]?.focus({ preventScroll: true });
    if (e.key === "ArrowDown") move(i + 1);
    else if (e.key === "ArrowUp") move(i < 0 ? nav.length - 1 : i - 1);
    else if (e.key === "Home") move(0);
    else if (e.key === "End") move(nav.length - 1);
    else if (e.key === "ArrowRight" && target instanceof HTMLElement && target.dataset.sub)
      this.go(target.dataset.sub as MenuView);
    else if (e.key === "ArrowLeft" && this.view !== "root") this.go("root");
    else return false;
    return true;
  }
}
