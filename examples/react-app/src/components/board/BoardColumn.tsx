import type { Task } from "../../data";
import { TaskCard } from "./TaskCard";

export function BoardColumn({ label, tasks, hrefOf }: { label: string; tasks: Task[]; hrefOf: (t: Task) => string }) {
  return (
    <section className="column" aria-label={label}>
      <header className="column-head">
        <h2>{label}</h2>
        <span className="count">{tasks.length}</span>
      </header>
      <div className="column-body">
        {tasks.map((t) => (
          <TaskCard key={t.id} task={t} href={hrefOf(t)} />
        ))}
        {tasks.length === 0 && <p className="column-empty">No tasks</p>}
      </div>
    </section>
  );
}
