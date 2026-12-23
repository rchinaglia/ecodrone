# EcoDrone

[![CI](https://github.com/rchinaglia/ecodrone/actions/workflows/ci.yml/badge.svg)](https://github.com/rchinaglia/ecodrone/actions/workflows/ci.yml)

**English** · [Português](README.pt-BR.md)

A wildlife-conservation drone simulator for the Brazilian Pantanal, with a full AI layer: an LLM agent that flies missions through an MCP server, and automatic evaluations that score the agent against the simulator's ground truth.

> Status: early development (Phase 1). The simulator works and you can fly it yourself in the browser. An agent can fly missions through the MCP server, so far only with a scripted model in the tests. Real models and the evals come next.

## Why

The simulator knows the truth: where every animal is, how many there are, the battery level, the no-fly zones. That makes it possible to measure an AI agent objectively — counting error, safety-rule violations, cost and time per mission — instead of showing a demo and saying "it works".

## Architecture (planned)

| Package      | Role                                                                                                   |
| ------------ | ------------------------------------------------------------------------------------------------------ |
| `core`       | Deterministic simulation engine (pure TypeScript, seeded RNG, fixed time step, no DOM)                 |
| `mcp-server` | Exposes the engine's command layer as MCP tools; the safety rules live in that layer, not in the agent |
| `agent`      | Tool-calling loop over OpenRouter, behind a `ChatModel` interface with a scripted fake                 |
| `evals`      | Runs missions in Node and compares the agent's results with ground truth                               |
| `viewer`     | Three.js replay of mission traces, and a piloted mode to fly missions by hand                          |

## Getting started

Requirements: Node.js 24 LTS (22.12+ works) and pnpm via Corepack.

```sh
corepack enable        # or prefix commands with: corepack pnpm
pnpm install
pnpm pilot             # fly a mission in the browser (keyboard or gamepad)
pnpm viewer            # replay a recorded mission
pnpm check             # typecheck + lint + format check + tests
```

### Fly a mission with a real model

Copy `.env.example` to `.env` and fill in your OpenRouter key and a model that supports tools. This spends real credits, up to US$0.10 per mission by default.

```sh
pnpm mission "Count the caimans in sector B" --seed 42
```

The logs go to `runs/`. Open `trace.jsonl` in `pnpm viewer` to watch the flight.

### Connect an MCP client

The server runs over stdio, one process per mission. For a client configured by JSON:

```json
{
  "mcpServers": {
    "ecodrone": {
      "command": "node",
      "args": ["--import", "tsx", "packages/mcp-server/src/main.ts", "--seed", "42"],
      "cwd": "/path/to/ecodrone"
    }
  }
}
```

Options: `--seed`, `--scenario file.json` and `--trace mission.jsonl`. The trace contains the ground truth, so keep it away from the agent. Start it with `node`, not `pnpm`, which writes its own lines to stdout.

## Tests

| Suite        | What it covers                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | Status       |
| ------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------ |
| `core`       | Seeded RNG (reference vector, determinism, derived streams, bounds), fixed-step clock, geometry (point in polygon, segment intersection, edge cases), map (sector tiling, terrain, no-fly zones on paths), drone (state machine, kinematics, exact arrival, determinism), wind (pure function of time, query-order independence, gusts, autopilot compensation, drift), battery (power from airspeed, return reserve, BATTERY_LOW, automatic return-to-home, forced landing), animals (habitat, one sector per animal, reproducible population), scenario validation, simulation facade and trace (reference hash, JSONL round trip), camera (projection, footprint, heading, gimbal) and sensor model (detection rate, false positives, hidden truth), command layer (one test per safety rule, record of attempts) and return route around no-fly zones, manual flight (sticks, geofence, random reckless pilot) and exact recreation of a mission from its trace, ground truth API (right answer, causes of a counting error), instruments available to agents | ✅ 263 tests |
| `mcp-server` | Tools over the real MCP protocol, in memory and as a child process over stdio: flight, battery, refusal of unsafe commands, saved trace, full survey (map, movement, photos, detections, report), and checks that the ground truth does not leak                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | ✅ 16 tests  |
| `agent`      | Scripted fake model, OpenRouter client without network: request and reply formats, cost required in every reply, errors inside a 200, retries, key kept out of errors; agent loop: a whole scripted mission through the MCP server, limits (steps, tokens, cost), mistakes returned to the model, failures; settings of the mission command, and a flight against a server in another process                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | ✅ 33 tests  |
| `evals`      | Score of a mission from its trace, no reward for silence, reference pilot, human flights verified by flying them again, budget of the whole run, provider failures kept apart; seven pilots that fail on purpose, each caught by its metric                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | ✅ 18 tests  |
| `viewer`     | Trace replay: interpolation, frame conversion, demo flight, keyboard and gamepad mapping, first-person camera matching the sensor model                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | ✅ 14 tests  |

## Results

No evaluation results yet.

## Known limitations

- The sensor and battery numbers are plausible, not calibrated against real equipment.
- The ground is flat, and trees neither block the drone nor the sensor's line of sight (a fixed factor per terrain stands in for that).
- Animals stay in one sector, avoid no-fly zones and do not react to the drone.
- The agent loop and the OpenRouter client have not been tested with a real model yet.
- Time stands still while the model thinks, so hovering during that time uses no battery.
- A human pilot sees the live image, while the agent will only get the detector's output.

## Roadmap

1. **Phase 1 — working AI core:** simulation engine, minimal 3D viewer, MCP server with safety rules, LLM agent, automatic evals.
2. **Phase 2 — RAG and safety:** field-protocol and species knowledge base, RAG evals.
3. **Phase 3 — vision:** auto-labeled synthetic photos, detector training, sim-to-real analysis.
4. **Phase 4 (maybe):** polished visuals and other vehicles.

## Design decisions

Architecture decisions are recorded as short ADRs in [docs/decisions](docs/decisions/README.md).

## How this project is built

Developed with an AI pair programmer (Claude Code). Every change is reviewed and committed by the author.

## License

[MIT](LICENSE)
