// @vitest-environment happy-dom
// Finding an element again by its stamp (T-033), only in the same list (T-041), and the "mostly on screen" rule.
import { beforeEach, describe, expect, it } from "vitest";
import { foundAgain, keepSpot, listSpot, mostlyOnScreen, otherItem, SPOTS_MAX } from "./layer.ts";

const STAMP = "src/KpiCard.tsx:17:5";
const card = (n: number) => `<a class="kpi" data-onsite-src="${STAMP}">Card ${n}</a>`;
const cards = (...ns: number[]) => {
  document.querySelector("main")!.innerHTML = ns.map(card).join("");
};
const kpi = (i: number) => document.querySelectorAll(".kpi")[i]!;

describe("foundAgain", () => {
  beforeEach(() => {
    document.body.innerHTML = "<main></main>";
    cards(1, 2, 3);
  });

  it("finds the element in the place of one that React replaced: same stamp, same place", () => {
    const old = kpi(1);
    const spot = listSpot(old, null)!;
    expect(spot).toMatchObject({ stamp: STAMP, place: 1, count: 3, words: ["Card 1", "Card 2", "Card 3"] });
    // React puts a new element in place of the card: a div with the same stamp.
    const next = document.createElement("div");
    next.setAttribute("data-onsite-src", STAMP);
    next.textContent = "Card 2";
    old.replaceWith(next);
    expect(foundAgain(spot, null)).toBe(next);
  });

  it("finds it when a write changed its own words, while the items on both sides are the same", () => {
    const spot = listSpot(kpi(1), null)!;
    cards(1, 9, 3);
    expect(foundAgain(spot, null)).toBe(kpi(1));
  });

  it("stays gone in a shorter or longer list, and is found when the same list is back", () => {
    const spot = listSpot(kpi(2), null)!;
    cards(1);
    expect(foundAgain(spot, null)).toBeNull();
    cards(1, 2, 3, 4);
    expect(foundAgain(spot, null)).toBeNull();
    cards(1, 2, 3);
    expect(foundAgain(spot, null)).toBe(kpi(2));
  });

  it("stays gone in another list with as many items, such as the next page", () => {
    const spot = listSpot(kpi(1), null)!;
    cards(4, 5, 6);
    expect(foundAgain(spot, null)).toBeNull();
    // Its own item at its place, with other neighbours: it is the same item.
    cards(7, 2, 8);
    expect(foundAgain(spot, null)).toBe(kpi(1));
  });

  it("names an item by its row, so two badges with the same word tell their rows apart", () => {
    const row = (who: string, status: string) =>
      `<tr><td>${who}</td><td><span data-onsite-src="src/Badge.tsx:3:5">${status}</span></td></tr>`;
    document.body.innerHTML = `<table><tbody>${row("Okafor", "Paid")}${row("Harbor", "Paid")}${row("Fjord", "Paid")}</tbody></table>`;
    const spot = listSpot(document.querySelectorAll("span")[1]!, null)!;
    expect(spot.words).toEqual(["OkaforPaid", "HarborPaid", "FjordPaid"]);
    document.querySelector("tbody")!.innerHTML = row("Lumen", "Paid") + row("Quarry", "Paid") + row("Tide", "Paid");
    expect(foundAgain(spot, null)).toBeNull();
  });

  it("never finds an element that another selection has", () => {
    const spot = listSpot(kpi(0), null)!;
    cards(1, 2, 3);
    expect(foundAgain(spot, null, new Set([kpi(0)]))).toBeNull();
    expect(foundAgain(spot, null)).toBe(kpi(0));
  });

  it("finds the one element with a stamp on its own, whatever its words", () => {
    document.querySelector("main")!.innerHTML = `<h1 data-onsite-src="src/Page.tsx:4:7">Hello</h1>`;
    const spot = listSpot(document.querySelector("h1")!, null)!;
    expect(spot).toMatchObject({ place: 0, count: 1, words: ["", "Hello", ""] });
    document.querySelector("main")!.innerHTML = `<h1 data-onsite-src="src/Page.tsx:4:7">Hi there</h1>`;
    expect(foundAgain(spot, null)).toBe(document.querySelector("h1"));
    document.querySelector("main")!.innerHTML = "";
    expect(foundAgain(spot, null)).toBeNull();
  });

  it("has no spot for an element with no stamp or off the page", () => {
    const el = document.createElement("div");
    expect(listSpot(el, null)).toBeNull();
    const gone = kpi(0);
    gone.remove();
    expect(listSpot(gone, null)).toBeNull();
  });

  it("never finds an element inside the overlay's host", () => {
    const spot = listSpot(kpi(0), null)!;
    const host = document.createElement("div");
    host.innerHTML = [1, 2, 3].map(card).join("");
    document.querySelector("main")!.replaceChildren(host);
    expect(foundAgain(spot, host)).toBeNull();
  });
});

