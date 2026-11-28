// A light layout check of Ledgerly's pages in a real Chrome: each page
// renders its heading and has no horizontal scroll at 1280 px and at 390 px,
// in the light and the dark theme.

import type { Browser } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type App, chrome, launch, startApp } from "./harness.ts";

/** Each route and the start of the heading it shows. */
const pages: [string, string][] = [
  ["/dashboard", "Good afternoon, Noor"],
  ["/invoices?status=overdue", "Invoices"],
  ["/invoices/INV-2044", "INV-2044 Overdue"],
  ["/customers", "Customers"],
  ["/customers/c4", "Okafor Legal LLP"],
  ["/customers/c4/activity", "Okafor Legal LLP"],
  ["/customers/c9/invoices", "Quarry Lane Books"],
  ["/projects/p2", "Patient portal"],
  ["/projects/p2?task=T-101", "Patient portal"],
  ["/projects/new", "New project"],
  ["/board", "Board"],
  ["/team", "Team"],
  ["/team/u6", "Mia Torres"],
  ["/reports", "Reports"],
  ["/reports?customer=c9", "Reports"],
  ["/settings/profile", "Settings"],
  ["/settings/billing", "Settings"],
  ["/settings/notifications", "Settings"],
  ["/settings/integrations", "Settings"],
  ["/pricing", "Plans for every size of studio"],
  ["/inbox", "Inbox"],
  ["/inbox/m1", "Inbox"],
  ["/search?q=okafor", "Search"],
  ["/search?q=zebra", "Search"],
];

describe.skipIf(!chrome)("Ledgerly's pages (real Chrome)", () => {
  let app: App;
  let browser: Browser;

  beforeAll(async () => {
    app = await startApp();
    browser = await launch();
  });
  afterAll(async () => {
    await browser?.close();
    await app?.close();
  });

  for (const theme of ["light", "dark"] as const) {
    for (const width of [1280, 390]) {
      it(`shows every page with no horizontal scroll at ${width} px, ${theme}`, async () => {
        const page = await browser.newPage({ viewport: { width, height: 860 } });
        await page.addInitScript((t) => localStorage.setItem("ledgerly-theme", t), theme);
        await page.goto(`${app.url}/#/dashboard`);
        await page.waitForSelector("h1");
        expect(await page.evaluate(() => document.documentElement.dataset.theme)).toBe(theme);
        const wide: string[] = [];
        for (const [path, heading] of pages) {
          await page.evaluate((p) => {
            location.hash = p;
          }, path);
          await page
            .waitForFunction((h) => document.querySelector("h1")?.textContent?.startsWith(h), heading, {
              timeout: 5000,
            })
            .catch(async () => {
              const shown = await page.evaluate(() => document.querySelector("h1")?.textContent);
              throw new Error(`${path} shows the heading "${shown}", not "${heading}"`);
            });
          const [scroll, client] = await page.evaluate(() => [
            document.documentElement.scrollWidth,
            document.documentElement.clientWidth,
          ]);
          if (scroll! > client!) wide.push(`${path}: ${scroll} > ${client}`);
        }
        expect(wide).toEqual([]);
        await page.close();
      });
    }
  }
});
