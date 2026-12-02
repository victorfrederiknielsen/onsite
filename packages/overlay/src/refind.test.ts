// @vitest-environment happy-dom
// Finding an element again by its stamp, and the "mostly on screen" rule (T-033).
import { beforeEach, describe, expect, it } from "vitest";
import { foundAgain, mostlyOnScreen, stampPlace } from "./layer.ts";

const card = (n: number) => `<a class="kpi" data-onsite-src="src/KpiCard.tsx:17:5">Card ${n}</a>`;

describe("foundAgain", () => {
  beforeEach(() => {
    document.body.innerHTML = `<main>${[1, 2, 3].map(card).join("")}</main>`;
  });

  it("finds the element in the place of one that React replaced: same stamp, same place", () => {
    const old = document.querySelectorAll(".kpi")[1]!;
    const place = stampPlace(old, null);
    expect(place).toBe(1);
    // React puts a new element in place of the card: a div with the same stamp.
    const next = document.createElement("div");
    next.setAttribute("data-onsite-src", "src/KpiCard.tsx:17:5");
    old.replaceWith(next);
    expect(foundAgain(old, place, null)).toBe(next);
  });

  it("takes the first element with the stamp when the list is shorter, and null when none is left", () => {
    const old = document.querySelectorAll(".kpi")[2]!;
    const place = stampPlace(old, null);
    document.querySelector("main")!.innerHTML = card(1);
    expect(foundAgain(old, place, null)).toBe(document.querySelector(".kpi"));
    document.querySelector("main")!.innerHTML = "";
    expect(foundAgain(old, place, null)).toBeNull();
  });

  it("finds nothing for an element with no stamp", () => {
    const el = document.createElement("div");
    expect(stampPlace(el, null)).toBe(0);
    expect(foundAgain(el, 0, null)).toBeNull();
  });

  it("never finds an element inside the overlay's host", () => {
    const old = document.querySelector(".kpi")!;
    const host = document.createElement("div");
    host.innerHTML = card(9);
    document.querySelector("main")!.replaceChildren(host);
    expect(foundAgain(old, 0, host)).toBeNull();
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
