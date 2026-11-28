import { type FormEvent, useState } from "react";

import { money, type Payment, TODAY } from "../../data";
import { Modal } from "../ui/Modal";

/** Records a payment against an invoice. It stays in this page's state only. */
export function RecordPaymentModal({
  invoiceId,
  balance,
  onSave,
  onClose,
}: {
  invoiceId: string;
  balance: number;
  onSave: (p: Payment) => void;
  onClose: () => void;
}) {
  const [amount, setAmount] = useState(balance.toFixed(2));
  const [error, setError] = useState("");

  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const n = Number(amount);
    if (!Number.isFinite(n) || n <= 0) return setError("Enter an amount above zero.");
    if (n > balance + 0.001) return setError(`The balance is ${money(balance)}. Enter that or less.`);
    onSave({ amount: n, date: String(data.get("date")), method: data.get("method") as Payment["method"] });
  };

  return (
    <Modal
      title="Record payment"
      onClose={onClose}
      footer={
        <>
          <button type="button" className="secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" form="record-payment">
            Record payment
          </button>
        </>
      }
    >
      <form id="record-payment" className="stack-form" onSubmit={submit} noValidate>
        <p className="muted">
          For {invoiceId}. Balance due: {money(balance)}.
        </p>
        <label>
          Amount
          <span className="money-input">
            <span aria-hidden="true">$</span>
            <input
              name="amount"
              inputMode="decimal"
              value={amount}
              onChange={(e) => {
                setAmount(e.target.value);
                setError("");
              }}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? "amount-error" : undefined}
            />
          </span>
          {error && (
            <span id="amount-error" className="field-error">
              {error}
            </span>
          )}
        </label>
        <div className="row">
          <label>
            Date received
            <input name="date" type="date" defaultValue={TODAY} max={TODAY} />
          </label>
          <label>
            Method
            <select name="method" defaultValue="Bank transfer">
              <option>Bank transfer</option>
              <option>Card</option>
              <option>Check</option>
            </select>
          </label>
        </div>
        <label>
          <span>
            Note <span className="muted">(optional)</span>
          </span>
          <textarea name="note" rows={2} placeholder="Reference from the bank statement" />
        </label>
      </form>
    </Modal>
  );
}
