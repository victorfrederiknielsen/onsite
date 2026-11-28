import { describe, expect, it } from "vitest";
import { appOrigin, sameOrigin } from "./origin.ts";

const host = "localhost:5199";

describe("sameOrigin", () => {
  it("lets the dev server's own page through over http", () => {
    expect(
      sameOrigin({
        method: "POST",
        headers: { host, origin: "http://localhost:5199", "sec-fetch-site": "same-origin" },
      }),
    ).toBe(true);
    expect(sameOrigin({ method: "GET", headers: { host, "sec-fetch-site": "same-origin" } })).toBe(true);
  });

  it("lets the page through over https", () => {
    expect(sameOrigin({ method: "POST", headers: { host, origin: "https://localhost:5199" } })).toBe(true);
  });

  it("reads the host from the HTTP/2 :authority header", () => {
    const h2 = { ":authority": "local.example.dev:3000" };
    expect(
      sameOrigin({
        method: "POST",
        headers: { ...h2, origin: "https://local.example.dev:3000", "sec-fetch-site": "same-origin" },
      }),
    ).toBe(true);
    expect(sameOrigin({ method: "GET", headers: { ...h2, "sec-fetch-site": "same-origin" } })).toBe(true);
    expect(sameOrigin({ method: "POST", headers: { ...h2, origin: "https://evil.example.dev:3000" } })).toBe(false);
    expect(sameOrigin({ method: "POST", headers: { ...h2, origin: "https://local.example.dev:4000" } })).toBe(false);
  });

  it("refuses a foreign origin", () => {
    expect(sameOrigin({ method: "POST", headers: { host, origin: "http://localhost:3000" } })).toBe(false);
    expect(sameOrigin({ method: "GET", headers: { host, origin: "null" } })).toBe(false);
    expect(sameOrigin({ method: "GET", headers: {} })).toBe(false);
  });

  it("refuses a cross-site fetch", () => {
    expect(sameOrigin({ method: "GET", headers: { host, "sec-fetch-site": "same-site" } })).toBe(false);
    expect(sameOrigin({ method: "GET", headers: { host, "sec-fetch-site": "cross-site" } })).toBe(false);
  });

  it("refuses a POST with no Origin, such as from a script outside a browser", () => {
    expect(sameOrigin({ method: "POST", headers: { host } })).toBe(false);
  });
});

describe("appOrigin", () => {
  it("names the dev server as the browser does, on http or https", () => {
    expect(appOrigin({ headers: { host }, socket: {} })).toBe("http://localhost:5199");
    expect(appOrigin({ headers: { ":authority": "local.example.dev:3000" }, socket: { encrypted: true } })).toBe(
      "https://local.example.dev:3000",
    );
    expect(appOrigin({ headers: {} })).toBe("");
  });
});
