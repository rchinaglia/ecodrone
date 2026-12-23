# 0016. Validated scenarios, one simulation facade and a JSONL trace

- Status: Accepted
- Date: 2026-12-23
- Step: 9

## Context

The engine had parts (clock, wind, drone, animals) but nobody owned the order in which they advance. The MCP server, the evals and the viewer all need the same entry point, and a record of what happened that can be stored, compared and replayed.

## Decision

- **A scenario is plain data, validated by zod** at the boundary: map id, step, home, wind and population. Unknown fields are rejected, so a typo cannot be ignored silently. zod is the only runtime dependency of `core`; it does no I/O and is deterministic.
- **`createSim(scenario, seed)` returns a `Simulation`**, the only owner of the clock. The order of a step is fixed: sample the wind, move the drone, move the animals, advance the clock, record.
- **The default step is 50 ms (20 Hz).** It is small enough to feel responsive when a person flies the drone (step 19), and the agent and the person then run under the same step.
- **The trace is JSONL**: one header line (format version, seed, full scenario), then frames (drone and wind, every 200 ms and whenever the drone's state changes), animal poses (every 2 s) and events, each with the simulation time in integer milliseconds.
- **Numbers in samples and events are rounded to 3 decimals.** Files are smaller, and the last bit of `Math.sin` or `Math.hypot`, which may differ between JavaScript engines, does not change the trace.
- **A reference hash** (SHA-256 of a fixed mission's trace) is stored in a test. CI checks it on Node 22 and 24, on Linux, against a value generated on Windows.

## Alternatives considered

- **Hand-written validation**: no dependency, but more code and worse error messages. The MCP SDK uses zod anyway.
- **Recording every step**: exact, but about ten times larger. The mission can be recreated exactly from the seed and the commands, so samples are enough for viewing.
- **One big JSON document**: it cannot be appended to, and one broken character loses the whole file.
- **A binary format**: smaller, but not readable, and hard to diff.

## Consequences

- Any intended change in behavior changes the reference hash, and the commit has to explain it. This is deliberate.
- **The trace contains the ground truth** (animals and population). It is for the evals and the viewer and must never reach the agent.
