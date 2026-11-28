// @vitest-environment happy-dom
import { SNAPSHOT_TEXT_CAP } from "@onsite/core";
import { beforeEach, describe, expect, it } from "vitest";
import { byteLength, cutBytes } from "./cut.ts";
import { pageContext, selectionOf } from "./index.ts";
import { snapshot } from "./snapshot.ts";

const rows = (n: number) =>
  Array.from({ length: n }, (_, i) => `<tr><td>Track ${i + 1}</td><td>${i * 10}%</td></tr>`).join("");
const cards = (n: number) =>
  Array.from(
    { length: n },
    (_, i) => `<article class="card"><h3>Project ${i + 1}</h3><p>Budget ${i}</p><button>Open</button></article>`,
  ).join("");

let host: HTMLElement;

beforeEach(() => {
  document.title = "Tracks · Acme";
  document.body.innerHTML = `
    <header>
      <nav aria-label="Main"><a href="/tracks">Tracks</a><a href="/invites">Invites</a></nav>
    </header>
    <main>
      <h1>Tracks</h1>
      <button type="button">Create track</button>
      <input type="search" placeholder="Search tracks">
      <div role="group" aria-label="Status">
        <button>All 6</button><button>Published 3</button><button>Draft 2</button><button>Maintenance 1</button>
      </div>
      <table><thead><tr><th>Name</th><th>Completion</th></tr></thead><tbody>${rows(24)}</tbody></table>
      <section class="cards">${cards(12)}</section>
      <p style="display:none">Hidden secret text</p>
      <p hidden>Another hidden text</p>
    </main>`;
  host = document.createElement("onsite-overlay");
  host.textContent = "OVERLAY OWN TEXT";
  document.documentElement.append(host);
});

describe("snapshot", () => {
  it("takes the route, the title, the viewport and the scheme", () => {
    history.replaceState(null, "", "/tracks?status=all#top");
    const s = snapshot({ host, scheme: "dark" });
    expect(s.route).toBe("/tracks?status=all#top");
    expect(s.title).toBe("Tracks · Acme");
    expect(s.viewport).toEqual({ w: innerWidth, h: innerHeight });
    expect(s.scheme).toBe("dark");
  });

  it("outlines landmarks, headings, buttons, links and fields", () => {
    const s = snapshot({ host });
    expect(s.outline).toContain("header");
    expect(s.outline).toContain('nav "Main"');
    expect(s.outline).toContain("main");
    expect(s.outline).toContain("h1: Tracks");
    expect(s.outline).toContain("button: Create track");
    expect(s.outline).toContain("search field: Search tracks");
    expect(s.outline).toMatch(/links: 2 \("Tracks", "Invites"\)|link: Tracks/);
  });

  it("counts repeated items", () => {
    const s = snapshot({ host });
    expect(s.outline).toContain("table: 24 rows (Name · Completion)");
    expect(s.outline).toContain("repeated article.card: 12 items, the first:");
    expect(s.outline).toContain("h3: Project 1");
    expect(s.outline).not.toContain("Project 2");
    expect(s.outline).toContain('buttons: 4 ("All 6", "Published 3", "Draft 2", "Maintenance 1")');
  });

  it("holds the visible text and leaves out hidden text and the overlay", () => {
    const s = snapshot({ host });
    expect(s.text).toContain("Create track");
    expect(s.text).toContain("Track 24 · 230%");
    expect(s.text).toContain("Project 12");
    expect(s.text).not.toContain("Hidden secret text");
    expect(s.text).not.toContain("Another hidden text");
    expect(s.text).not.toContain("OVERLAY OWN TEXT");
    expect(s.outline).not.toContain("OVERLAY");
    expect(s.cut).toBe(false);
  });

  it("caps the text at SNAPSHOT_TEXT_CAP bytes", () => {
    const p = document.createElement("p");
    p.textContent = "ø word ".repeat(3000);
    document.querySelector("main")?.append(p);
    const s = snapshot({ host });
    expect(byteLength(s.text)).toBeLessThanOrEqual(SNAPSHOT_TEXT_CAP);
    expect(s.text.endsWith("�")).toBe(false);
    expect(s.cut).toBe(true);
  });
});

describe("cutBytes", () => {
  it("never splits a character", () => {
    expect(cutBytes("aøb", 2)).toEqual({ text: "a", cut: true });
    expect(cutBytes("aøb", 3)).toEqual({ text: "aø", cut: true });
    expect(cutBytes("abc", 3)).toEqual({ text: "abc", cut: false });
  });
});

describe("pageContext", () => {
  it("sends the snapshot with no selection", () => {
    const c = pageContext([], { host });
    expect(c.selection).toEqual([]);
    expect(c.page.outline).toContain("h1: Tracks");
  });

  it("describes a selected element without its stamps", () => {
    document.body.innerHTML = `<div data-onsite-src="src/Card.tsx:4:5" data-onsite-comp="Card" class="x"><b>Hi</b></div>`;
    const el = document.querySelector("div")!;
    const sel = selectionOf(el);
    expect(sel).toMatchObject({ src: "src/Card.tsx:4:5", comp: "Card", tag: "div", w: 0, h: 0 });
    expect(sel.html).toBe('<div class="x"><b>Hi</b></div>');
    expect(sel.props).toBeUndefined();
  });
});
