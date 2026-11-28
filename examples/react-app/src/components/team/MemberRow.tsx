import { ago, type Member } from "../../data";
import { Avatar } from "../ui/Avatar";

const statusLabel = { active: "Active", away: "Away", deactivated: "Deactivated" };

export function MemberRow({ member: m }: { member: Member }) {
  return (
    <tr className={m.status === "deactivated" ? "dim" : undefined}>
      <td>
        <a className="member-cell" href={`#/team/${m.id}`}>
          <Avatar name={m.name} size={30} />
          <span>
            {m.name}
            <br />
            <small className="muted">{m.email}</small>
          </span>
        </a>
      </td>
      <td>{m.title}</td>
      <td>{m.role}</td>
      <td>
        <span className={`dot dot-${m.status}`} aria-hidden="true" /> {statusLabel[m.status]}
      </td>
      <td>{ago(m.lastActive)}</td>
    </tr>
  );
}
