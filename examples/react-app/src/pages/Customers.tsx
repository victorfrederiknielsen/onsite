import { CustomerForm } from "../components/CustomerForm";
import { Breadcrumbs } from "../components/ui/Breadcrumbs";

export function Customers() {
  return (
    <>
      <Breadcrumbs items={[{ label: "Customers", href: "#/customers" }, { label: "New customer" }]} />
      <header className="page-head">
        <h1>New customer</h1>
      </header>
      <p className="muted lead">Add a customer to send them invoices. You can change these details later.</p>
      <CustomerForm />
    </>
  );
}
