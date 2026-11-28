import "../components/board/board.css";

import { BoardColumn } from "../components/board/BoardColumn";
import { TaskDrawer } from "../components/board/TaskDrawer";
import { findTask, members, projects, taskColumns, tasks } from "../data";
import { go, type PageProps, withQuery } from "../router";

export function Board({ route }: PageProps) {
  const projectId = route.query.get("project") ?? "";
  const assignee = route.query.get("assignee") ?? "";
  const open = findTask(route.query.get("task") ?? "");
  const shown = tasks.filter(
    (t) => (!projectId || t.projectId === projectId) && (!assignee || t.assigneeId === assignee),
  );
  return (
    <>
      <header className="page-head">
        <div>
          <h1>Board</h1>
          <p className="muted">{shown.length} tasks</p>
        </div>
        <button type="button">New task</button>
      </header>
      <div className="toolbar">
        <label className="inline-field">
          Project
          <select value={projectId} onChange={(e) => go(withQuery(route, { project: e.target.value, task: null }))}>
            <option value="">All projects</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
        <label className="inline-field">
          Assignee
          <select value={assignee} onChange={(e) => go(withQuery(route, { assignee: e.target.value, task: null }))}>
            <option value="">Anyone</option>
            {members
              .filter((m) => m.status !== "deactivated")
              .map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
          </select>
        </label>
        {(projectId || assignee) && <a href="#/board">Clear filters</a>}
      </div>
      <div className="board">
        {taskColumns.map((c) => (
          <BoardColumn
            key={c.id}
            label={c.label}
            tasks={shown.filter((t) => t.status === c.id)}
            hrefOf={(t) => withQuery(route, { task: t.id })}
          />
        ))}
      </div>
      {open && <TaskDrawer key={open.id} task={open} onClose={() => go(withQuery(route, { task: null }))} />}
    </>
  );
}
