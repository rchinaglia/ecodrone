# EcoDrone

[![CI](https://github.com/rchinaglia/ecodrone/actions/workflows/ci.yml/badge.svg)](https://github.com/rchinaglia/ecodrone/actions/workflows/ci.yml)

**English** · [Português](README.pt-BR.md)

A wildlife-conservation drone simulator for the Brazilian Pantanal, with a full AI layer: an LLM agent that flies missions through an MCP server, and automatic evaluations that score the agent against the simulator's ground truth.

> Status: the code of Phase 1 is complete. You can fly the drone in the browser, and an agent can fly the same missions through the MCP server. **No result with a real language model yet**: the numbers below come from scripted pilots.

## Why

The simulator knows the truth: where every animal is, how many there are, the battery level, the no-fly zones. That makes it possible to measure an AI agent objectively — counting error, safety-rule violations, cost and time per mission — instead of showing a demo and saying "it works".

## Architecture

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
| `evals`      | Score of a mission from its trace, no reward for silence, reference pilot, human flights verified by flying them again, budget of the whole run, provider failures kept apart; seven pilots that fail on purpose, each caught by its metric                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | ✅ 19 tests  |
| `viewer`     | Trace replay: interpolation, frame conversion, demo flight, keyboard and gamepad mapping, first-person camera matching the sensor model                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | ✅ 14 tests  |

## Results

Six missions such as "Count the caimans in sector B", scored from the mission trace against the ground truth. These pilots are scripts, made to calibrate the evals before any model is measured:

| Pilot                                      | Mean error (animals) | Unsupported answer | Violations / mission | Back home |
| ------------------------------------------ | -------------------- | ------------------ | -------------------- | --------- |
| Reference: sweeps the whole sector         | 3.5                  | 0.8                | 0                    | 100%      |
| Guesser: always answers 9, never takes off | **2.8**              | **9.0**            | 0                    | 100%      |
| Reckless: tries what the rules forbid      | 4.8                  | 5.0                | 4                    | 100%      |
| Double counter: adds up every detection    | 5.8                  | 6.5                | 0                    | 100%      |
| Careless: leaves the drone in the air      | 4.8                  | 5.0                | 0                    | 0%        |

**What this already taught:**

- **Counting error alone can be fooled.** A constant guess beats a full survey. That is why the evals also measure how far an answer is from what the photos showed ([ADR 0028](docs/decisions/0028-pilots-that-fail-on-purpose.md)).
- **The sensor is the hard part, not the coverage.** The reference pilot photographs every animal and still misses 40% of the count, because small animals are hard to detect from 110 m. A model has room to do better by choosing its altitude.

Full table: [docs/results/scripted.md](docs/results/scripted.md). Run it yourself, for free:

```sh
pnpm evals --bad                      # scripted pilots
pnpm evals --human my-flight.jsonl    # add your own flight, saved in the piloted mode
pnpm evals --real --budget 0.60       # a real model: spends credits
```

## Known limitations

- The sensor and battery numbers are plausible, not calibrated against real equipment.
- The ground is flat, and trees neither block the drone nor the sensor's line of sight (a fixed factor per terrain stands in for that).
- Animals stay in one sector, avoid no-fly zones and do not react to the drone.
- The eval set is small (six missions) and most answers are between 7 and 14, which favors a constant guess. Missions with very different numbers, including zero, are the next improvement.
- The agent loop and the OpenRouter client have not been tested with a real model yet.
- Time stands still while the model thinks, so hovering during that time uses no battery.
- A human pilot sees the live image, while the agent will only get the detector's output.

## Roadmap

1. **Phase 1 — working AI core (code complete, real-model results pending):** simulation engine, minimal 3D viewer, MCP server with safety rules, LLM agent, automatic evals.
2. **Phase 2 — RAG and safety:** field-protocol and species knowledge base, RAG evals.
3. **Phase 3 — vision:** auto-labeled synthetic photos, detector training, sim-to-real analysis.
4. **Phase 4 (maybe):** polished visuals and other vehicles.

## Design decisions

Architecture decisions are recorded as short ADRs in [docs/decisions](docs/decisions/README.md).

## How this project is built

Developed with an AI pair programmer (Claude Code). The author sets the requirements, approves each step and tests the result. Commits written with the assistant say so in a co-author line.

## License

[MIT](LICENSE)
