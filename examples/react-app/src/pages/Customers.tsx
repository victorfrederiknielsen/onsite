import { CustomerForm } from "../components/CustomerForm";

export function Customers() {
  return (
    <>
      <header className="page-head">
        <h1>New customer</h1>
      </header>
      <p className="muted lead">Add a customer to send them invoices. You can change these details later.</p>
      <CustomerForm />
    </>
  );
}
