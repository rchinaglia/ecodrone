# 0023. Survey tools: enough to plan coverage, and tested against leaks

- Status: Accepted, amended by 0030
- Date: 2026-12-23
- Step: 15

## Context

The first plan had `goto_sector`, `take_photo`, `count_in_photo` and `report`. A sector is 1 km wide, and a photo from 120 m covers about 168 x 95 m. From the center of the sector alone, counting would be a guess, and the evals would measure luck.

A scripted flight showed that the mission is possible with free movement: 24 photos from 120 m cover the bay of sector B with 27% of the battery, and put 7 of its 9 caimans in frame.

## Decision

**Four more tools**: `get_map`, `goto_position`, `set_altitude` and `aim_camera`. The agent can plan its own coverage, and planning is what is measured.

**`get_map` tells what a real team knows before a flight**: home, sectors, terrain and no-fly zones. It says nothing about the animals.

**Taking a photo and analyzing it are separate.** `take_photo` returns the ground corners covered. `count_in_photo` runs the detector for one species, and returns each detection with its confidence and estimated position. In Phase 3 a trained detector can replace the second without touching the first.

**The answers do not solve the problem for the agent.** The tool does not merge detections from different photos, and does not discard doubtful ones. Positions are there, so avoiding double counting is possible, and it is the agent's job.

**`report` only confirms that it was received.** One report per mission.

**The truth must not leak, and tests check it in three ways:**

1. _Non-interference_: two worlds that differ only in animals the drone never saw give exactly the same answers, byte by byte.
2. A right and a wrong report get the same reply.
3. No animal id, no seed and no truth field appear in any answer, in the tool list or in the server's instructions.

**The server's instructions state facts, not strategy** (units, rules, the detector's weak points). Advice would make every agent look better and hide differences between models.

## Alternatives considered

- **Only the tools of the first plan**: the mission could not be done well by anyone.
- **A `survey_sector` tool that flies the whole pattern**: cheap in model calls, but the plan would be ours and not the agent's.
- **Photo and count in one call**: saves one model turn per photo. Worth revisiting if the real cost is too high.
- **Refusing false positives in the server**: only the ground truth knows which ones they are.
- **Only searching the answers for forbidden words**: a number can leak without a word. The non-interference test catches it.

## Consequences

- A careful survey takes dozens of model calls. Step 18 will measure what it costs.
- `count_in_photo` returns detections from neighboring sectors too, with the estimated sector of each one.
- The non-interference test covers one flight plan, so it is strong evidence, not a proof.
- Each photo is a new draw of the sensor, even from the same place, so repeating a photo finds animals the first one missed. A real detector tends to repeat its mistakes, so the simulated one rewards insistence more than it should.
