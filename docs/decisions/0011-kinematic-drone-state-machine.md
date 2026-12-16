# 0011. Kinematic drone as an explicit state machine

- Status: Accepted
- Date: 2026-12-16
- Step: 5

## Context

The agent controls the drone through a few high-level actions: take off, go somewhere, change altitude, land. The evals measure the agent's planning (coverage, battery margin, safety), not flight control. The drone model has to be predictable, deterministic, cheap to step thousands of times per mission, and easy to reason about in tests.

## Decision

- **Explicit states:** `landed → taking_off → flying → landing → landed`. Each command is accepted only in specific states. `land` is also accepted during `taking_off`, as an abort.
- **Simple kinematics:** constant horizontal speed (12 m/s by default) along a straight line, and constant vertical speed (3 m/s). The two axes move independently, so the drone can climb while it travels.
- **Exact arrival:** each step moves at most `speed × dt`. When the remaining distance fits in the step (with a 1e-9 m tolerance), the drone snaps onto the target. This prevents overshoot, oscillation, and the extra step that floating-point error would otherwise add.
- **Snapshots:** `snapshot()` returns an immutable plain object, ready for traces (step 9) and tool responses (steps 14–15).

## Alternatives considered

- **Rigid-body physics (cannon-es, rapier)** — heavy, hard to keep deterministic across platforms, and it answers a question the project does not ask.
- **Implicit state from flags** (`isFlying`, `isLanding`) — allows impossible combinations, and the set of valid commands per state becomes scattered `if`s instead of a table that can be tested.
- **Teleporting to the target** — trivial, but it removes travel time, which battery and wind depend on.

## Consequences

- Behavior is fully specified by a transition table, and a 16-case test (4 states × 4 commands) pins it down.
- Durations are exact (30 m at 3 m/s with a 0.1 s step takes exactly 100 steps), so traces and their hashes are stable.
- Wind (step 6) will change the ground velocity in `step`, and battery (step 7) will read the drone's state. Both plug into this model without changing the state machine.
