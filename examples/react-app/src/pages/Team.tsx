import "../components/team/team.css";

import { useState } from "react";

import { InviteModal } from "../components/team/InviteModal";
import { InviteRow } from "../components/team/InviteRow";
import { MemberRow } from "../components/team/MemberRow";
import { members, invites as seed } from "../data";

/* Deliberately plain: a default table with little styling, for a redesign to improve. */
export function Team() {
  const [invites, setInvites] = useState(seed);
  const [inviting, setInviting] = useState(false);
  return (
    <>
      <header className="page-head">
        <h1>Team</h1>
        <button type="button" onClick={() => setInviting(true)}>
          Invite people
        </button>
      </header>
      <p className="muted">
        {members.filter((m) => m.status !== "deactivated").length} people in the workspace. {invites.length} pending
        invite{invites.length === 1 ? "" : "s"}.
      </p>
      <div className="table-wrap">
        <table className="plain-table">
          <thead>
            <tr>
              <th>Name</th>
              <th>Title</th>
              <th>Role</th>
              <th>Status</th>
              <th>Last active</th>
            </tr>
          </thead>
          <tbody>
            {members.map((m) => (
              <MemberRow key={m.id} member={m} />
            ))}
            {invites.map((i) => (
              <InviteRow key={i.email} invite={i} onCancel={() => setInvites((xs) => xs.filter((x) => x !== i))} />
            ))}
          </tbody>
        </table>
      </div>
      {inviting && (
        <InviteModal
          onClose={() => setInviting(false)}
          onInvite={(i) => {
            setInvites((xs) => [...xs, i]);
            setInviting(false);
          }}
        />
      )}
    </>
  );
}
