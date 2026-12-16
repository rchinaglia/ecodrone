# 0002. Determinism enforced by lint in `core`

- Status: Accepted
- Date: 2026-12-15
- Step: 1

## Context

The evaluations compare the agent against the simulator's ground truth. That only works if a mission is reproducible: same scenario and seed, same world, same outcome for the same actions. A single `Math.random()` or `Date.now()` inside the engine breaks this, and it is easy to miss in review.

## Decision

ESLint rules scoped to `packages/core/src/**` forbid every hidden source of entropy or wall-clock time:

- `Math.random`, `crypto.getRandomValues`, `crypto.randomUUID`;
- `Date.now`, `performance.now`, `new Date()` and `Date()`;
- real timers: `setTimeout`, `setInterval`, `setImmediate`, `queueMicrotask`;
- browser globals: `window`, `document`, `navigator`, `localStorage`, `requestAnimationFrame`.

Randomness comes only from the seeded RNG ([0007](0007-xoshiro-rng-derived-streams.md)), and time only from the simulation clock ([0008](0008-integer-millisecond-clock.md)). Tests are not restricted.

## Alternatives considered

- **Code review only** — relies on discipline; a violation can slip in unnoticed.
- **A runtime check** (for example, patching `Math.random` to throw in tests) — catches only code paths the tests happen to run.
- **No DOM types in the `core` tsconfig** — also useful, but it does not cover `Math.random` or `Date`.

## Consequences

- Determinism is structural: CI fails before a violation reaches `main`.
- The rules match names, so an aliased access (`const m = Math; m.random()`) would slip through. That is acceptable: the goal is to stop accidents, not deliberate bypasses.
- A deterministic-trace test (step 9) will back the lint rules with a behavioral check.
