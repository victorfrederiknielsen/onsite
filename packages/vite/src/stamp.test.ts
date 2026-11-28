import { describe, expect, it } from "vitest";
import { stamp } from "./stamp.ts";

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
  it("marks each host element with its file, line, column and component", () => {
    const out = stamp(src, "src/components/InvoiceTable.tsx");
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

  it("leaves components, fragments and stamped elements alone", () => {
    const out = stamp(src, "src/components/InvoiceTable.tsx")!;
    expect(out.code).toContain("<Badge status={r.status} />");
    expect(out.code).toContain('<section data-onsite-src="kept:1:1" />');
  });

  it("names an anonymous default export by its file name", () => {
    const out = stamp("export default () => <div>Hi</div>;", "src/components/Card.tsx")!;
    expect(out.code).toContain('data-onsite-src="src/components/Card.tsx:1:22" data-onsite-comp="Card"');
  });

  it("returns null for code with no JSX, and for code that does not parse", () => {
    expect(stamp("export const a = 1;", "src/a.tsx")).toBeNull();
    expect(stamp("export const a = <div>;", "src/a.tsx")).toBeNull();
  });

  it("escapes a file name with a quote", () => {
    const out = stamp("export const A = () => <i />;", 'src/a"b.tsx')!;
    expect(out.code).toContain('data-onsite-src="src/a&quot;b.tsx:1:24"');
  });
});
