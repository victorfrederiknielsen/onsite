// Components from a package (T-026) in a real Chrome. A fixture package in
// the copy's node_modules has two React components: one passes its props on
// to a custom element with a shadow root, as @lit/react's createComponent
// does; the other passes nothing on. An Alt-click inside each picks the
// expected element, and React logs no warning.

import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Browser, Page } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type App, chrome, HOST, launch, startApp } from "./harness.ts";

const pkg = `import { createElement } from "react";

class FxButton extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" }).innerHTML =
      '<button style="padding: 8px 24px; font: inherit">' + '<span class="label"><slot></slot></span></button>';
  }
}
if (!customElements.get("fx-button")) customElements.define("fx-button", FxButton);

/** Passes every prop on to the custom element. */
export function FxButtonReact(props) {
  return createElement("fx-button", props);
}

/** Passes only its children on. */
export function Plain({ children }) {
  return createElement("em", { className: "plain" }, children);
}
`;

const main = `import { createRoot } from "react-dom/client";
import { FxButtonReact as FxButton, Plain } from "fixture-ui";

createRoot(document.getElementById("root")!).render(
  <section className="lib" style={{ padding: 40 }}>
    <FxButton>Forwarded</FxButton>
    <p className="row">
      <Plain>Not forwarded</Plain>
    </p>
  </section>,
);
`;

describe.skipIf(!chrome)("components from a package (real Chrome, fake agent)", () => {
  let app: App;
  let browser: Browser;
  let page: Page;
  const logged: string[] = [];

  /** The pinned box's size and place, less its 4 px pad, next to the element's. */
  const pinnedOn = async (selector: string) => {
    const box = await page.locator(`${HOST} .box.pinned`).first().boundingBox();
    const el = await page.locator(selector).first().boundingBox();
    return {
      box: box && [box.x + 4, box.y + 4, box.width - 8, box.height - 8].map(Math.round),
      el: el && [el.x, el.y, el.width, el.height].map(Math.round),
    };
  };

  beforeAll(async () => {
    app = await startApp({
      prepare: (root) => {
        const dir = join(root, "node_modules", "fixture-ui");
        mkdirSync(dir, { recursive: true });
        writeFileSync(
          join(dir, "package.json"),
          JSON.stringify({ name: "fixture-ui", type: "module", main: "index.js" }),
        );
        writeFileSync(join(dir, "index.js"), pkg);
        writeFileSync(join(root, "src", "main.tsx"), main);
      },
    });
    browser = await launch();
    page = await browser.newPage({ viewport: { width: 1000, height: 700 } });
    page.on("console", (m) => {
      // The copy has no favicon: Chrome's request for it is not the app's.
      if ((m.type() === "error" || m.type() === "warning") && !m.location().url.endsWith("/favicon.ico"))
        logged.push(m.text());
    });
    page.on("pageerror", (e) => logged.push(e.message));
    await page.goto(app.url);
    await page.waitForSelector("fx-button");
    await page.locator(`${HOST} [data-dock]`).waitFor();
  });
  afterAll(async () => {
    await browser?.close();
    await app?.close();
  });

  it("stamps the usage site on the custom element that the component renders", async () => {
    expect(await page.getAttribute("fx-button", "data-onsite-src")).toBe("src/main.tsx:6:5");
    // The component that passes nothing on: its element has no stamp.
    expect(await page.getAttribute("em.plain", "data-onsite-src")).toBeNull();
  });

  it("selects the custom element on a click inside its shadow root", async () => {
    await page.locator("fx-button .label").click({ modifiers: ["Alt"] });
    await page.locator(`${HOST} [data-quick]`).waitFor();
    const { box, el } = await pinnedOn("fx-button");
    expect(box).toEqual(el);
    await page.keyboard.press("Escape");
    await expect.poll(() => page.locator(`${HOST} .box.pinned`).count()).toBe(0);
  });

  it("falls back to the nearest stamped element when the component passes nothing on", async () => {
    await page.locator("em.plain").click({ modifiers: ["Alt"] });
    await page.locator(`${HOST} [data-quick]`).waitFor();
    const { box, el } = await pinnedOn("p.row");
    expect(box).toEqual(el);
    await page.keyboard.press("Escape");
  });

  it("logs no error and no React warning", () => {
    expect(logged).toEqual([]);
  });
});
