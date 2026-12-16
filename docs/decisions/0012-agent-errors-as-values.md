# 0012. Agent-caused errors are values; programming errors throw

- Status: Accepted
- Date: 2026-12-16
- Step: 5

## Context

Two kinds of things can go wrong in the engine:

1. **The agent asks for something invalid:** `goTo` while landed, or a negative altitude. This is expected behavior from an LLM. It has to be reported back to the agent (so it can recover) and counted by the evals.
2. **The program itself is wrong:** a non-positive `dt`, or a drone spec with zero speed. This is a bug in our code or scenario, and it should stop everything loudly.

Using exceptions for both would mix "the agent made a mistake" with "the simulator is broken". Every caller would need a `try/catch` that tells them apart.

## Decision

- Commands return a `CommandResult`: `{ ok: true }` or `{ ok: false, code, message }`, with a machine-readable `code` (`INVALID_STATE`, `INVALID_ARGUMENT`). A rejected command leaves the state unchanged.
- Programming and configuration errors throw `RangeError`.
- The `code` union will grow with the safety layer (step 12): `BATTERY_LOW`, `NO_FLY_ZONE`, `ALTITUDE_LIMIT`.

## Alternatives considered

- **Throw for everything** — the MCP server would have to catch and classify exceptions, and an unexpected bug could be mistaken for an agent error (or the reverse).
- **Return values for everything** — every internal call would have to check results for conditions that only a bug can cause, and bugs could be silently ignored.

## Consequences

- The MCP server (steps 14–15) can map a `CommandResult` straight to a tool response, and the evals can count rejections by `code`.
- Tests assert both halves: a rejected command returns its code and changes nothing, and an invalid `dt` throws.
