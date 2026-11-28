import { day, type Invite, member } from "../../data";

export function InviteRow({ invite, onCancel }: { invite: Invite; onCancel: () => void }) {
  return (
    <tr className="invite-row">
      <td>
        <span className="member-cell">
          <span className="avatar pending" aria-hidden="true">
            ?
          </span>
          <span>
            {invite.email}
            <br />
            <small className="muted">
              Invited by {member(invite.invitedBy)?.name} on {day(invite.sent)}
            </small>
          </span>
        </span>
      </td>
      <td>—</td>
      <td>{invite.role}</td>
      <td>Pending</td>
      <td>
        <button type="button" className="link-button">
          Resend
        </button>{" "}
        <button type="button" className="link-button" onClick={onCancel}>
          Cancel
        </button>
      </td>
    </tr>
  );
}
