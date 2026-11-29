# 0003. The agent reads Claude skills through a fifth tool, and never runs them

- **Status:** Accepted. Amends ADR 0001 (four tools, no skills). ADR 0008 adds `take_note`: a run now has five tools, or six with skill_read.
- **Date:** 2026-11-28
- **Deciders:** the person ("Skills": both the project's Claude skills and Onsite's own presets); the lead for how skills reach the agent.

## Context

The person wants the agent to use the Claude skills of the app (`.claude/skills`) and of the developer (`~/.claude/skills`), each turned on or off in Onsite's menu. ADR 0001 gives the agent four file tools and loads nothing from the developer's Claude setup: no built-in tools, no shell, `settingSources: []`.

The Agent SDK can load skills itself, but only through setting sources, which also load the developer's settings, hooks and permissions. That would undo the lockdown.

## Decision

- Onsite finds skills itself: `SKILL.md` one level deep in `.claude/skills/*/` from the Vite root up to the git root, and in `~/.claude/skills/*/`. Project skills are on by default; user skills are off. The person's choices live in `Prefs.skills`.
- The system prompt lists the turned-on skills by name and description. A fifth tool, `skill_read`, returns a turned-on skill's `SKILL.md` or another text file in its folder. It exists only in runs with at least one skill on.
- Onsite never runs a skill's scripts. The agent still has no shell. A skill never overrides the rules about the source folders and the tools.
- Skill text is the developer's own, so it is not fenced as untrusted.
- The SDK lockdown stays: `settingSources: []`, and the init check allows exactly the tools the run gets.
- Presets are separate: saved asks in Onsite, built in or in `.onsite/presets.json`. They are not skills.

## Consequences

- Skills that only give instructions work well. Skills that depend on running scripts work only as far as their instructions go.
- A user skill can carry instructions from anywhere on the developer's machine, so it is off until they turn it on.
- Project presets live in `.onsite/`, which is gitignored, so a team cannot share them through git yet.
