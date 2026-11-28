/** One number that matters, with a change line. The whole card is a link to the list behind it. */
export function KpiCard({
  label,
  value,
  note,
  href,
  tone = "neutral",
}: {
  label: string;
  value: string;
  note: string;
  href: string;
  /** "good" and "bad" color the note; "alert" colors the number too. */
  tone?: "neutral" | "good" | "bad" | "alert";
}) {
  return (
    <a className={`kpi kpi-${tone}`} href={href}>
      <span className="kpi-label">{label}</span>
      <strong className="kpi-value">{value}</strong>
      <span className="kpi-note">{note}</span>
    </a>
  );
}
