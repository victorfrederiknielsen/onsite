import "../components/invoices/invoices.css";

import { useState } from "react";
import { ActivityList } from "../components/dashboard/ActivityList";
import { BillTo } from "../components/invoices/BillTo";
import { LineItems } from "../components/invoices/LineItems";
import { PaymentHistory } from "../components/invoices/PaymentHistory";
import { RecordPaymentModal } from "../components/invoices/RecordPaymentModal";
import { StatusBadge } from "../components/StatusBadge";
import { Breadcrumbs } from "../components/ui/Breadcrumbs";
import { EmptyState } from "../components/ui/EmptyState";
import { activity, customer, day, daysBetween, findInvoice, money, type Payment, project, TODAY } from "../data";
import type { PageProps } from "../router";

export function InvoiceDetail({ params }: PageProps) {
  const invoice = findInvoice(params.id ?? "");
  const [payments, setPayments] = useState<Payment[]>(invoice?.payments ?? []);
  const [paying, setPaying] = useState(false);
  const [reminded, setReminded] = useState(false);

  if (!invoice) {
    return (
      <EmptyState title="No such invoice" action={<a href="#/invoices">Back to invoices</a>}>
        {params.id} is not in Ledgerly.
      </EmptyState>
    );
  }
  const client = customer(invoice.customerId);
  const paid = payments.reduce((n, p) => n + p.amount, 0);
  const balance = Math.round((invoice.amount - paid) * 100) / 100;
  const status = invoice.status !== "draft" && balance <= 0 ? "paid" : invoice.status;
  const late = status === "overdue" ? daysBetween(invoice.due, TODAY) : 0;
  const proj = project(invoice.projectId);

  return (
    <>
      <Breadcrumbs items={[{ label: "Invoices", href: "#/invoices" }, { label: invoice.id }]} />
      <header className="page-head detail-head">
        <div>
          <h1>
            {invoice.id} <StatusBadge status={status} />
          </h1>
          <p className="muted">
            {money(invoice.amount)} for <a href={`#/customers/${client.id}`}>{client.name}</a>
            {late > 0 && <span className="late"> · {late} days late</span>}
          </p>
        </div>
        <div className="head-actions">
          <button type="button" className="secondary">
            Download PDF
          </button>
          {status !== "paid" && status !== "draft" && (
            <button type="button" className="secondary" onClick={() => setReminded(true)} disabled={reminded}>
              {reminded ? "Reminder sent" : "Send reminder"}
            </button>
          )}
          {status !== "paid" && status !== "draft" && (
            <button type="button" onClick={() => setPaying(true)}>
              Record payment
            </button>
          )}
        </div>
      </header>
      {reminded && (
        <p className="notice" role="status">
          We emailed a reminder to {client.email}.
        </p>
      )}

      <div className="invoice-layout">
        <article className="invoice-paper">
          <div className="invoice-top">
            <BillTo customer={client} />
            <dl className="invoice-dates">
              <div>
                <dt>Issued</dt>
                <dd>{day(invoice.issued)}</dd>
              </div>
              <div>
                <dt>Due</dt>
                <dd>{day(invoice.due)}</dd>
              </div>
              <div>
                <dt>Terms</dt>
                <dd>Net {client.terms}</dd>
              </div>
              {proj && (
                <div>
                  <dt>Project</dt>
                  <dd>
                    <a href={`#/projects/${proj.id}`}>{proj.name}</a>
                  </dd>
                </div>
              )}
            </dl>
          </div>
          <LineItems lines={invoice.lines} paid={paid} />
        </article>

        <aside className="invoice-side">
          <section className="panel">
            <h2>Payments</h2>
            <PaymentHistory payments={payments} />
          </section>
          <section className="panel">
            <h2>Activity</h2>
            <ActivityList items={activity.filter((a) => a.href === `#/invoices/${invoice.id}`)} />
            <p className="muted small">Created {day(invoice.issued)}.</p>
          </section>
        </aside>
      </div>

      {paying && (
        <RecordPaymentModal
          invoiceId={invoice.id}
          balance={balance}
          onClose={() => setPaying(false)}
          onSave={(p) => {
            setPayments((xs) => [...xs, p]);
            setPaying(false);
          }}
        />
      )}
    </>
  );
}