describe("a selection's spots (T-046)", () => {
  beforeEach(() => {
    document.body.innerHTML = "<main></main>";
    cards(1, 2, 3, 4);
  });

  it("keeps one spot for each length of the list, newest first, so a filter keeps the spot in the full list", () => {
    const full = listSpot(kpi(2), null)!;
    // A filter narrows the list: the selected card stays, the others go.
    kpi(3).remove();
    kpi(0).remove();
    const narrow = listSpot(kpi(1), null)!;
    const spots = keepSpot([full], narrow);
    expect(spots.map((s) => s.count)).toEqual([2, 4]);
    // The filter takes the card away, then clears: the full list's spot finds it.
    cards();
    expect(foundAgain(spots, null)).toBeNull();
    cards(1, 2, 3, 4);
    expect(foundAgain(spots, null)).toBe(kpi(2));
    // A later spot for a length replaces the older one; a new stamp starts over.
    expect(keepSpot(spots, listSpot(kpi(2), null)!).map((s) => s.count)).toEqual([4, 2]);
    expect(keepSpot(spots, { ...full, stamp: "src/Other.tsx:1:1" })).toHaveLength(1);
    let many = spots;
    for (let n = 10; n < 20; n++) many = keepSpot(many, { ...full, count: n });
    expect(many).toHaveLength(SPOTS_MAX);
  });

  it("names the item of a list of one by the depth of its item in a longer list", () => {
    const row = (who: string) => `<tr><td>${who}</td><td><b data-onsite-src="src/Badge.tsx:3:5">Paid</b></td></tr>`;
    document.body.innerHTML = `<input value="search"><table><tbody>${row("Okafor")}${row("Harbor")}</tbody></table>`;
    const full = listSpot(document.querySelectorAll("b")[0]!, null)!;
    expect(full).toMatchObject({ words: ["", "OkaforPaid", "HarborPaid"], depth: 2 });
    document.querySelectorAll("tr")[1]!.remove();
    const b = document.querySelector("b")!;
    // With no neighbour, the box would climb to the whole page: the depth keeps it at the row.
    expect(listSpot(b, null, full.depth)!.words).toEqual(["", "OkaforPaid", ""]);
    expect(listSpot(b, null)!.words[1]).toBe("Paid");
    expect(otherItem(full, listSpot(b, null, full.depth)!)).toBe(false);
  });

  it("finds a list item in a list of one only by its own words", () => {
    const full = listSpot(kpi(2), null)!;
    cards(3);
    const one = listSpot(kpi(0), null)!;
    expect(one.words).toEqual(["", "Card 3", ""]);
    const spots = keepSpot([full], one);
    cards(4);
    expect(foundAgain(spots, null)).toBeNull();
    cards(3);
    expect(foundAgain(spots, null)).toBe(kpi(0));
  });

  it("tells an element that shows another item: its own words and both sides changed; digits do not count", () => {
    const items = (...words: string[]) => {
      document.querySelector("main")!.innerHTML = words
        .map((w) => `<a class="kpi" data-onsite-src="${STAMP}">${w}</a>`)
        .join("");
    };
    const at = (i: number, ...words: string[]) => {
      items(...words);
      return listSpot(kpi(i), null)!;
    };
    const was = at(1, "Ada", "Bo", "Cy", "Di");
    // The next page of a list keyed by index.
    expect(otherItem(was, at(1, "Eve", "Fay", "Gus", "Hal"))).toBe(true);
    // A write to its own words, or an item added beside it: the same item.
    expect(otherItem(was, at(1, "Ada", "Bob", "Cy", "Di"))).toBe(false);
    expect(otherItem(was, at(1, "Zed", "Bo", "Cy", "Di"))).toBe(false);
    // An element at another place was moved by a list keyed by its item: the same item, whatever its words.
    expect(otherItem(was, at(2, "Eve", "Fay", "Gus", "Hal"))).toBe(false);
    // The ends tell nothing: at the top of the list, its own words and the next item decide.
    expect(otherItem(at(0, "Ada", "Bo"), at(0, "Eve", "Fay"))).toBe(true);
    // A clock in each item changes only digits; so do items told apart only by a number.
    expect(otherItem(at(1, "A 3s", "B 3s", "C 3s"), at(1, "A 14s", "B 14s", "C 14s"))).toBe(false);
    expect(otherItem(at(1, "Card 1", "Card 2", "Card 3"), at(1, "Card 4", "Card 5", "Card 6"))).toBe(false);
  });
});

describe("mostlyOnScreen", () => {
  const v = { w: 1000, h: 800 };

  it("is true while at least half of the box is inside the viewport", () => {
    expect(mostlyOnScreen({ left: 100, top: 100, width: 200, height: 200 }, v)).toBe(true);
    expect(mostlyOnScreen({ left: 100, top: -100, width: 200, height: 200 }, v)).toBe(true);
    expect(mostlyOnScreen({ left: 100, top: -101, width: 200, height: 200 }, v)).toBe(false);
    expect(mostlyOnScreen({ left: 100, top: 700, width: 200, height: 200 }, v)).toBe(true);
    expect(mostlyOnScreen({ left: 900, top: 100, width: 200, height: 200 }, v)).toBe(true);
    expect(mostlyOnScreen({ left: 901, top: 100, width: 200, height: 200 }, v)).toBe(false);
  });

  it("counts both directions: a box half off the top and half off the side is mostly off", () => {
    expect(mostlyOnScreen({ left: -100, top: -100, width: 200, height: 200 }, v)).toBe(false);
  });

  it("is false for a box with no size", () => {
    expect(mostlyOnScreen({ left: 10, top: 10, width: 0, height: 40 }, v)).toBe(false);
  });
});
