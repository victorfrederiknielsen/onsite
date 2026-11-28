/** The steps of the form, with the done ones ticked. A done step is a button that goes back to it. */
export function Stepper({ steps, current, onGo }: { steps: string[]; current: number; onGo: (i: number) => void }) {
  return (
    <ol className="stepper">
      {steps.map((s, i) => {
        const state = i < current ? "done" : i === current ? "current" : "todo";
        return (
          <li key={s} className={`step step-${state}`} aria-current={state === "current" ? "step" : undefined}>
            {state === "done" ? (
              <button type="button" className="step-button" onClick={() => onGo(i)}>
                <span className="step-num" aria-hidden="true">
                  ✓
                </span>
                {s}
              </button>
            ) : (
              <span className="step-button">
                <span className="step-num" aria-hidden="true">
                  {i + 1}
                </span>
                {s}
              </span>
            )}
          </li>
        );
      })}
    </ol>
  );
}
