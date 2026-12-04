// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { askTitleFor, titleText } from "./title.ts";

const el = (html: string, sel = "[data-t]") => {
  document.body.innerHTML = html;
  return document.querySelector(sel)!;
};

describe("the title of a new ask", () => {
  it("is the element's accessible name", () => {
    expect(askTitleFor(el(`<button data-t>Save  invoice</button>`))).toBe("Save invoice");
    expect(askTitleFor(el(`<div data-t aria-label="Budget">€42</div>`))).toBe("Budget");
    expect(askTitleFor(el(`<span id="x">Revenue</span><div data-t aria-labelledby="x">1</div>`))).toBe("Revenue");
    expect(askTitleFor(el(`<img data-t alt="Team photo" src="">`))).toBe("Team photo");
  });

  it("is the nearest heading's text when the element has no name", () => {
    expect(askTitleFor(el(`<section data-t><h2>Monthly revenue</h2><p>…</p></section>`))).toBe("Monthly revenue");
    expect(askTitleFor(el(`<div><h3>Invoices</h3><table data-t></table></div>`))).toBe("Invoices");
  });

  it("is the component's name, else nothing", () => {
    expect(askTitleFor(el(`<div data-t data-onsite-comp="ProjectCard">€42,000</div>`))).toBe("ProjectCard");
    expect(askTitleFor(el(`<div data-t>€42,000</div>`))).toBe("");
    expect(askTitleFor(undefined)).toBe("");
  });

  it("is cut to 32 characters, on one line", () => {
    expect(titleText("A very long heading that goes on\nand on")).toBe("A very long heading that goes o…");
    expect(titleText("A very long heading that goes on\nand on")).toHaveLength(32);
  });
});
