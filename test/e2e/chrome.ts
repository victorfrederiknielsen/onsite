// Finds a Chrome or Chromium on this machine for the e2e tests. The tests
// skip when it returns null. Set CHROME_PATH to pick one.

import { existsSync } from "node:fs";

const candidates = [
  process.env.CHROME_PATH,
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/Applications/Chromium.app/Contents/MacOS/Chromium",
  "/usr/bin/google-chrome",
  "/usr/bin/google-chrome-stable",
  "/usr/bin/chromium",
  "/usr/bin/chromium-browser",
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
];

export function findChrome(): string | null {
  for (const c of candidates) if (c && existsSync(c)) return c;
  return null;
}
