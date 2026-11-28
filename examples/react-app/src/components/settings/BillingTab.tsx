import { day, money } from "../../data";

const history = [
  { id: "LG-11-2026", date: "2026-11-01", amount: 290 },
  { id: "LG-10-2026", date: "2026-10-01", amount: 290 },
  { id: "LG-09-2026", date: "2026-09-01", amount: 261 },
  { id: "LG-08-2026", date: "2026-08-01", amount: 261 },
];

export function BillingTab() {
  return (
    <div className="settings-form">
      <section className="plan-card">
        <div>
          <span className="eyebrow">Current plan</span>
          <h2>Growth, monthly</h2>
          <p className="muted">10 seats · renews on December 1, 2026 · $290.00 a month</p>
        </div>
        <div className="head-actions">
          <a className="button-link secondary" href="#/pricing">
            Compare plans
          </a>
          <a className="button-link" href="#/pricing">
            Switch to yearly, save 20%
          </a>
        </div>
      </section>
      <section className="settings-section">
        <div className="settings-intro">
          <h2>Payment method</h2>
        </div>
        <div className="settings-fields">
          <div className="card-on-file">
            <span className="card-brand">VISA</span>
            <span>Visa ending in 4242, expires 08/2028</span>
            <button type="button" className="link-button">
              Replace
            </button>
          </div>
          <label>
            Billing email
            <input type="email" defaultValue="billing@ledgerly.example" />
          </label>
        </div>
      </section>
      <section className="settings-section">
        <div className="settings-intro">
          <h2>Billing history</h2>
        </div>
        <div className="settings-fields">
          <table className="plain-table">
            <thead>
              <tr>
                <th>Invoice</th>
                <th>Date</th>
                <th>Amount</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {history.map((h) => (
                <tr key={h.id}>
                  <td className="mono">{h.id}</td>
                  <td>{day(h.date)}</td>
                  <td>{money(h.amount)}</td>
                  <td>
                    <button type="button" className="link-button">
                      PDF
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
