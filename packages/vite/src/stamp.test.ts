import { describe, expect, it } from "vitest";
import { isBare, stamp } from "./stamp.ts";

const src = `import { Badge } from "./Badge";

export function InvoiceTable({ rows }: { rows: Row[] }) {
  return (
    <table className="t">
      <tbody>
        {rows.map((r) => (
          <tr key={r.id}>
            <td>{r.client}</td>
            <Badge status={r.status} />
          </tr>
        ))}
      </tbody>
    </table>
  );
}

const Empty = () => <p>No invoices</p>;

export default function () {
  return <>
    <section data-onsite-src="kept:1:1" />
  </>;
}
`;

describe("stamp", () => {
  it("marks each host element with its file, line, column and component", async () => {
    const out = await stamp(src, "src/components/InvoiceTable.tsx");
    expect(out).not.toBeNull();
    const code = out!.code;
    expect(code).toContain(
      '<table data-onsite-src="src/components/InvoiceTable.tsx:5:5" data-onsite-comp="InvoiceTable" className="t">',
    );
    expect(code).toContain(
      '<tbody data-onsite-src="src/components/InvoiceTable.tsx:6:7" data-onsite-comp="InvoiceTable">',
    );
    expect(code).toContain(
      '<td data-onsite-src="src/components/InvoiceTable.tsx:9:13" data-onsite-comp="InvoiceTable">',
    );
    // An arrow component gets its own name.
    expect(code).toContain(
      '<p data-onsite-src="src/components/InvoiceTable.tsx:18:21" data-onsite-comp="Empty">No invoices</p>',
    );
    // table, tbody, tr, td, p: five host elements.
    expect(out!.count).toBe(5);
    expect(out!.map.mappings.length).toBeGreaterThan(0);
  });

  it("leaves the app's own components, fragments and stamped elements alone", async () => {
    const out = (await stamp(src, "src/components/InvoiceTable.tsx"))!;
    expect(out.code).toContain("<Badge status={r.status} />");
    expect(out.code).toContain('<section data-onsite-src="kept:1:1" />');
  });

  it("names an anonymous default export by its file name", async () => {
    const out = (await stamp("export default () => <div>Hi</div>;", "src/components/Card.tsx"))!;
    expect(out.code).toContain('data-onsite-src="src/components/Card.tsx:1:22" data-onsite-comp="Card"');
  });

  it("returns null for code with no JSX, and for code that does not parse", async () => {
    expect(await stamp("export const a = 1;", "src/a.tsx")).toBeNull();
    expect(await stamp("export const a = <div>;", "src/a.tsx")).toBeNull();
  });

  it("escapes a file name with a quote", async () => {
    const out = (await stamp("export const A = () => <i />;", 'src/a"b.tsx'))!;
    expect(out.code).toContain('data-onsite-src="src/a&quot;b.tsx:1:24"');
  });
});

const lib = `import * as React from "react";
import { Fragment, Suspense, StrictMode } from "react";
import { createPortal } from "react-dom";
import { WaButton, WaSwitch as Switch } from "@awesome.me/webawesome/dist/react";
import * as Dialog from "@radix-ui/react-dialog";
import Select from "@mui/material/Select";
import { motion } from "motion/react";
import { Card } from "@/components/Card";
import { Badge } from "./Badge";
import type { Props } from "@mui/material";
import { type Theme, ThemeProvider } from "@mui/material/styles";
import { Lazy } from "virtual:lazy";

export function Toolbar() {
  return (
    <StrictMode>
      <Suspense>
        <Fragment>
          <React.Fragment>
            <WaButton variant="brand">Save</WaButton>
            <Switch />
            <Dialog.Root>
              <Dialog.Content.Inner />
            </Dialog.Root>
            <Select<number> value={1} />
            <motion.div />
            <Card />
            <Badge />
            <ThemeProvider />
            <Lazy />
            <WaButton data-onsite-src="kept:1:1" />
          </React.Fragment>
        </Fragment>
      </Suspense>
    </StrictMode>
  );
}
`;

const F = "src/Toolbar.tsx";
/** The two attributes of the element at a line and column of lib. */
const at = (line: number, col: number) => `data-onsite-src="${F}:${line}:${col}" data-onsite-comp="Toolbar"`;

describe("stamp, for components from packages", () => {
  it("marks a component imported from a package, also by a renamed or member name", async () => {
    const asked: string[] = [];
    const out = (await stamp(lib, F, {
      isPackage: (spec) => {
        asked.push(spec);
        return !spec.startsWith("@/");
      },
    }))!;
    expect(out.code).toContain(`<WaButton ${at(20, 13)} variant="brand">Save</WaButton>`);
    expect(out.code).toContain(`<Switch ${at(21, 13)} />`);
    expect(out.code).toContain(`<Dialog.Root ${at(22, 13)}>`);
    expect(out.code).toContain(`<Dialog.Content.Inner ${at(23, 15)} />`);
    // After the type arguments.
    expect(out.code).toContain(`<Select<number> ${at(25, 13)} value={1} />`);
    expect(out.code).toContain(`<motion.div ${at(26, 13)} />`);
    expect(out.code).toContain(`<ThemeProvider ${at(29, 13)} />`);
    expect(out.count).toBe(7);
    // Each specifier once. Never react, react-dom, a relative path, a type-only import or a scheme.
    expect(asked.sort()).toEqual([
      "@/components/Card",
      "@awesome.me/webawesome/dist/react",
      "@mui/material/Select",
      "@mui/material/styles",
      "@radix-ui/react-dialog",
      "motion/react",
    ]);
  });

  it("leaves React, the app's own components and stamped elements alone", async () => {
    const out = (await stamp(lib, F, { isPackage: (spec) => !spec.startsWith("@/") }))!;
    for (const tag of ["<StrictMode>", "<Suspense>", "<Fragment>", "<React.Fragment>", "<Card />", "<Badge />"])
      expect(out.code).toContain(tag);
    expect(out.code).toContain("<Lazy />");
    expect(out.code).toContain('<WaButton data-onsite-src="kept:1:1" />');
  });

  it("takes each bare specifier as a package by default, and none with isPackage null", async () => {
    expect((await stamp(lib, F))!.code).toContain(`<Card ${at(27, 13)} />`);
    expect(await stamp(lib, F, { isPackage: null })).toBeNull();
    const host = (await stamp(`import { A } from "pkg";\nexport const B = () => <div><A /></div>;`, F, {
      isPackage: null,
    }))!;
    expect(host.count).toBe(1);
    expect(host.code).toContain("<A />");
  });

  it("waits for an answer that is a promise", async () => {
    const code = `import { A } from "pkg-a";\nimport { B } from "pkg-b";\nexport const C = () => <A><B /></A>;`;
    const out = (await stamp(code, F, { isPackage: async (spec) => spec === "pkg-b" }))!;
    expect(out.count).toBe(1);
    expect(out.code).toContain("<A><B data-onsite-src=");
  });
});

describe("isBare", () => {
  it("takes a package name or an alias, and refuses a path or a scheme", () => {
    for (const s of ["react", "@mui/material", "@/components/Card", "~/ui", "#ui"]) expect(isBare(s)).toBe(true);
    for (const s of ["./a", "../a", "/src/a", "virtual:x", "node:fs", "C:\\a", "\0x", ""])
      expect(isBare(s)).toBe(false);
  });
});
