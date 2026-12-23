# 0021. The ground truth has its own entry point

- Status: Accepted
- Date: 2026-12-23
- Step: 13

## Context

The evals need the right answer, and the agent must never see it. If any tool leaked the real count, every score would measure copying instead of skill. The pilot's result screen also computed the truth by itself, so there were two definitions of it.

## Decision

- **The truth is a separate module**, `@ecodrone/core/truth`, and the main entry point does not export it.
- **It reads only the mission trace.** Any mission can be scored later, whether an agent, a person or a test flew it.
- **The right answer** to "how many caimans are in sector B?" is the number of individuals that live there. Animals never leave their sector (ADR 0015), so it does not depend on the moment.
- **`surveyTruth` explains an error**, not only its size: animals never photographed (coverage), photographed but not detected (sensor), detected more than once (risk of double counting) and false positives.
- **Lint blocks the way.** In `mcp-server` and `agent`, importing the truth module fails, and so does importing what creates a `Simulation` or reads a trace. The only exception is the server's entry point, which creates the world and saves the trace.

## Alternatives considered

- **A method on `Simulation`**: whoever holds the simulation would hold the answers, and saved missions could not be scored.
- **Trusting code review**: a leak would be silent, and would make the results look better.
- **A separate package**: the same isolation with more setup. A second entry point is enough.

## Consequences

- `Simulation.animals()` still exists, because the viewer draws the animals. The server's tools never receive a `Simulation`.
- Lint covers imports, not data. Step 15 adds a test on what the tools really answer.
- Detections do not say which sector a false positive belongs to, so they are counted for the whole mission.
