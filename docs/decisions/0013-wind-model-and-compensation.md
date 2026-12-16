# 0013. Wind as a pure function of time, with autopilot compensation

- Status: Accepted
- Date: 2026-12-16
- Step: 6

## Context

Wind makes the agent's planning matter: the same route takes longer and costs more battery upwind (step 7), and a strong gust can push the drone toward a no-fly zone (step 12). The wind has to be:

- reproducible from the seed;
- independent of who queries it and how often (the engine, the viewer, the evals);
- applied to the drone in a way that is precisely defined: in which states, and at which instant of a step.

## Decision

**Wind model (`Wind`).**

- A constant mean wind (speed, and the direction it comes from, in meteorological convention) plus gusts. Each gust has a start, a duration, an extra speed in [0, max] and a direction deviation in ±max. All of them are drawn from the wind's own stream, `rng.derive("wind")`.
- A gust adds a vector with a half-sine envelope: zero at its edges and peaking in the middle, so the wind never jumps.
- **The wind is a pure function of time.** `velocityAt(tMs)` depends only on the seed, the spec and `tMs`. The gust schedule is always generated in chronological order from t = 0, lazily, up to the latest time asked for, and kept. Asking for t = 60 000 first and then t = 1 000 gives exactly the same answers as the reverse order (a test checks this).
- **Default values for the Pantanal map (`PANTANAL_WIND`):** a 4 m/s mean wind from the north-east, and gusts of up to +4.5 m/s, lasting 2–6 s, separated by 5–25 s. The strongest possible wind (8.5 m/s) is well below the drone's 12 m/s airspeed. Winds stronger than the drone exist only in tests and, later, in specific scenarios.

**Effect on the drone (`Drone.step(dt, wind)`).**

- **Which states:** the wind acts only on horizontal motion and only while airborne: `taking_off`, `flying` and `landing`. It has no effect while `landed` (on the ground) and never changes vertical speed. Takeoff and landing are included because a real multicopter also drifts during them, and drift near a no-fly zone is exactly what the safety layer must see.
- **Compensation:** the drone behaves like a GPS autopilot. When flying to a target, it chooses the air velocity that keeps the straight ground track at the highest ground speed its airspeed allows: `s = u·w + √(A² − |w⊥|²)`, so it is slower upwind, faster downwind, and crabs into a crosswind. When hovering, taking off or landing, it holds its horizontal position. If the wind is too strong to hold the track or the position, the drone points into the wind at full airspeed and is pushed downwind. During takeoff and landing, the drift also moves the position being held.
- **When the wind is sampled:** once per step, at the **start** of the step: `drone.step(clock.dtSeconds, wind.velocityAt(clock.nowMs))`, then `clock.advance()`. This matches the explicit (forward Euler) integration the engine already uses, where the state at the start of a step drives the whole step. The sample is taken at an integer millisecond that is already in the trace, and the step never needs a time that has not happened yet.
- The snapshot exposes `airVelocity` and `groundVelocity`, for the battery model (step 7), the trace (step 9) and the piloted mode's HUD.

## Alternatives considered

- **A stateful `wind.step(dt)`** — the wind would depend on how often and in what order it is stepped, so the viewer or a second consumer could change the simulation.
- **Generating gusts on demand around the queried time** (for example, seeded by the time bucket) — order-independent too, but gusts could not span bucket boundaries naturally, and the schedule would be harder to inspect and test.
- **Wind simply added to the drone's air velocity, without compensation** — the drone would drift off every route and could fail to reach targets in moderate wind. Real drones do not behave like that, and the agent would be fighting the model instead of planning.
- **Sampling at the end or the middle of the step** — needs a time that has not been reached yet, and saves nothing at a 100 ms step.
- **A spatial wind field** — more realistic, but complexity without benefit for the evals.

## Consequences

- Missions stay reproducible: the same seed gives the same gusts, however the wind is queried.
- With the default wind, the drone always reaches its targets. Only travel time and, from step 7, battery use change.
- In test scenarios with wind stronger than the drone, it can be pushed back, off track or away from its landing spot. The safety layer (step 12) must evaluate positions after drift, not only commanded paths.
- The values `-0` and `+0` can both appear in velocities. They are numerically equal and serialize the same way in JSON, so traces and hashes are unaffected.
