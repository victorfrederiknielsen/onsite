# 0011. A ready take can be kept or skipped while its run works

- **Status:** Accepted. Amends the rule of T-021 that refuses a keep or a skip of a take of the working run.
- **Date:** 2026-12-01
- **Deciders:** the person, in the design session of T-028 ("We should not have to wait for all takes to finish before seeing them on screen"; decisions 1, 3 and 4 of the mock "Takes as they land"); the lead for the contract.

## Context

A run of three takes writes its takes one after the other. Until T-028, the core refused a keep or a skip of any take of the run that works (T-021): the run still wrote its takes, and a keep would change the files that the run reads. So the person waited for the whole run before acting on take 1.

The agent already says when a take is done: it calls `take_note` after the take's writes (T-024, ADR 0008).

The questions were: when a take counts as done; what a keep does to the takes that are not written yet; and what a skip does to the run.

Options for "done": the take's first write (fast, but the person may keep half a take), its note (the take is whole), or both with two states. Options for a keep: wait until the run ends; keep and let the other takes finish, which then come out stale; or keep and stop the rest. Options for a skip: off until the run ends, or skip only that take.

## Decision

- **Ready.** A take of the working run is ready when the agent has noted it with `take_note`. After the run, every take with a write is ready, also one with no note, so a missed note never hides a take. The core's rule is `takeReady` in `fold.ts`; the overlay holds the same one-line rule (`isReady` in `frames.ts`), because the browser gets only the core's contracts.
- **Keep a ready take of the working run.** The core stops the run first and waits for its end. Then it keeps the take as any other keep: the run's other takes go aside. While the keep runs, the next ask in the queue waits, so it reads the kept files.
- **Skip a ready take of the working run.** The core skips it, and the run goes on. When the page showed that take, it shows the run's next ready take, or the original when none is ready. The workspace refuses a write or a note into a skipped take with a tool error that tells the agent to go on with the other takes. The log decides: an undo of the skip opens the take again.
- **What stays.** A take of the working run that is not ready is still refused, with "the agent still writes this take". The other rules of T-021 hold: a take that a working run or a waiting ask builds on stays open, and a keep or an undo of a file that the working run has read or written waits.
- **One agent.** The agent still writes the takes in turn. The bar shows one tag per take, so parallel takes would need no change in the overlay.

## Consequences

- The person looks at, keeps or skips take 1 while take 2 is written.
- A keep during a run ends the run: the takes that were not done are set aside, and the reply says the run stopped.
- A note before the take's first write makes the take ready at that write. The prompt asks for the note after the writes, so this is rare.
- The core and the overlay hold the ready rule twice. A change to it must change both.
