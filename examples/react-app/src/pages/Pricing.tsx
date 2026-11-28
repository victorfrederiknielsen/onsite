import "../components/pricing/pricing.css";

import { useState } from "react";

import { ComparisonTable } from "../components/pricing/ComparisonTable";
import { Faq } from "../components/pricing/Faq";
import { PlanCard } from "../components/pricing/PlanCard";
import { plans } from "../components/pricing/plans";

export function Pricing() {
  const [yearly, setYearly] = useState(false);
  return (
    <>
      <header className="pricing-head">
        <h1>Plans for every size of studio</h1>
        <p className="muted">You are on Growth with 10 seats. Switch plans at any time.</p>
        <fieldset className="billing-switch">
          <legend className="visually-hidden">Billing period</legend>
          <button type="button" aria-pressed={!yearly} onClick={() => setYearly(false)}>
            Monthly
          </button>
          <button type="button" aria-pressed={yearly} onClick={() => setYearly(true)}>
            Yearly <span className="save">−20%</span>
          </button>
        </fieldset>
      </header>
      <div className="plans">
        {plans.map((p) => (
          <PlanCard key={p.id} plan={p} yearly={yearly} />
        ))}
      </div>
      <ComparisonTable />
      <Faq />
    </>
  );
}
