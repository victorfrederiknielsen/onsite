import type { ReactElement } from "react";

import { messages } from "../../data";

const icon = (d: string) => (
  <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
    <path d={d} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export interface NavItem {
  id: string;
  label: string;
  href: string;
  icon: ReactElement;
  badge?: number;
}

/** The sidebar's links, in groups. A page names its group item by id. */
export const navGroups: { label: string; items: NavItem[] }[] = [
  {
    label: "Overview",
    items: [
      {
        id: "dashboard",
        label: "Dashboard",
        href: "#/dashboard",
        icon: icon("M2 2.5h5v5H2zM9 2.5h5v3H9zM9 7.5h5v6H9zM2 9.5h5v4H2z"),
      },
      {
        id: "inbox",
        label: "Inbox",
        href: "#/inbox",
        icon: icon("M2 9.5l2-6.5h8l2 6.5v4H2zM2 9.5h3.5l1 1.5h3l1-1.5H14"),
        badge: messages.filter((m) => m.unread).length,
      },
      { id: "reports", label: "Reports", href: "#/reports", icon: icon("M2.5 13.5h11M4.5 11V7M8 11V3.5M11.5 11V6") },
    ],
  },
  {
    label: "Billing",
    items: [
      {
        id: "invoices",
        label: "Invoices",
        href: "#/invoices",
        icon: icon("M4 1.5h6l2.5 2.5v10.5h-8.5zM6 7h4.5M6 10h4.5"),
      },
      {
        id: "customers",
        label: "Customers",
        href: "#/customers",
        icon: icon(
          "M6 7.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM1.5 14c.5-2.5 2.3-4 4.5-4s4 1.5 4.5 4M11 3a2.2 2.2 0 0 1 0 4.4M12.5 10c1.2.5 2 1.8 2.2 3.5",
        ),
      },
    ],
  },
  {
    label: "Work",
    items: [
      { id: "projects", label: "Projects", href: "#/projects", icon: icon("M2 4.5h4l1.5 1.5H14v7.5H2z") },
      {
        id: "board",
        label: "Board",
        href: "#/board",
        icon: icon("M2 2.5h3.5v11H2zM6.25 2.5h3.5v7h-3.5zM10.5 2.5H14v9h-3.5z"),
      },
      {
        id: "team",
        label: "Team",
        href: "#/team",
        icon: icon("M8 7a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM3 14c.4-2.6 2.4-4.5 5-4.5s4.6 1.9 5 4.5"),
      },
    ],
  },
  {
    label: "Account",
    items: [
      {
        id: "settings",
        label: "Settings",
        href: "#/settings/profile",
        icon: icon(
          "M8 10a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM8 1.5v2M8 12.5v2M1.5 8h2M12.5 8h2M3.4 3.4l1.4 1.4M11.2 11.2l1.4 1.4M3.4 12.6l1.4-1.4M11.2 4.8l1.4-1.4",
        ),
      },
      { id: "pricing", label: "Plans", href: "#/pricing", icon: icon("M2.5 8.5l6-6h5v5l-6 6zM10.5 5.5h.01") },
    ],
  },
];
