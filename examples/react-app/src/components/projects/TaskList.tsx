import { member, shortDay, type Task, taskColumns } from "../../data";
import { PriorityTag } from "../board/PriorityTag";
import { Avatar } from "../ui/Avatar";

/** A project's tasks, grouped by status. Each row opens the task drawer. */
export function TaskList({ tasks, hrefOf }: { tasks: Task[]; hrefOf: (t: Task) => string }) {
  return (
    <div className="task-list">
      {taskColumns.map((col) => {
        const rows = tasks.filter((t) => t.status === col.id);
        if (rows.length === 0) return null;
        return (
          <section key={col.id}>
            <h3>
              {col.label} <span className="count">{rows.length}</span>
            </h3>
            <ul>
              {rows.map((t) => {
                const who = member(t.assigneeId);
                return (
                  <li key={t.id} className={t.status === "done" ? "done" : undefined}>
                    <a href={hrefOf(t)}>
                      <span className="mono muted">{t.id}</span>
                      <span className="task-row-title">{t.title}</span>
                      <PriorityTag priority={t.priority} />
                      <span className="muted">{shortDay(t.due)}</span>
                      {who && <Avatar name={who.name} size={24} label={`Assignee: ${who.name}`} />}
                    </a>
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
