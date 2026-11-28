import "../components/profile/profile.css";

import { ActivityList } from "../components/dashboard/ActivityList";
import { InvoiceTable } from "../components/InvoiceTable";
import { FactList } from "../components/profile/FactList";
import { ProfileHeader } from "../components/profile/ProfileHeader";
import { RelatedList } from "../components/profile/RelatedList";
import { Timeline, type TimelineItem } from "../components/profile/Timeline";
import { Breadcrumbs } from "../components/ui/Breadcrumbs";
import { EmptyState } from "../components/ui/EmptyState";
import { LinkTabs } from "../components/ui/Tabs";
import {
  activity,
  balanceOf,
  day,
  findCustomer,
  invoices,
  member,
  messages,
  money,
  projects,
  sum,
  wholeMoney,
} from "../data";
import { href, type PageProps } from "../router";

export function CustomerProfile({ params }: PageProps) {
  const c = findCustomer(params.id ?? "");
  if (!c) {
    return (
      <EmptyState title="No such customer" action={<a href="#/customers">Back to customers</a>}>
        {params.id} is not in Ledgerly.
      </EmptyState>
    );
  }
  const tab = params.tab ?? "overview";
  const mine = invoices.filter((i) => i.customerId === c.id).reverse();
  const open = mine.filter((i) => i.status === "due" || i.status === "overdue");
  const late = mine.some((i) => i.status === "overdue");
  const owner = member(c.ownerId);
  const base = `/customers/${c.id}`;
  const events: TimelineItem[] = [
    ...activity
      .filter((a) => a.customerId === c.id)
      .map((a) => ({
        id: a.id,
        at: a.at,
        kind: a.kind,
        href: a.href,
        title: `${member(a.actorId)?.name ?? ""} ${a.text}`.trim(),
      })),
    ...messages
      .filter((m) => m.customerId === c.id)
      .map((m) => ({
        id: m.id,
        at: m.at,
        kind: "message",
        href: `#/inbox/${m.id}`,
        title: `${m.from} wrote: ${m.subject}`,
        body: m.body[1],
      })),
  ];

  return (
    <>
      <Breadcrumbs items={[{ label: "Customers", href: "#/customers" }, { label: c.name }]} />
      <ProfileHeader
        name={c.name}
        subtitle={
          <>
            {c.industry} · {c.city} · customer since {day(c.since)}
          </>
        }
        status={
          late
            ? { label: "Overdue", tone: "warn" }
            : mine.length
              ? { label: "Active", tone: "good" }
              : { label: "New", tone: "off" }
        }
        actions={
          <>
            <a className="button-link secondary" href={`mailto:${c.email}`}>
              Email {c.contact.split(" ")[0] === "Dr." ? c.contact : c.contact.split(" ")[0]}
            </a>
            <a className="button-link" href="#/invoices">
              New invoice
            </a>
          </>
        }
      />
      <LinkTabs
        label="Customer sections"
        current={tab}
        tabs={[
          { id: "overview", label: "Overview", href: `#${base}` },
          { id: "activity", label: "Activity", href: `#${base}/activity`, count: events.length },
          { id: "invoices", label: "Invoices", href: `#${base}/invoices`, count: mine.length },
        ]}
      />

      {tab === "overview" && (
        <div className="profile-grid">
          <div className="profile-main">
            <section className="stats">
              <div className="stat">
                <span className="muted">Billed to date</span>
                <strong>{wholeMoney(sum(mine.filter((i) => i.status !== "draft").map((i) => i.amount)))}</strong>
              </div>
              <div className="stat">
                <span className="muted">Owes now</span>
                <strong>{money(sum(open.map(balanceOf)))}</strong>
              </div>
              <div className="stat">
                <span className="muted">Open invoices</span>
                <strong>{open.length}</strong>
              </div>
            </section>
            <section className="panel">
              <header className="panel-head">
                <h2>Recent activity</h2>
                <a href={`#${base}/activity`}>See all</a>
              </header>
              {events.length ? (
                <ActivityList items={activity.filter((a) => a.customerId === c.id).slice(0, 4)} />
              ) : (
                <p className="muted">Nothing yet.</p>
              )}
            </section>
            {c.notes && (
              <section className="panel note">
                <h2>Notes</h2>
                <p>{c.notes}</p>
              </section>
            )}
          </div>
          <div className="profile-side">
            <section className="panel">
              <h2>Details</h2>
              <FactList
                facts={[
                  { label: "Contact", value: c.contact },
                  { label: "Email", value: <a href={`mailto:${c.email}`}>{c.email}</a> },
                  { label: "Phone", value: c.phone },
                  { label: "Terms", value: `Net ${c.terms}` },
                  { label: "Currency", value: c.currency },
                  { label: "Owner", value: owner ? <a href={`#/team/${owner.id}`}>{owner.name}</a> : "—" },
                ]}
              />
            </section>
            <RelatedList
              title="Projects"
              items={projects
                .filter((p) => p.customerId === c.id)
                .map((p) => ({ id: p.id, href: `#/projects/${p.id}`, label: p.name, meta: `due ${day(p.dueDate)}` }))}
              empty="No projects yet."
            />
            <RelatedList
              title="Open invoices"
              items={open.map((i) => ({
                id: i.id,
                href: `#/invoices/${i.id}`,
                label: i.id,
                meta: money(balanceOf(i)),
              }))}
              more={{ href: href("/invoices", { customer: c.id }), label: "All invoices" }}
              empty="Nothing open."
            />
          </div>
        </div>
      )}

      {tab === "activity" && (
        <section className="panel">
          <Timeline items={events} />
        </section>
      )}

      {tab === "invoices" &&
        (mine.length ? (
          <>
            <p className="filter-note">
              {mine.length} invoices. <a href={href("/invoices", { customer: c.id })}>Open them in Invoices</a> to
              filter by status.
            </p>
            <InvoiceTable rows={mine} />
          </>
        ) : (
          <EmptyState
            title="No invoices yet"
            action={
              <a className="button-link" href="#/invoices">
                Create an invoice
              </a>
            }
          >
            {c.name} has no invoices. Create the first one when the work starts.
          </EmptyState>
        ))}
    </>
  );
}
