# 0009. The plugin publishes as `@useonsite/vite`

- **Status:** Accepted
- **Date:** 2026-12-01
- **Deciders:** the person ("Use @useonsite/vite"), when the first publish failed

## Context

ADR 0001 named the one published package `@onsite/vite`. On the first publish (0.1.0), npm answered 404 to the PUT: the `onsite` organisation exists on npm, and the publishing account `useonsite` is not a member of it. The options were:

- `@useonsite/vite`, the account's own scope. It works at once, with no organisation.
- `vite-plugin-onsite`, an unscoped name that follows Vite's plugin naming.
- Getting the `onsite` organisation, which we do not own.

## Decision

The plugin's package is `@useonsite/vite`, in the workspace and on npm. Install: `npm i -D @useonsite/vite`, then `import onsite from "@useonsite/vite"`. This replaces the package name in ADR 0001. The rest of ADR 0001 stays.

The internal workspace packages keep their names (`@onsite/core`, `@onsite/agent`, `@onsite/overlay`). They are never published: the build bundles them into the plugin.

## Consequences

- The published name and the internal names differ. Only the plugin's name reaches users.
- Older tickets and ADRs still say `@onsite/vite`. They are history; the README and AGENTS.md carry the current name.
- If we get the `onsite` organisation later, a move to `@onsite/vite` needs a new package and a deprecation notice on this one.
