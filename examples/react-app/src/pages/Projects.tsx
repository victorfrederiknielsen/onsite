import { ProjectCard } from "../components/ProjectCard";
import { projects } from "../data";

export function Projects() {
  return (
    <>
      <header className="page-head">
        <div>
          <h1>Projects</h1>
          <span className="muted">{projects.length} active</span>
        </div>
        <div className="head-actions">
          <a className="button-link secondary" href="#/board">
            Open the board
          </a>
          <a className="button-link" href="#/projects/new">
            New project
          </a>
        </div>
      </header>
      <div className="cards">
        {projects.map((p) => (
          <ProjectCard key={p.id} project={p} />
        ))}
      </div>
    </>
  );
}
