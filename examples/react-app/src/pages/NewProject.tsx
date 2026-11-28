import "../components/wizard/wizard.css";

import { useState } from "react";

import { Breadcrumbs } from "../components/ui/Breadcrumbs";
import { check, type Draft, type Errors, emptyDraft } from "../components/wizard/draft";
import { StepBasics } from "../components/wizard/StepBasics";
import { StepFiles } from "../components/wizard/StepFiles";
import { Stepper } from "../components/wizard/Stepper";
import { StepReview } from "../components/wizard/StepReview";
import { StepSchedule } from "../components/wizard/StepSchedule";

const steps = ["Basics", "Schedule and team", "Files and notes", "Review"];

export function NewProject() {
  const [step, setStep] = useState(0);
  const [d, setD] = useState<Draft>(emptyDraft);
  const [tried, setTried] = useState(false);
  const [created, setCreated] = useState(false);

  // Errors show once the person tries to go on, then update as they type.
  const errors: Errors = tried ? check(step, d) : {};
  const set = (p: Partial<Draft>) => setD((x) => ({ ...x, ...p }));
  const next = () => {
    if (Object.keys(check(step, d)).length) return setTried(true);
    setTried(false);
    setStep((s) => s + 1);
  };

  if (created) {
    return (
      <div className="wizard-done">
        <span className="done-mark" aria-hidden="true">
          ✓
        </span>
        <h1>{d.name} is set up</h1>
        <p className="muted">
          The team can see it now{d.notify ? `, and we sent a welcome email to ${d.clientEmail}` : ""}.
        </p>
        <div className="head-actions">
          <a className="button-link secondary" href="#/projects">
            Back to projects
          </a>
          <button
            type="button"
            onClick={() => {
              setD(emptyDraft);
              setStep(0);
              setCreated(false);
            }}
          >
            Create another
          </button>
        </div>
      </div>
    );
  }

  return (
    <>
      <Breadcrumbs items={[{ label: "Projects", href: "#/projects" }, { label: "New project" }]} />
      <header className="page-head">
        <h1>New project</h1>
      </header>
      <div className="wizard">
        <Stepper steps={steps} current={step} onGo={setStep} />
        <form
          className="wizard-body"
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            if (step < steps.length - 1) next();
            else setCreated(true);
          }}
        >
          <h2 className="step-title">
            Step {step + 1} of {steps.length}: {steps[step]}
          </h2>
          {tried && Object.keys(errors).length > 0 && (
            <p className="form-alert" role="alert">
              Fix {Object.keys(errors).length === 1 ? "the field" : `the ${Object.keys(errors).length} fields`} marked
              in red to go on.
            </p>
          )}
          {step === 0 && <StepBasics d={d} set={set} errors={errors} />}
          {step === 1 && <StepSchedule d={d} set={set} errors={errors} />}
          {step === 2 && <StepFiles d={d} set={set} errors={errors} />}
          {step === 3 && <StepReview d={d} onEdit={setStep} />}
          <div className="wizard-actions">
            {step > 0 && (
              <button type="button" className="secondary" onClick={() => setStep((s) => s - 1)}>
                Back
              </button>
            )}
            <a className="cancel-link" href="#/projects">
              Cancel
            </a>
            <button type="submit">{step === steps.length - 1 ? "Create project" : "Continue"}</button>
          </div>
        </form>
      </div>
    </>
  );
}
