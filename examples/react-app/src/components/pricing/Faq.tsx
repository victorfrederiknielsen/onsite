import { faqs } from "./plans";

export function Faq() {
  return (
    <section className="faq">
      <h2>Questions</h2>
      {faqs.map((f) => (
        <details key={f.q}>
          <summary>{f.q}</summary>
          <p>{f.a}</p>
        </details>
      ))}
    </section>
  );
}
