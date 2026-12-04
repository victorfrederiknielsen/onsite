import { describe, expect, it } from "vitest";
import { findStudio, STUDIO_KEY, type StudioLink, studioUrl } from "./link.ts";

/** A stand-in for the studio's link: it owns one frame element. */
const linkFor = (frame: object): StudioLink =>
  ({
    win: {} as Window,
    column: {} as HTMLElement,
    owns: (f: Element) => f === frame,
    docked: () => {},
    leave: () => {},
  }) as StudioLink;

/** A stand-in window in a frame. */
const framed = (parent: object, frameElement: object | null) => {
  const win = { parent, frameElement } as unknown as Window;
  return win;
};

describe("findStudio", () => {
  it("finds the studio from its own frame", () => {
    const frame = {};
    const link = linkFor(frame);
    expect(findStudio(framed({ [STUDIO_KEY]: link }, frame))).toBe(link);
  });

  it("finds none on a top page, in another frame of the studio, or under a page with no studio", () => {
    const top = {} as { parent?: unknown };
    top.parent = top;
    expect(findStudio(top as unknown as Window)).toBeNull();
    const link = linkFor({});
    expect(findStudio(framed({ [STUDIO_KEY]: link }, {}))).toBeNull();
    expect(findStudio(framed({}, {}))).toBeNull();
    // A frame of another origin has no frameElement.
    expect(findStudio(framed({ [STUDIO_KEY]: link }, null))).toBeNull();
  });

  it("finds none when the parent has another origin and refuses to be read", () => {
    const parent = new Proxy(
      {},
      {
        get() {
          throw new DOMException("Blocked a frame with origin", "SecurityError");
        },
      },
    );
    expect(findStudio(framed(parent, {}))).toBeNull();
  });
});

describe("studioUrl", () => {
  it("names the page's path, query and hash in the studio's query", () => {
    expect(studioUrl({ pathname: "/projects", search: "?tab=2", hash: "#top" })).toBe(
      "/__onsite/studio?path=%2Fprojects%3Ftab%3D2%23top",
    );
    expect(studioUrl({ pathname: "/", search: "", hash: "#/customers/new" })).toBe(
      "/__onsite/studio?path=%2F%23%2Fcustomers%2Fnew",
    );
  });
});
