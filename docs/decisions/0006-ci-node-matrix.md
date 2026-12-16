# 0006. CI matrix on Node 22 and 24

- Status: Accepted
- Date: 2026-12-15
- Step: 2

## Context

`package.json` declares `engines.node >=22.12.0` (the minimum of Vitest 5), and `.nvmrc` pins Node 24, the active LTS used in development. A version promise that CI never runs is only a guess.

## Decision

The CI job runs on `ubuntu-latest` with a matrix of Node 22 and 24, using `fail-fast: false` so that a failure on one version does not hide the result of the other. Each check (typecheck, lint, format, test) is a separate step, so the failing one is visible at a glance.

## Alternatives considered

- **Node 24 only** — simpler, but `engines` would make an untested claim.
- **Also Windows** — doubles CI time. Development already happens on Windows, and line endings are normalized ([0003](0003-lf-line-endings.md)).
- **A pnpm store cache** — installation takes seconds today. Caching requires pnpm to exist before `setup-node`, which would tie the pnpm shim to the runner's Node instead of the matrix Node.

## Consequences

- Both supported Node versions are proven on every push.
- When Node 22 leaves maintenance (April 2027), drop it from the matrix and raise `engines` in the same commit.
