import { type FormEvent, useState } from "react";

import { me } from "../../data";
import { Avatar } from "../ui/Avatar";

export function ProfileForm() {
  const [saved, setSaved] = useState(false);
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setSaved(true);
  };
  return (
    <form className="settings-form" onSubmit={submit} onChange={() => setSaved(false)}>
      <section className="settings-section">
        <div className="settings-intro">
          <h2>Your profile</h2>
          <p className="muted">Your teammates and customers see this.</p>
        </div>
        <div className="settings-fields">
          <div className="avatar-field">
            <Avatar name={me.name} size={56} />
            <button type="button" className="secondary">
              Upload photo
            </button>
          </div>
          <label>
            Full name
            <input name="name" defaultValue={me.name} />
          </label>
          <label>
            Email
            <input name="email" type="email" defaultValue={me.email} />
          </label>
          <label>
            Job title
            <input name="title" defaultValue={me.title} />
          </label>
          <label>
            Time zone
            <select name="tz" defaultValue="America/Toronto">
              <option value="America/Toronto">Eastern Time (Toronto)</option>
              <option value="America/Chicago">Central Time (Chicago)</option>
              <option value="Europe/Oslo">Central European Time (Oslo)</option>
              <option value="Africa/Lagos">West Africa Time (Lagos)</option>
            </select>
          </label>
        </div>
      </section>
      <section className="settings-section">
        <div className="settings-intro">
          <h2>Workspace</h2>
          <p className="muted">Shown on every invoice you send.</p>
        </div>
        <div className="settings-fields">
          <label>
            Company name
            <input name="company" defaultValue="Ledgerly Studio Inc." />
          </label>
          <label>
            Invoice footer
            <textarea
              name="footer"
              rows={3}
              defaultValue="Thank you for your business. Payment is due within the terms above."
            />
          </label>
          <label>
            Default terms
            <select name="terms" defaultValue="30">
              <option value="14">Net 14</option>
              <option value="30">Net 30</option>
              <option value="60">Net 60</option>
            </select>
          </label>
        </div>
      </section>
      <div className="settings-actions">
        {saved && (
          <span className="saved" role="status">
            Saved.
          </span>
        )}
        <button type="submit">Save changes</button>
      </div>
    </form>
  );
}
