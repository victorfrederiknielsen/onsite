import { balanceOf, customer, daysBetween, invoices, money, shortDay, TODAY } from "../../data";

/** Invoices that fall due in the next 30 days. */
export function UpcomingPayments() {
  const soon = invoices
    .filter((i) => i.status === "due" && daysBetween(TODAY, i.due) <= 30)
    .sort((a, b) => (a.due < b.due ? -1 : 1));
  return (
    <section className="panel">
      <header className="panel-head">
        <h2>Upcoming payments</h2>
        <a href="#/invoices?status=due">All due</a>
      </header>
      <ul className="mini-list">
        {soon.map((i) => (
          <li key={i.id}>
            <a href={`#/invoices/${i.id}`}>
              <span className="mini-main">
                <span className="mini-title">{customer(i.customerId).name}</span>
                <span className="muted">
                  {i.id} · due {shortDay(i.due)}
                </span>
              </span>
              <strong className="mini-amount">{money(balanceOf(i))}</strong>
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}
