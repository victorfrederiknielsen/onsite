import { useEffect, useState } from "react";

import { Customers } from "./pages/Customers";
import { Invoices } from "./pages/Invoices";
import { Projects } from "./pages/Projects";

const icon = (d: string) => (
  <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
    <path d={d} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

const pages = [
  {
    hash: "#/invoices",
    label: "Invoices",
    Page: Invoices,
    icon: icon("M4 1.5h6l2.5 2.5v10.5h-8.5zM6 7h4.5M6 10h4.5"),
  },
  {
    hash: "#/projects",
    label: "Projects",
    Page: Projects,
    icon: icon("M2 4.5h4l1.5 1.5H14v7.5H2z"),
  },
  {
    hash: "#/customers/new",
    label: "New customer",
    Page: Customers,
    icon: icon("M6 7.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM1.5 14c.5-2.5 2.3-4 4.5-4s4 1.5 4.5 4M13 5v4M11 7h4"),
  },
];

function useHash() {
  const [hash, setHash] = useState(location.hash || "#/invoices");
  useEffect(() => {
    const on = () => setHash(location.hash || "#/invoices");
    addEventListener("hashchange", on);
    return () => removeEventListener("hashchange", on);
  }, []);
  return hash;
}

type Theme = "light" | "dark";

/** The page's theme, as data-theme on <html>, kept across reloads. */
function useTheme(): [Theme, () => void] {
  const [theme, setTheme] = useState<Theme>(() =>
    localStorage.getItem("ledgerly-theme") === "dark" ? "dark" : "light",
  );
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem("ledgerly-theme", theme);
  }, [theme]);
  return [theme, () => setTheme((t) => (t === "dark" ? "light" : "dark"))];
}

/* Take 2: dark accent sidebar with icons, content on a raised canvas. */
export function App() {
  const hash = useHash();
  const [theme, toggleTheme] = useTheme();
  const current = pages.find((p) => p.hash === hash) ?? pages[0]!;
  return (
    <div
      style={{
        display: "grid",
        gridTemplateColumns: "232px 1fr",
        minHeight: "100vh",
        background: "color-mix(in srgb, var(--accent) 92%, black)",
      }}
    >
      <aside
        style={{
          padding: "24px 14px",
          color: "rgb(255 255 255 / 0.9)",
          display: "flex",
          flexDirection: "column",
          gap: 24,
          position: "sticky",
          top: 0,
          height: "100vh",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 11,
            padding: "0 10px",
            fontWeight: 800,
            fontSize: 18,
            letterSpacing: "-0.03em",
          }}
        >
          <span
            aria-hidden="true"
            style={{
              position: "relative",
              display: "inline-grid",
              placeItems: "center",
              width: 34,
              height: 34,
              borderRadius: 10,
              background: "linear-gradient(145deg, white 0%, color-mix(in srgb, var(--accent) 18%, white) 100%)",
              color: "var(--accent)",
              boxShadow:
                "0 6px 16px rgb(0 0 0 / 0.28), inset 0 -2px 0 color-mix(in srgb, var(--accent) 25%, transparent), inset 0 1px 0 white",
              transform: "rotate(-6deg)",
            }}
          >
            <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" style={{ transform: "rotate(6deg)" }}>
              <path
                d="M4 3.5v16.5h16.5"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.6"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <rect x="8" y="12.5" width="3" height="4.5" rx="1.2" fill="currentColor" opacity="0.45" />
              <rect x="12.5" y="9.5" width="3" height="7.5" rx="1.2" fill="currentColor" opacity="0.7" />
              <rect x="17" y="6" width="3" height="11" rx="1.2" fill="currentColor" />
              <circle cx="18.5" cy="2.8" r="1.6" fill="#f5b524" />
            </svg>
          </span>
          <span style={{ color: "white" }}>
            Ledger
            <span style={{ color: "rgb(255 255 255 / 0.6)", fontWeight: 600 }}>ly</span>
            <span style={{ color: "#f5b524" }}>.</span>
          </span>
        </div>
        <div
          style={{
            fontSize: 11,
            fontWeight: 700,
            letterSpacing: "0.08em",
            textTransform: "uppercase",
            color: "rgb(255 255 255 / 0.5)",
            padding: "0 10px",
            marginBottom: -16,
          }}
        >
          Workspace
        </div>
        <nav style={{ display: "grid", gap: 4 }}>
          {pages.map((p) => {
            const active = p === current;
            return (
              <a
                key={p.hash}
                href={p.hash}
                aria-current={active ? "page" : undefined}
                className={active ? "active" : undefined}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 10,
                  padding: "9px 10px",
                  borderRadius: 8,
                  textDecoration: "none",
                  fontSize: 14,
                  fontWeight: active ? 700 : 500,
                  color: active ? "var(--accent)" : "rgb(255 255 255 / 0.78)",
                  background: active ? "white" : "transparent",
                  boxShadow: active ? "0 4px 12px rgb(0 0 0 / 0.18)" : "none",
                }}
              >
                {p.icon}
                {p.label}
              </a>
            );
          })}
        </nav>
        <button
          type="button"
          onClick={toggleTheme}
          aria-pressed={theme === "dark"}
          style={{
            marginTop: "auto",
            padding: "9px 10px",
            borderRadius: 8,
            border: "1px solid rgb(255 255 255 / 0.25)",
            background: "transparent",
            color: "rgb(255 255 255 / 0.85)",
            font: "inherit",
            fontSize: 13,
            textAlign: "left",
            cursor: "pointer",
          }}
        >
          {theme === "dark" ? "Light mode" : "Dark mode"}
        </button>
      </aside>
      <div
        style={{
          margin: "10px 10px 10px 0",
          background: "var(--bg)",
          borderRadius: 16,
          boxShadow: "0 10px 40px rgb(0 0 0 / 0.25)",
          overflow: "auto",
        }}
      >
        <div
          style={{
            padding: "14px 36px",
            borderBottom: "1px solid var(--line)",
            fontSize: 13,
            color: "var(--muted)",
          }}
        >
          Ledgerly <span aria-hidden="true">/</span> <strong style={{ color: "var(--ink)" }}>{current.label}</strong>
        </div>
        <main className="main">
          <current.Page />
        </main>
      </div>
    </div>
  );
}
