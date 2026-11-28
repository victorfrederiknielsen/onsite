import { type FormEvent, useState } from "react";

export function CustomerForm() {
  const [saved, setSaved] = useState<string | null>(null);
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const name = new FormData(e.currentTarget).get("company");
    setSaved(String(name || "The customer"));
  };
  return (
    <form className="form" onSubmit={submit}>
      <label>
        Company name
        <input name="company" required placeholder="Harbor & Pine Architects" />
      </label>
      <label>
        Billing email
        <input name="email" type="email" required placeholder="accounts@harborpine.example" />
      </label>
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
        Notes
        <textarea name="notes" rows={3} placeholder="PO number required on every invoice" />
      </label>
      <div className="actions">
        <button type="submit">Save customer</button>
        <button type="reset" className="secondary">
          Clear
        </button>
      </div>
      {saved && <p className="saved">{saved} is saved.</p>}
    </form>
  );
}
