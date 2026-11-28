import { useState } from "react";

import { customers, invoices, projects } from "../../data";
import { Modal } from "../ui/Modal";

export function DangerZone() {
  const [confirming, setConfirming] = useState(false);
  const [typed, setTyped] = useState("");
  return (
    <section className="danger-zone" aria-labelledby="danger-title">
      <h2 id="danger-title">Danger zone</h2>
      <div className="danger-row">
        <div>
          <strong>Transfer ownership</strong>
          <p className="muted">Make another admin the owner of this workspace.</p>
        </div>
        <button type="button" className="secondary">
          Transfer
        </button>
      </div>
      <div className="danger-row">
        <div>
          <strong>Delete workspace</strong>
          <p className="muted">Deletes every invoice, customer and project. This cannot be undone.</p>
        </div>
        <button type="button" className="danger" onClick={() => setConfirming(true)}>
          Delete workspace
        </button>
      </div>
      {confirming && (
        <Modal
          title="Delete this workspace?"
          onClose={() => setConfirming(false)}
          footer={
            <>
              <button type="button" className="secondary" onClick={() => setConfirming(false)}>
                Cancel
              </button>
              <button type="button" className="danger" disabled={typed !== "Ledgerly Studio"}>
                Delete forever
              </button>
            </>
          }
        >
          <div className="stack-form">
            <p>
              Everything goes: {invoices.length} invoices, {customers.length} customers and {projects.length} projects.
              Type the workspace name to confirm.
            </p>
            <label>
              Workspace name
              <input value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="Ledgerly Studio" />
            </label>
          </div>
        </Modal>
      )}
    </section>
  );
}
