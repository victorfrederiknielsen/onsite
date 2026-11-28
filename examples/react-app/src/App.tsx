import { type ComponentType, useEffect, useState } from "react";

import { Sidebar } from "./components/shell/Sidebar";
import { TopBar } from "./components/shell/TopBar";
import { EmptyState } from "./components/ui/EmptyState";
import { Board } from "./pages/Board";
import { CustomerList } from "./pages/CustomerList";
import { CustomerProfile } from "./pages/CustomerProfile";
import { Customers } from "./pages/Customers";
import { Dashboard } from "./pages/Dashboard";
import { Inbox } from "./pages/Inbox";
import { InvoiceDetail } from "./pages/InvoiceDetail";
import { Invoices } from "./pages/Invoices";
import { MemberProfile } from "./pages/MemberProfile";
import { NewProject } from "./pages/NewProject";
import { Pricing } from "./pages/Pricing";
import { ProjectDetail } from "./pages/ProjectDetail";
import { Projects } from "./pages/Projects";
import { Reports } from "./pages/Reports";
import { Search } from "./pages/Search";
import { Settings } from "./pages/Settings";
import { Team } from "./pages/Team";
import { match, type PageProps, useRoute } from "./router";

interface RouteDef {
  pattern: string;
  Page: ComponentType<PageProps>;
  /** The sidebar item that lights up. */
  nav: string;
  /** Keep the page's state across these routes (such as the inbox's read marks). */
  keep?: string;
}

// The first match wins, so "customers/new" comes before "customers/:id".
const routes: RouteDef[] = [
  { pattern: "dashboard", Page: Dashboard, nav: "dashboard" },
  { pattern: "inbox", Page: Inbox, nav: "inbox", keep: "inbox" },
  { pattern: "inbox/:id", Page: Inbox, nav: "inbox", keep: "inbox" },
  { pattern: "reports", Page: Reports, nav: "reports" },
  { pattern: "invoices", Page: Invoices, nav: "invoices" },
  { pattern: "invoices/:id", Page: InvoiceDetail, nav: "invoices" },
  { pattern: "customers", Page: CustomerList, nav: "customers" },
  { pattern: "customers/new", Page: Customers, nav: "customers" },
  { pattern: "customers/:id", Page: CustomerProfile, nav: "customers" },
  { pattern: "customers/:id/:tab", Page: CustomerProfile, nav: "customers" },
  { pattern: "projects", Page: Projects, nav: "projects" },
  { pattern: "projects/new", Page: NewProject, nav: "projects" },
  { pattern: "projects/:id", Page: ProjectDetail, nav: "projects" },
  { pattern: "board", Page: Board, nav: "board" },
  { pattern: "team", Page: Team, nav: "team" },
  { pattern: "team/:id", Page: MemberProfile, nav: "team" },
  { pattern: "team/:id/:tab", Page: MemberProfile, nav: "team" },
  { pattern: "settings", Page: Settings, nav: "settings" },
  { pattern: "settings/:tab", Page: Settings, nav: "settings" },
  { pattern: "pricing", Page: Pricing, nav: "pricing" },
  { pattern: "search", Page: Search, nav: "" },
];

function NotFound() {
  return (
    <EmptyState title="Page not found" action={<a href="#/dashboard">Go to the dashboard</a>}>
      This address is not part of Ledgerly.
    </EmptyState>
  );
}

type Theme = "light" | "dark";

/** The page's theme, as data-theme on <html>, kept across reloads. */
function useTheme(): [Theme, () => void] {
  const [theme, setTheme] = useState<Theme>(() => {
    try {
      return localStorage.getItem("ledgerly-theme") === "dark" ? "dark" : "light";
    } catch {
      return "light";
    }
  });
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {
      localStorage.setItem("ledgerly-theme", theme);
    } catch {
      // No storage: the theme lasts until the page reloads.
    }
  }, [theme]);
  return [theme, () => setTheme((t) => (t === "dark" ? "light" : "dark"))];
}

export function App() {
  const route = useRoute();
  const [theme, toggleTheme] = useTheme();
  let found: { def: RouteDef; params: Record<string, string> } | undefined;
  for (const def of routes) {
    const params = match(def.pattern, route.parts);
    if (params) {
      found = { def, params };
      break;
    }
  }

  // A new page starts at the top; a query change (such as opening a drawer) keeps the scroll.
  // biome-ignore lint/correctness/useExhaustiveDependencies: the effect runs on purpose when the path changes.
  useEffect(() => {
    scrollTo(0, 0);
  }, [route.path]);

  const Page = found?.def.Page ?? NotFound;
  return (
    <div className="shell">
      <Sidebar active={found?.def.nav ?? ""} theme={theme} onTheme={toggleTheme} />
      <div className="canvas">
        <TopBar />
        <main className="main">
          <Page key={found?.def.keep ?? route.path} params={found?.params ?? {}} route={route} />
        </main>
      </div>
    </div>
  );
}
