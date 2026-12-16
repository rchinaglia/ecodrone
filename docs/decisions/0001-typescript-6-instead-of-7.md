# 0001. TypeScript 6.0 instead of 7

- Status: Accepted
- Date: 2026-12-15
- Step: 1

## Context

The whole project is strict TypeScript. When the repository was created, the latest compiler was TypeScript 7 (the native port), but `typescript-eslint` 8.76 declares support only for `typescript >=4.8.4 <6.1.0`. Type-aware lint rules (`strictTypeChecked`) are part of the quality bar, and the engine's determinism rules ([0002](0002-lint-enforced-determinism.md)) live in ESLint.

## Decision

Pin `typescript@~6.0.3`, the last JavaScript-based release that `typescript-eslint` supports.

## Alternatives considered

- **TypeScript 7** — faster type checks, but outside the supported range of `typescript-eslint`: type-aware rules could break or silently misbehave.
- **TypeScript 7 for type checking and 6 for lint** — two compilers that can disagree, more to explain, little gain at this project size.
- **Drop type-aware lint** — loses rules such as `no-floating-promises`, which matter for the agent and the MCP server.

## Consequences

- Type checking is slower than with TS 7; irrelevant at the current size.
- Revisit when `typescript-eslint` supports TS 7. The upgrade should be a version bump plus fixing any new errors.
