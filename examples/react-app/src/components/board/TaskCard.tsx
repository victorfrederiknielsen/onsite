import { daysBetween, member, project, shortDay, type Task, TODAY } from "../../data";
import { Avatar } from "../ui/Avatar";
import { PriorityTag } from "./PriorityTag";

/** A task on the board. It opens the task drawer. */
export function TaskCard({ task, href }: { task: Task; href: string }) {
  const who = member(task.assigneeId);
  const left = daysBetween(TODAY, task.due);
  const done = task.checklist.filter((c) => c.done).length;
  return (
    <a className="task-card" href={href}>
      <span className="task-top">
        <span className="mono muted">{task.id}</span>
        <PriorityTag priority={task.priority} />
      </span>
      <span className="task-title">{task.title}</span>
      <span className="task-project muted">{project(task.projectId)?.name}</span>
      <span className="task-tags">
        {task.tags.map((t) => (
          <span key={t} className={`tag tag-${t}`}>
            {t}
          </span>
        ))}
      </span>
      <span className="task-foot">
        <span className={task.status !== "done" && left <= 1 ? "due-soon" : "muted"}>
          {task.status === "done" ? "Done" : left < 0 ? `${-left} days late` : `Due ${shortDay(task.due)}`}
        </span>
        {task.checklist.length > 0 && (
          <span className="muted">
            ☑ {done}/{task.checklist.length}
          </span>
        )}
        {task.comments.length > 0 && <span className="muted">💬 {task.comments.length}</span>}
        {who && <Avatar name={who.name} size={24} label={`Assignee: ${who.name}`} />}
      </span>
    </a>
  );
}
