# 0004. No `exactOptionalPropertyTypes`

- Status: Accepted
- Date: 2026-12-15
- Step: 1

## Context

`exactOptionalPropertyTypes` makes `{ a?: number }` reject an explicit `{ a: undefined }`. It was enabled in the first draft of the strict config. Before the first commit it was tested against the two libraries the project depends on most: zod 4.6 and `@modelcontextprotocol/sdk` 1.32. Two common patterns failed:

1. Assigning a zod-parsed object (`{ gustSeed?: number | undefined }`) to a domain interface (`{ gustSeed?: number }`), which is the scenario pattern of step 9.
2. Passing an optional MCP tool argument on (`{ altitude }` where `altitude` may be `undefined`), which is the tool pattern of steps 14–15.

With the option off, the same code compiled with no errors.

## Decision

Remove `exactOptionalPropertyTypes`. Keep `noUncheckedIndexedAccess` and the rest of the strict settings.

## Alternatives considered

- **Keep it and work around it** with `z.exactOptional()` and conditional spreads (`...(x !== undefined && { x })`) at every boundary. It works, but it adds noise to exactly the files a reviewer reads first.

## Consequences

- "Missing" and "present but `undefined`" are not distinguished by the type system. This does not affect trace hashing: `JSON.stringify` omits `undefined` properties, so both serialize the same way.
- `noUncheckedIndexedAccess` still catches the more common simulation bug: reading an index that may not exist.
