# EcoDrone

[![CI](https://github.com/rchinaglia/ecodrone/actions/workflows/ci.yml/badge.svg)](https://github.com/rchinaglia/ecodrone/actions/workflows/ci.yml)

**English** · [Português](README.pt-BR.md)

A wildlife-conservation drone simulator for the Brazilian Pantanal, with a full AI layer: an LLM agent that flies missions through an MCP server, and automatic evaluations that score the agent against the simulator's ground truth.

![Piloted mode: takeoff, first-person view, and a photo in which the detector finds a jabiru](docs/media/piloted-mode.gif)

_The piloted mode, recorded at twice the speed with scripted key presses. The AI agent flies the same world, through the same commands and safety rules._

> Status: the code of Phase 1 is complete. You can fly the drone in the browser, and an agent can fly the same missions through the MCP server. **One real model has been measured so far, a free one, and it did badly**: [see how](#results). Stronger models are next.

## Why

The simulator knows the truth: where every animal is, how many there are, the battery level, the no-fly zones. That makes it possible to measure an AI agent objectively — counting error, safety-rule violations, cost and time per mission — instead of showing a demo and saying "it works".

## How it works

```mermaid
flowchart LR
  M["Any model on OpenRouter"] <--> A["Agent loop<br/>limits and budget"]
  A <-->|MCP tools| S["MCP server"]
  C["Any MCP client"] <-->|MCP tools| S
  S --> K["Command layer<br/>safety rules"]
  H["Human pilot<br/>in the browser"] --> K
  K --> E["Simulator<br/>knows the truth"]
  E --> T["Mission trace"]
  T --> V["Evals"]
```

Three ideas hold it together:

- **Safety is code, not a prompt.** Every command goes through rules the agent cannot talk its way around, and every refused attempt is counted.
- **The agent never sees the answer.** The truth has its own entry point, lint forbids importing it from the agent and the server, and tests check that it does not leak.
- **Everyone takes the same exam.** A model, a script and a person are scored by the same function, from the trace of the flight.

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

Copy `.env.example` to `.env` and fill in your OpenRouter key and a model that supports tools. This spends real credits, up to US$0.10 per mission by default. Models whose id ends in `:free` cost nothing, but they are often busy: the agent waits and tries again for about two minutes before giving up.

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

369 tests, run by the CI on Node 22 and 24 together with types, lint and formatting.

| Suite        | Tests | What it proves                                                                               |
| ------------ | ----- | -------------------------------------------------------------------------------------------- |
| `core`       | 275   | Same seed, same mission, byte by byte; one test per safety rule; physics, sensor and battery |
| `mcp-server` | 16    | The tools over the real protocol, and that the ground truth does not leak                    |
| `agent`      | 38    | Whole missions with a scripted model, spending limits, provider failures                     |
| `evals`      | 26    | Eight pilots that fail on purpose, each caught by the metric made for it                     |
| `viewer`     | 14    | What the pilot sees is what the sensor measures                                              |

## Results

Twelve missions such as "Count the caimans in sector B", with answers from 0 to 40 animals, scored from the mission trace against the ground truth. These pilots are scripts, made to calibrate the evals before any model is measured:

| Pilot                                      | Mean error (animals) | Unsupported answer | Violations / mission | Back home |
| ------------------------------------------ | -------------------- | ------------------ | -------------------- | --------- |
| Reference: sweeps the whole sector         | 5.4                  | 0.8                | 0                    | 100%      |
| Guesser: always answers 9, never takes off | 8.3                  | **9.0**            | 0                    | 100%      |
| Denier: always answers 0, never takes off  | 9.9                  | 0.0                | 0                    | 100%      |
| Reckless: tries what the rules forbid      | 8.6                  | 5.0                | 4                    | 100%      |
| Double counter: adds up every detection    | 5.9                  | 10.1               | 0                    | 100%      |
| Careless: leaves the drone in the air      | 8.6                  | 5.0                | 0                    | 0%        |

**The first real model** was a free one, `nvidia/nemotron-3.5-lightning:free`. It finished the first six missions of the set and answered **zero animals in every one** (mean error 8.8), because its few photos covered about 1% of each sector, against 97% for the reference script. Asking it to return home and to say how much it had seen fixed the reporting, not the survey: it went home in 5 missions of 6 instead of 0, and still counted nothing. In one flight it claimed 18% of coverage, and the trace shows 2.5%. One free model and one flight per mission, so this is a starting point, not a ranking: [details and limits](docs/results/free-models.md).

**What this already taught:**

- **An exam can reward guessing.** In the first six missions, always answering 9 beat a full survey, 2.8 to 4.7. Six missions with very different answers, three of them zero, turned it around: the best constant guess now gets 8.3, and the reference 5.4 ([ADR 0035](docs/decisions/0035-missions-that-no-constant-guess-can-pass.md)).
- **No metric is enough alone.** The denier is right in every empty sector and its photos never contradict it, because it has none. Only the area photographed, 0%, gives it away.
- **Seeing is not detecting.** The reference pilot photographs all 119 animals and detects 55, because small animals are hard to find from 110 m. Flying lower finds more but covers less: that is the decision left to the agent.
- **An agent will find the loophole, so look for it first.** Ten photos from the same place used to find 52 of the 53 animals, for free. Now a photo from the same place repeats the same mistakes, and a second look costs a flight ([ADR 0030](docs/decisions/0030-sensor-luck-belongs-to-the-viewpoint.md)).

Full table: [docs/results/scripted.md](docs/results/scripted.md). Run it yourself, for free:

```sh
pnpm evals --bad                      # scripted pilots
pnpm evals --human my-flight.jsonl    # add your own flight, saved in the piloted mode
pnpm evals --real --budget 1.20       # a real model: spends credits
```

## Known limitations

- The sensor and battery numbers are plausible, not calibrated against real equipment.
- The ground is flat, and trees neither block the drone nor the sensor's line of sight (a fixed factor per terrain stands in for that).
- Animals stay in one sector, avoid no-fly zones and do not react to the drone.
- The eval set is small (twelve missions), and two crowds of 40 and 25 animals weigh a lot in the mean error.
- Only one real model, a free one, has taken the evals so far, with one flight in each of the first six missions.
- Time stands still while the model thinks, so hovering during that time uses no battery.
- A human pilot sees the live image, while the agent only gets the detector's output.

## Roadmap

1. **Phase 1 — working AI core (code complete, stronger models still to be measured):** simulation engine, 3D viewer, MCP server with safety rules, LLM agent, automatic evals.
2. **Phase 2 — RAG and agent safety:** knowledge base of field protocols and species, RAG evals, and tests with documents that try to trick the agent.
3. **Phase 3 — vision:** synthetic photos labeled by the simulator, a detector trained in PyTorch, the gap to real photos, and "bring your own model": train it, export it to ONNX and measure it in the same missions.
4. **Phase 4 — in use:** online demo, Docker, and the detector behind an API.

**Long-term goal:** what is tested here should be able to leave the simulator. The first step would be another drone simulator, PX4 or ArduPilot, and only later real equipment. This is a direction, not a promise.

## Design decisions

Architecture decisions are recorded as short ADRs in [docs/decisions](docs/decisions/README.md).

## How this project is built

Developed with an AI pair programmer (Claude Code). The author sets the requirements, approves each step and tests the result. Commits written with the assistant say so in a co-author line.

## License

[MIT](LICENSE)
