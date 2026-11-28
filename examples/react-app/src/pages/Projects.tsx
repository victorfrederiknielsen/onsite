import { ProjectCard } from "../components/ProjectCard";
import { projects } from "../data";

export function Projects() {
  return (
    <>
      <header className="page-head">
        <h1>Projects</h1>
        <span className="muted">{projects.length} active</span>
      </header>
      <div className="cards">
        {projects.map((p) => (
          <ProjectCard key={p.id} project={p} />
        ))}
      </div>
    </>
  );
}
