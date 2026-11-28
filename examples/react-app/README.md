# Ledgerly, the Onsite playground

Ledgerly is a made-up invoicing app for trying Onsite. Every name and number is invented, and all data lives in `src/data.ts`.

Run `npm run dev` at the repository root, then open <http://localhost:5199>.

## Pages

The dashboard is the start page. From there you can click through to lists, detail pages and profiles, such as Dashboard → Invoices → INV-2044 → Okafor Legal LLP.

| Group    | Pages                                                                                  |
| -------- | -------------------------------------------------------------------------------------- |
| Overview | Dashboard, Inbox (list and message), Reports (with an empty and a loading state)       |
| Billing  | Invoices, invoice detail with a "Record payment" modal, Customers, customer profile, New customer |
| Work     | Projects, project detail with a task drawer, New project (a multi-step form), Board, Team, member profile |
| Account  | Settings (Profile, Billing, Notifications, Integrations), Plans                         |

Press `/` or ⌘K (Ctrl+K) to search everything. Each page is one file in `src/pages/`, built from a few components in `src/components/`. Some pages, such as Team, Settings and the Reports table, are plain on purpose, so a redesign has something to improve.

## Reset the playground

Keeping a take writes the app's files. The reset puts the app back to the version in git (`HEAD`). It does three things, and no more:

- It restores every tracked file under `src/` to `HEAD`.
- It deletes untracked files under `src/`. Files that git ignores stay.
- It deletes `.onsite/`: Onsite's log, takes and comments for this app.

It touches nothing else, and it refuses to run outside a git checkout.

**In the app:**

1. Select **Reset playground** at the bottom of the sidebar.
2. Select **Reset playground** again to confirm.

The dev server resets the files and restarts. The page reloads with the pristine app and an empty Onsite thread.

**From a terminal:**

1. Stop the dev server.
2. Run `npm run reset` at the repository root.
3. Run `npm run dev` again.

The command prints each file it restored or deleted. If a kept take broke the app so that the sidebar does not show, use the command.

The button calls `POST /__playground/reset`, served by `playground.ts`: a tiny Vite plugin for this example only. It accepts requests from the app's own page only. The reset itself is `scripts/reset.mjs`.
