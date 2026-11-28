import { useState } from "react";

import { Modal } from "../ui/Modal";

type Phase = "idle" | "confirm" | "working" | "done" | "failed";

/**
 * Puts the example app back to the version in git. The dev server's
 * playground plugin (playground.ts) does the work and then restarts, and
 * Vite reloads the page when it is back.
 */
export function ResetPlayground() {
  const [phase, setPhase] = useState<Phase>("idle");
  const [error, setError] = useState("");

  const reset = async () => {
    setPhase("working");
    try {
      const res = await fetch("/__playground/reset", { method: "POST" });
      const body = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(body.error ?? `The reset failed (${res.status}).`);
      setPhase("done");
      // Vite reloads the page when the restarted server answers. This is a backup.
      setTimeout(() => location.reload(), 8000);
    } catch (e) {
      setError(
        e instanceof TypeError ? "The reset needs the dev server. Run npm run dev." : String((e as Error).message),
      );
      setPhase("failed");
    }
  };

  return (
    <>
      <button type="button" className="side-button" onClick={() => setPhase("confirm")}>
        Reset playground
      </button>
      {phase !== "idle" && (
        <Modal
          title="Reset the playground?"
          onClose={() => phase !== "working" && phase !== "done" && setPhase("idle")}
          footer={
            phase === "confirm" || phase === "failed" ? (
              <>
                <button type="button" className="secondary" onClick={() => setPhase("idle")}>
                  Cancel
                </button>
                <button type="button" className="danger" onClick={reset} data-reset-confirm>
                  Reset playground
                </button>
              </>
            ) : null
          }
        >
          {phase === "confirm" && <p>This discards every kept change and Onsite's history for this app.</p>}
          {phase === "working" && <p>Resetting the files…</p>}
          {phase === "done" && (
            <p role="status">The playground is back to the version in git. The app reloads in a moment.</p>
          )}
          {phase === "failed" && (
            <p role="alert" className="error-text">
              {error}
            </p>
          )}
        </Modal>
      )}
    </>
  );
}
