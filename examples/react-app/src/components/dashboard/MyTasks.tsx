import { daysBetween, me, project, shortDay, TODAY, tasks } from "../../data";
import { href } from "../../router";
import { PriorityTag } from "../board/PriorityTag";

/** The open tasks of the person who uses the app, soonest first. Each opens in its project. */
export function MyTasks() {
  const mine = tasks
    .filter((t) => t.assigneeId === me.id && t.status !== "done")
    .sort((a, b) => (a.due < b.due ? -1 : 1));
  return (
    <section className="panel">
      <header className="panel-head">
        <h2>My tasks</h2>
        <a href={href("/board", { assignee: me.id })}>All on the board</a>
      </header>
      <ul className="mini-list">
        {mine.map((t) => {
          const left = daysBetween(TODAY, t.due);
          return (
            <li key={t.id}>
              <a href={href(`/projects/${t.projectId}`, { task: t.id })}>
                <span className="mini-main">
                  <span className="mini-title">{t.title}</span>
                  <span className="muted">{project(t.projectId)?.name}</span>
                </span>
                <span className="mini-side">
                  <PriorityTag priority={t.priority} />
                  <span className={left <= 1 ? "due-soon" : "muted"}>
                    {left < 0 ? "Late" : left === 0 ? "Today" : left === 1 ? "Tomorrow" : shortDay(t.due)}
                  </span>
                </span>
              </a>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
