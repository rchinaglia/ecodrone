# 0026. `pnpm mission` flies with the simulator in another process

- Status: Accepted
- Date: 2026-12-23
- Step: 18

## Context

The agent loop, the MCP server and the OpenRouter client existed, but nobody could fly a mission with a real model. This command is the first one that spends money.

## Decision

- **Two processes.** The command starts the MCP server as a child process and talks to it over stdio. The agent shares no memory with the simulator, so this is the strongest separation from the ground truth, and the same path any other MCP client uses.
- **The server does not receive the API key.** The MCP client passes only a short list of basic environment variables to the child process.
- **The key comes from the environment only**, usually from `.env`, which Git ignores. There is no option to type it, because command lines stay in the shell's history.
- **There is always a budget.** US$0.10 per mission unless another is chosen. An invalid budget is an error, not "no limit".
- **Two files per mission**, in `runs/` (ignored by Git): `agent.jsonl`, written line by line, and `trace.jsonl`, which the viewer opens.
- **Exit code**: 0 if the agent finished, 1 if it was stopped, 2 for a mistake in the command.

## Alternatives considered

- **Server in the same process**: faster to start, and it is what the evals do, but the agent program would hold the ground truth in memory.
- **A default model**: names and prices change. The choice should be conscious.
- **Printing the right answer at the end**: a mission in free text has no structured question to compare. Scoring is the job of the evals.

## Consequences

- Tested with the fake model against a real server process. **Not yet run with a real model**: it needs the author's key.
- To confirm in the first real run: the reply format, the unit of `usage.cost`, and the cost of a whole mission.
