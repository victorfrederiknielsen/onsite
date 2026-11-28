import { type FormEvent, useState } from "react";

import type { Invite, Role } from "../../data";
import { Modal } from "../ui/Modal";

const roles: { id: Role; text: string }[] = [
  { id: "Admin", text: "Manages people, billing and settings." },
  { id: "Member", text: "Works on projects and invoices." },
  { id: "Viewer", text: "Sees everything, changes nothing." },
];

export function InviteModal({ onInvite, onClose }: { onInvite: (i: Invite) => void; onClose: () => void }) {
  const [error, setError] = useState("");
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const email = String(data.get("email") ?? "").trim();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email))
      return setError("Enter an email address, such as ellen@example.com.");
    onInvite({ email, role: data.get("role") as Role, invitedBy: "u7", sent: "2026-11-28" });
  };
  return (
    <Modal
      title="Invite a teammate"
      onClose={onClose}
      footer={
        <>
          <button type="button" className="secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" form="invite">
            Send invite
          </button>
        </>
      }
    >
      <form id="invite" className="stack-form" onSubmit={submit} noValidate>
        <label>
          Email
          <input name="email" type="email" placeholder="name@company.com" aria-invalid={error ? true : undefined} />
          {error && <span className="field-error">{error}</span>}
        </label>
        <fieldset className="radio-cards">
          <legend>Role</legend>
          {roles.map((r) => (
            <label key={r.id}>
              <input type="radio" name="role" value={r.id} defaultChecked={r.id === "Member"} />
              <span>
                <strong>{r.id}</strong>
                <span className="muted">{r.text}</span>
              </span>
            </label>
          ))}
        </fieldset>
      </form>
    </Modal>
  );
}
