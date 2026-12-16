# 0008. Fixed-step clock in integer milliseconds

- Status: Accepted
- Date: 2026-12-15
- Step: 3

## Context

The engine advances with `step(dt)` and must never read the wall clock ([0002](0002-lint-enforced-determinism.md)). It still needs a notion of "now" for battery drain, mission time and trace timestamps. Accumulating seconds in floating point drifts: adding 0.1 thirty-six thousand times does not give exactly 3600.

## Decision

`FixedClock(stepMs)` stores an integer tick count. Time is derived as `ticks * stepMs` in integer milliseconds, and only the simulation loop advances it, by whole steps. `nowSeconds` and `dtSeconds` are derived values for physics formulas. Invalid steps (zero, negative or fractional) throw.

## Alternatives considered

- **Float seconds accumulated per step** — drifts, so two runs with different step groupings could disagree.
- **Variable `dt` from the caller** — the outcome would depend on how the caller slices time, which breaks reproducibility.
- **Wall clock with a time scale** — not deterministic.

## Consequences

- Simulated time is exact, so trace timestamps are stable integers that hash cleanly.
- Every duration in the engine is a multiple of `stepMs`. Events that happen between steps are resolved at the next step.
