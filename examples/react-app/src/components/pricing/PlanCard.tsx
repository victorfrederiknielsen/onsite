import { type Plan, YEARLY_OFF } from "./plans";

export function PlanCard({ plan, yearly }: { plan: Plan; yearly: boolean }) {
  const price = yearly ? plan.monthly * (1 - YEARLY_OFF) : plan.monthly;
  return (
    <article className={plan.popular ? "plan popular" : "plan"}>
      {plan.popular && <span className="plan-flag">Most popular</span>}
      <h2>{plan.name}</h2>
      <p className="muted">{plan.blurb}</p>
      <p className="plan-price">
        <strong>${price % 1 ? price.toFixed(2) : price}</strong>
        <span className="muted"> / seat / month</span>
      </p>
      <p className="muted small">{yearly ? `Billed yearly: $${(price * 12).toFixed(2)} a seat` : "Billed monthly"}</p>
      {plan.current ? (
        <button type="button" className="secondary" disabled>
          Your plan
        </button>
      ) : (
        <button type="button">{plan.monthly > 29 ? "Talk to sales" : `Choose ${plan.name}`}</button>
      )}
      <ul className="plan-features">
        {plan.features.map((f) => (
          <li key={f}>{f}</li>
        ))}
      </ul>
    </article>
  );
}
