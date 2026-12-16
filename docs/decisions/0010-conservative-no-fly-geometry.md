# 0010. Conservative no-fly geometry

- Status: Accepted
- Date: 2026-12-16
- Step: 4

## Context

No-fly zones are enforced by the engine, not by the agent (step 12), and every rejected attempt is counted by the evals. The geometry therefore has to answer two questions without ambiguity: is this point in a zone, and does this straight flight path touch a zone? Boundary cases (on an edge, through a vertex, grazing a corner) are where naive implementations disagree.

## Decision

- A point **on an edge or a vertex counts as inside**.
- A path is checked as a **segment**, not only by its endpoints. It violates a zone if either endpoint is inside or if it intersects any edge, touching included.
- Point-in-polygon uses ray casting with a half-open rule on y, so a ray that passes exactly through a vertex is counted once.

## Alternatives considered

- **Check only the destination** — a flight from D to F would pass straight through the nesting colony in E without any violation being recorded.
- **Boundary counts as outside** — allows paths that skim a zone's edge. For a safety rule, a false alarm is cheaper than a missed violation.
- **A buffer distance around each zone** — realistic, but it is a policy decision that belongs in the safety layer (step 12), where it can be applied by growing the polygon.

## Consequences

- An agent cannot "sneak" past a zone by flying along its edge or by choosing destinations just outside it.
- The pathfinding burden is on the agent: it must plan detours (for example, via a waypoint). This is intended, because it is part of what the evals measure.
- Tests pin down each boundary case, so a refactor cannot silently loosen the rule.
