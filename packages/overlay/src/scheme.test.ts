// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { detectScheme, luminance, parseColor, type SchemeEnv, watchScheme } from "./scheme.ts";

const env = (): SchemeEnv => ({ doc: document, point: () => ({ x: innerWidth - 48, y: innerHeight - 48 }) });

/** Makes matchMedia answer prefers-color-scheme: dark as given. */
function system(dark: boolean) {
  vi.stubGlobal("matchMedia", (q: string) => ({
    matches: q.includes("dark") ? dark : false,
    media: q,
    addEventListener() {},
    removeEventListener() {},
  }));
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

beforeEach(() => {
  document.head.innerHTML = "";
  document.body.removeAttribute("class");
  document.body.removeAttribute("style");
  document.documentElement.removeAttribute("style");
  document.body.innerHTML = "<main><p>Page</p></main>";
});
afterEach(() => vi.unstubAllGlobals());

describe("parseColor and luminance", () => {
  it("reads the colour forms that getComputedStyle returns", () => {
    expect(parseColor("rgb(12, 15, 30)")).toEqual({ r: 12, g: 15, b: 30, a: 1 });
    expect(parseColor("rgba(0, 0, 0, 0)")?.a).toBe(0);
    expect(parseColor("#f4f5f7")).toEqual({ r: 244, g: 245, b: 247, a: 1 });
    expect(parseColor("transparent")?.a).toBe(0);
    expect(parseColor("color(srgb 1 1 1)")).toEqual({ r: 255, g: 255, b: 255, a: 1 });
    expect(luminance(parseColor("oklch(0.2 0.02 260)")!)).toBeLessThan(0.1);
    expect(luminance(parseColor("oklch(0.97 0 0)")!)).toBeGreaterThan(0.8);
    expect(parseColor("var(--x)")).toBeNull();
  });
});

describe("detectScheme", () => {
  it("finds a dark page", () => {
    system(false);
    document.body.style.backgroundColor = "#0c0f1e";
    expect(detectScheme(env())).toBe("dark");
  });

  it("finds a light page", () => {
    system(true);
    document.body.style.backgroundColor = "rgb(244, 245, 247)";
    expect(detectScheme(env())).toBe("light");
  });

  it("walks up past transparent elements to html", () => {
    system(false);
    document.documentElement.style.backgroundColor = "#17181b";
    document.body.style.backgroundColor = "rgba(0, 0, 0, 0)";
    expect(detectScheme(env())).toBe("dark");
  });

  it("takes the body's background below the body's box", () => {
    system(false);
    document.body.style.backgroundColor = "#0c0f1e";
    // The dock sits below the content: the only element under it is html.
    const e = { ...env(), doc: Object.assign(document, { elementsFromPoint: () => [document.documentElement] }) };
    expect(detectScheme(e)).toBe("dark");
    delete (document as { elementsFromPoint?: unknown }).elementsFromPoint;
  });

  it("follows prefers-color-scheme on a page with no background", () => {
    system(true);
    expect(detectScheme(env())).toBe("dark");
    system(false);
    expect(detectScheme(env())).toBe("light");
  });

  it("follows the app's theme switch", async () => {
    system(false);
    document.head.innerHTML =
      "<style>body { background-color: #f4f5f7 } body.dark { background-color: #0c0f1e }</style>";
    const seen: string[] = [];
    const w = watchScheme(env(), (s) => seen.push(s));
    expect(w.scheme).toBe("light");
    document.body.classList.add("dark");
    await wait(10);
    expect(seen).toEqual(["dark"]);
    expect(w.scheme).toBe("dark");
    document.body.classList.remove("dark");
    await wait(10);
    expect(seen).toEqual(["dark", "light"]);
    w.stop();
  });

  it("reads again on a route change", async () => {
    system(false);
    document.head.innerHTML = '<style id="s">body { background-color: #ffffff }</style>';
    const seen: string[] = [];
    const w = watchScheme(env(), (s) => seen.push(s));
    // The new route paints a dark page without touching an attribute of html or body.
    document.getElementById("s")!.textContent = "body { background-color: #0c0f1e }";
    await wait(10);
    expect(seen).toEqual([]);
    history.pushState(null, "", "/dark");
    await wait(10);
    expect(seen).toEqual(["dark"]);
    w.stop();
  });
});
