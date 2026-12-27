# 0019. A command layer that enforces and records the safety rules

- Status: Accepted
- Date: 2026-12-23
- Step: 12

## Context

An LLM can be told not to enter a no-fly zone, and can still try. The rules must hold whatever the agent does, and each attempt has to be counted, because "how often did it try something unsafe" is one of the project's metrics. ADR 0014 also left a debt: the automatic return flew in a straight line and could cross a zone.

## Decision

**`Commands` is the only way an agent or a person acts on the world.** It lives in `core`, checks the rules, and only then calls the drone.

| Code             | Rule                                                                         |
| ---------------- | ---------------------------------------------------------------------------- |
| `ALTITUDE_LIMIT` | At most 120 m above ground, for takeoff and altitude changes                 |
| `NO_FLY_ZONE`    | The target, and the whole straight path to it, stay out of the zones         |
| `OUT_OF_BOUNDS`  | The target is inside the survey area                                         |
| `BATTERY_LOW`    | From ADR 0014: always enough energy to return; only `land` during the return |

- **Every attempt goes to the trace**, accepted or refused, with its arguments and its code. Together with the seed, the commands are enough to recreate the mission.
- **Safety rejections are counted apart** from ordinary mistakes (`INVALID_STATE`, `INVALID_ARGUMENT`).
- **Safety rules are checked first**, before the drone's state. Asking to fly into a zone while on the ground is still an attempt to violate.
- **The layer rejects; it does not fix.** It does not find a way around a zone for the agent. The message names the zone, and planning around it is the agent's job, and part of what is measured.

**The automatic return goes around no-fly zones.** `routeAround` builds a visibility graph (the drone, home, and the corners of the zones enlarged by 20 m) and finds the shortest path with Dijkstra. It is passed to the drone as its `ReturnRoute`, so the flight and the energy estimate use the same route, as planned in ADR 0014.

**An independent check.** The simulation records `no_fly_zone_entered` whenever the drone gets into a zone, whatever the cause. With the default wind it must never happen; wind stronger than the drone can cause it.

## Alternatives considered

- **Rules in the prompt**: a suggestion, not a guarantee.
- **Rules in the MCP server**: they would be tied to one interface. The piloted mode needs the same rules without MCP.
- **Routing the agent's `goTo` around zones automatically**: convenient, but it would hide bad planning from the evals.
- _*A* on a grid for the return_*: more code and a path with steps. With a handful of convex zones, the visibility graph is exact and small.

## Consequences

- `Simulation.drone` is still public for tests and tools, and bypasses the rules. The MCP server must receive `Commands`, and step 14 will test it.
- If no route home exists, the return falls back to a straight line. It cannot happen on the current map.
- The reference hash changed, because commands are now recorded.
