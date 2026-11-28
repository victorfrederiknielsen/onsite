import "../components/profile/profile.css";
import "../components/projects/projects.css";

import { FactList } from "../components/profile/FactList";
import { ProfileHeader } from "../components/profile/ProfileHeader";
import { RelatedList } from "../components/profile/RelatedList";
import { Timeline, type TimelineItem } from "../components/profile/Timeline";
import { TaskList } from "../components/projects/TaskList";
import { Breadcrumbs } from "../components/ui/Breadcrumbs";
import { EmptyState } from "../components/ui/EmptyState";
import { LinkTabs } from "../components/ui/Tabs";
import { activity, ago, customers, day, member, project, projects, tasks } from "../data";
import { href, type PageProps } from "../router";

const tones = { active: "good", away: "warn", deactivated: "off" } as const;

export function MemberProfile({ params }: PageProps) {
  const m = member(params.id ?? "");
  if (!m) {
    return (
      <EmptyState title="No such person" action={<a href="#/team">Back to the team</a>}>
        {params.id} is not in this workspace.
      </EmptyState>
    );
  }
  const tab = params.tab ?? "overview";
  const base = `#/team/${m.id}`;
  const mine = tasks.filter((t) => t.assigneeId === m.id);
  const events: TimelineItem[] = [
    ...activity
      .filter((a) => a.actorId === m.id)
      .map((a) => ({ id: a.id, at: a.at, kind: a.kind, href: a.href, title: `${m.name} ${a.text}` })),
    ...tasks.flatMap((t) =>
      t.comments
        .filter((c) => c.authorId === m.id)
        .map((c) => ({
          id: `${t.id}-${c.at}`,
          at: c.at,
          kind: "comment",
          href: href(`/projects/${t.projectId}`, { task: t.id }),
          title: `Commented on ${t.title}`,
          body: c.text,
        })),
    ),
  ];

  return (
    <>
      <Breadcrumbs items={[{ label: "Team", href: "#/team" }, { label: m.name }]} />
      <ProfileHeader
        name={m.name}
        subtitle={
          <>
            {m.title} · {m.role} · {m.location}
          </>
        }
        status={{
          label: m.status === "active" ? "Active" : m.status === "away" ? "Away" : "Deactivated",
          tone: tones[m.status],
        }}
        actions={
          <a className="button-link secondary" href={`mailto:${m.email}`}>
            Send email
          </a>
        }
      />
      <LinkTabs
        label="Profile sections"
        current={tab}
        tabs={[
          { id: "overview", label: "Overview", href: base },
          { id: "activity", label: "Activity", href: `${base}/activity`, count: events.length },
          { id: "tasks", label: "Tasks", href: `${base}/tasks`, count: mine.length },
        ]}
      />

      {tab === "overview" && (
        <div className="profile-grid">
          <div className="profile-main">
            <section className="panel">
              <header className="panel-head">
                <h2>Open tasks</h2>
                <a href={href("/board", { assignee: m.id })}>On the board</a>
              </header>
              {mine.some((t) => t.status !== "done") ? (
                <TaskList
                  tasks={mine.filter((t) => t.status !== "done")}
                  hrefOf={(t) => href(`/projects/${t.projectId}`, { task: t.id })}
                />
              ) : (
                <p className="muted">No open tasks.</p>
              )}
            </section>
            <section className="panel">
              <header className="panel-head">
                <h2>Latest activity</h2>
                <a href={`${base}/activity`}>See all</a>
              </header>
              <Timeline items={events.slice(0, 4)} />
            </section>
          </div>
          <div className="profile-side">
            <section className="panel">
              <h2>Details</h2>
              <FactList
                facts={[
                  { label: "Email", value: <a href={`mailto:${m.email}`}>{m.email}</a> },
                  { label: "Phone", value: m.phone },
                  { label: "Role", value: m.role },
                  { label: "Joined", value: day(m.joined) },
                  { label: "Last active", value: ago(m.lastActive) },
                ]}
              />
            </section>
            <RelatedList
              title="Projects"
              items={projects
                .filter((p) => p.teamIds.includes(m.id))
                .map((p) => ({
                  id: p.id,
                  href: `#/projects/${p.id}`,
                  label: p.name,
                  meta: p.leadId === m.id ? "Lead" : undefined,
                }))}
              empty="Not on a project."
            />
            <RelatedList
              title="Customers they own"
              items={customers
                .filter((c) => c.ownerId === m.id)
                .map((c) => ({ id: c.id, href: `#/customers/${c.id}`, label: c.name }))}
              empty="No customers."
            />
          </div>
        </div>
      )}

      {tab === "activity" && (
        <section className="panel">
          <Timeline items={events} />
        </section>
      )}

      {tab === "tasks" && (
        <section className="panel">
          {mine.length ? (
            <TaskList tasks={mine} hrefOf={(t) => href(`/projects/${t.projectId}`, { task: t.id })} />
          ) : (
            <p className="muted">No tasks.</p>
          )}
          <p className="muted small">Across {new Set(mine.map((t) => project(t.projectId)?.name)).size} projects.</p>
        </section>
      )}
    </>
  );
}
