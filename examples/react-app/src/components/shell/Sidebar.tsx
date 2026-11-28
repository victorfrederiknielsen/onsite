import { useEffect, useRef } from "react";

import { navGroups } from "./nav";
import { ResetPlayground } from "./ResetPlayground";

/**
 * On a phone the links sit in one row that scrolls sideways. This keeps the
 * current page's link in view. It scrolls the row only, never the page.
 */
function useActiveInView(active: string) {
  const nav = useRef<HTMLElement>(null);
  useEffect(() => {
    const row = nav.current;
    const link = row?.querySelector<HTMLElement>(`[data-nav="${active}"]`);
    if (!row || !link || row.scrollWidth <= row.clientWidth) return;
    const box = link.getBoundingClientRect();
    const view = row.getBoundingClientRect();
    if (box.left < view.left || box.right > view.right) row.scrollLeft += box.left - view.left - 16;
  }, [active]);
  return nav;
}

function Brand() {
  return (
    <a className="brand" href="#/dashboard" aria-label="Ledgerly, go to the dashboard">
      <span className="brand-mark" aria-hidden="true">
        <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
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
      <span className="brand-name">
        Ledger<span className="brand-ly">ly</span>
        <span className="brand-dot">.</span>
      </span>
    </a>
  );
}

/* Take 2: dark accent sidebar with icons, content on a raised canvas. */
export function Sidebar({ active, theme, onTheme }: { active: string; theme: string; onTheme: () => void }) {
  const nav = useActiveInView(active);
  return (
    <aside className="sidebar">
      <Brand />
      <nav ref={nav} className="side-nav" aria-label="Main">
        {navGroups.map((g) => (
          <div key={g.label} className="side-group">
            <div className="side-label">{g.label}</div>
            {g.items.map((item) => {
              const on = item.id === active;
              return (
                <a
                  key={item.id}
                  data-nav={item.id}
                  href={item.href}
                  aria-current={on ? "page" : undefined}
                  className={on ? "side-link active" : "side-link"}
                >
                  {item.icon}
                  <span>{item.label}</span>
                  {item.badge ? <span className="side-badge">{item.badge}</span> : null}
                </a>
              );
            })}
          </div>
        ))}
      </nav>
      <div className="side-foot">
        <button type="button" className="side-button" onClick={onTheme} aria-pressed={theme === "dark"}>
          {theme === "dark" ? "Light mode" : "Dark mode"}
        </button>
        <ResetPlayground />
      </div>
    </aside>
  );
}
