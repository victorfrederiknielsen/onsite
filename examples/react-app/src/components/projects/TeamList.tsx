import type { Member } from "../../data";
import { Avatar } from "../ui/Avatar";

export function TeamList({ people, leadId }: { people: Member[]; leadId: string }) {
  return (
    <section className="panel">
      <h2>Team</h2>
      <ul className="people">
        {people.map((m) => (
          <li key={m.id}>
            <a href={`#/team/${m.id}`}>
              <Avatar name={m.name} size={32} />
              <span>
                <strong>{m.name}</strong>
                <span className="muted">{m.id === leadId ? `${m.title}, lead` : m.title}</span>
              </span>
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}
