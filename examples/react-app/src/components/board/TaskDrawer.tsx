import { useState } from "react";

import { ago, day, member, project, type Task, taskColumns } from "../../data";
import { href } from "../../router";
import { FactList } from "../profile/FactList";
import { Avatar } from "../ui/Avatar";
import { Drawer } from "../ui/Drawer";
import { PriorityTag } from "./PriorityTag";

/** A task's detail, in a drawer over the board or the project. */
export function TaskDrawer({ task, onClose }: { task: Task; onClose: () => void }) {
  const [checks, setChecks] = useState(task.checklist);
  const who = member(task.assigneeId);
  const proj = project(task.projectId);
  return (
    <Drawer title={task.title} onClose={onClose}>
      <p className="mono muted">{task.id}</p>
      <h2 className="drawer-title">{task.title}</h2>
      <FactList
        facts={[
          { label: "Status", value: taskColumns.find((c) => c.id === task.status)?.label },
          { label: "Priority", value: <PriorityTag priority={task.priority} /> },
          {
            label: "Assignee",
            value: who ? (
              <a className="person-link" href={`#/team/${who.id}`}>
                <Avatar name={who.name} size={22} />
                {who.name}
              </a>
            ) : (
              "Nobody"
            ),
          },
          { label: "Due", value: day(task.due) },
          { label: "Project", value: proj ? <a href={`#/projects/${proj.id}`}>{proj.name}</a> : "—" },
          { label: "Tags", value: task.tags.join(", ") },
        ]}
      />
      <h3>Description</h3>
      <p>{task.description}</p>
      {checks.length > 0 && (
        <>
          <h3>
            Checklist{" "}
            <span className="muted">
              {checks.filter((c) => c.done).length} of {checks.length}
            </span>
          </h3>
          <ul className="checklist">
            {checks.map((c, i) => (
              <li key={c.text}>
                <label>
                  <input
                    type="checkbox"
                    checked={c.done}
                    onChange={() => setChecks((xs) => xs.map((x, j) => (j === i ? { ...x, done: !x.done } : x)))}
                  />
                  {c.text}
                </label>
              </li>
            ))}
          </ul>
        </>
      )}
      <h3>Comments</h3>
      {task.comments.length === 0 && <p className="muted">No comments yet.</p>}
      <ul className="comments">
        {task.comments.map((c) => {
          const author = member(c.authorId);
          return (
            <li key={c.at}>
              {author && <Avatar name={author.name} size={26} />}
              <div>
                <div>
                  {author && <a href={`#/team/${author.id}`}>{author.name}</a>}{" "}
                  <span className="muted small">{ago(c.at)}</span>
                </div>
                <p>{c.text}</p>
              </div>
            </li>
          );
        })}
      </ul>
      <textarea className="input" rows={2} placeholder="Write a comment" aria-label="Write a comment" />
      <div className="drawer-foot">
        <a href={href("/board", { project: task.projectId, task: task.id })}>Show on the board</a>
      </div>
    </Drawer>
  );
}
