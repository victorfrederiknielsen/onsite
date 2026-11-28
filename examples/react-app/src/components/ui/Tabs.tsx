/** Tabs that are links, so each tab has its own route and back works. */
export function LinkTabs({
  tabs,
  current,
  label,
}: {
  tabs: { id: string; label: string; href: string; count?: number }[];
  current: string;
  label: string;
}) {
  return (
    <nav className="link-tabs" aria-label={label}>
      {tabs.map((t) => (
        <a key={t.id} href={t.href} aria-current={t.id === current ? "page" : undefined}>
          {t.label}
          {t.count !== undefined && <span className="count">{t.count}</span>}
        </a>
      ))}
    </nav>
  );
}
