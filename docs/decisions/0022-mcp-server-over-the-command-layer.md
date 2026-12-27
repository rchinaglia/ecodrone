# 0022. The MCP server is a thin translator over the command layer

- Status: Accepted
- Date: 2026-12-23
- Step: 14

## Context

The agent acts on the simulated world through MCP (Model Context Protocol), so that any compatible client can fly the drone, whatever model is behind it. The server decides what the agent can do, what it can see, and how time passes between two calls.

## Decision

**TypeScript, with the official SDK version 2** (`@modelcontextprotocol/server`, pinned at 2.6.0). The engine is imported directly, with no bridge between languages.

**The server receives only `Commands`.** It holds no `Simulation`, so it can neither skip a safety rule nor reach the ground truth. `Commands` gained what a pilot's instruments show: telemetry, the map, the photos, and `runUntilIdle`.

**Time passes only inside tool calls.** A flight tool runs the simulation until the drone has nothing left to do, so every answer finds it hovering or on the ground. The same calls always give the same mission, however long the model takes to think.

**Unsafe values are not blocked by the schema.** The schema of `takeoff` checks the type, not the 120 m limit. A limit there would refuse the call before the command layer sees it, and the attempt would not be counted.

**Every answer is one JSON object** with `ok`, the drone's status, and, on failure, a `code` and a `message`. Errors caused by the agent use `isError`, so the model can read them and correct itself.

**An automatic return runs to its end within the same call.** The answer has the code `INTERRUPTED` and tells what happened. The agent finds the drone on the ground at home.

**stdio is the transport**, one process per mission, and stdout belongs to the protocol. Tests use an in-memory transport, plus one test with a real child process.

## Alternatives considered

- **SDK version 1** (`@modelcontextprotocol/sdk`), named in the original plan: still maintained, but version 2 is the current stable line, and its server does not pull in web frameworks we do not use.
- **Python (FastMCP)**: the engine would need a port or a bridge.
- **HTTP transport**: useful for a remote server. Here the client starts the server on the same machine.
- **Commands that return at once, with a `wait` tool**: closer to a real drone, but it costs many more model calls and leaves room for races.
- **Real time**: the result would depend on the speed of the model and of the network.
- **Stopping at the start of an automatic return**, to let the agent land on the spot: more choices in a rare case, and an extra tool to let time pass.

## Consequences

- The time the model spends thinking uses no battery. A real drone would keep hovering, so battery results are optimistic.
- The server runs from source with `tsx`, a new development dependency. The install script of its `esbuild` dependency stays disabled.
- `pnpm` prints its own lines to stdout, which would corrupt the protocol: clients must start the server with `node` directly, as shown in the README.
- The saved trace contains the ground truth. Whoever connects an agent with access to files must keep the trace out of its reach.
