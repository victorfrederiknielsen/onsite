import type { ReactNode } from "react";

import { Avatar } from "../ui/Avatar";

/** The top of a profile: a big avatar, the name and a status, a subtitle, and actions. */
export function ProfileHeader({
  name,
  subtitle,
  status,
  actions,
}: {
  name: string;
  subtitle: ReactNode;
  status: { label: string; tone: "good" | "warn" | "off" };
  actions?: ReactNode;
}) {
  return (
    <header className="profile-head">
      <Avatar name={name} size={64} />
      <div className="profile-id">
        <div className="profile-title">
          <h1>{name}</h1>
          <span className={`status-pill status-${status.tone}`}>{status.label}</span>
        </div>
        <p className="muted">{subtitle}</p>
      </div>
      {actions && <div className="head-actions profile-actions">{actions}</div>}
    </header>
  );
}
