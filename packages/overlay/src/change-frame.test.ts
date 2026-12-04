// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { changeFrame } from "./layer.ts";

describe("the element that frames an ask with no selection", () => {
  it("holds every element that the ask's takes change", () => {
    document.body.innerHTML = `<div id="app"><main id="page"><h1 id="title"></h1><section><table id="list"><thead id="head"></thead></table></section></main></div>`;
    const $ = (id: string) => document.getElementById(id)!;
    expect(changeFrame([$("head"), $("title")])).toBe($("page"));
    // The order of the changes does not move the frame.
    expect(changeFrame([$("title"), $("head")])).toBe($("page"));
  });

  it("is the element itself for one change", () => {
    document.body.innerHTML = `<div id="app"><p id="one"></p></div>`;
    expect(changeFrame([document.getElementById("one")!])).toBe(document.getElementById("one"));
  });

  it("holds the part of the page with the most changes when the parts share no element below body", () => {
    document.body.innerHTML = `<div id="app"><main><p id="a"></p><p id="b"></p></main></div><div id="portal"><p id="c"></p></div>`;
    const $ = (id: string) => document.getElementById(id)!;
    expect(changeFrame([$("c"), $("a"), $("b")])?.tagName).toBe("MAIN");
  });

  it("is null when nothing changed on the page", () => {
    expect(changeFrame([])).toBeNull();
  });
});
