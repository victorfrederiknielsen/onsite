import { type FormEvent, useState } from "react";

export function CustomerForm() {
  const [saved, setSaved] = useState<string | null>(null);
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const name = new FormData(e.currentTarget).get("company");
    setSaved(String(name || "The customer"));
  };
  return (
    <form className="form" onSubmit={submit} onReset={() => setSaved(null)}>
      <section className="form-section">
        <div className="form-section-head">
          <h2>Contact</h2>
          <p className="muted">Who the invoices go to.</p>
        </div>
        <div className="form-fields">
          <label>
            Company name
            <input name="company" required placeholder="Harbor & Pine Architects" />
          </label>
          <label>
            Billing email
            <input name="email" type="email" required placeholder="accounts@harborpine.example" />
            <span className="hint">Invoices and reminders are sent here.</span>
          </label>
        </div>
      </section>

      <section className="form-section">
        <div className="form-section-head">
          <h2>Billing</h2>
          <p className="muted">Defaults for new invoices.</p>
        </div>
        <div className="form-fields">
          <div className="row">
            <label>
              Payment terms
              <select name="terms" defaultValue="30">
                <option value="14">Net 14</option>
                <option value="30">Net 30</option>
                <option value="60">Net 60</option>
              </select>
            </label>
            <label>
              Currency
              <select name="currency" defaultValue="USD">
                <option>USD</option>
                <option>EUR</option>
                <option>NOK</option>
              </select>
            </label>
          </div>
          <label>
            <span>
              Notes <span className="optional">Optional</span>
            </span>
            <textarea name="notes" rows={3} placeholder="PO number required on every invoice" />
          </label>
        </div>
      </section>

      <footer className="form-foot">
        <p className="saved" role="status">
          {saved && `${saved} is saved.`}
        </p>
        <div className="actions">
          <button type="reset" className="secondary">
            Clear
          </button>
          <button type="submit">Save customer</button>
        </div>
      </footer>
    </form>
  );
}
