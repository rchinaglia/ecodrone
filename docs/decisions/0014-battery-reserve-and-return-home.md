# 0014. Battery model, return reserve and automatic return-to-home

- Status: Accepted
- Date: 2026-12-16
- Step: 7

## Context

Battery is what turns route planning into a real decision: the agent has to count the samples it needs and still come back. The model must react to wind (step 6), must be deterministic, and must protect the drone in the same way a real one does. That means rejecting commands that strand it, returning on its own when the energy runs low, and handling the case where even that fails. Every one of these moments has to be visible to the evals.

`BATTERY_LOW` was planned for the safety layer of step 12. It is brought forward here because the energy model is what defines it.

## Decision

**Power model** (`energy.ts`, pure functions):

```
P = hoverPowerW + airspeedPowerCoeff · |airVelocity|² + climbPowerPerMps · max(0, climbRate)
```

- Power depends on the speed **relative to the air**, not over the ground. Hovering costs 200 W, holding position against a wind costs more (the drone needs airspeed to stay put), and cruise at 12 m/s costs 279 W. A headwind does not raise the power at a given airspeed, but it lowers the ground speed, so each meter costs more energy.
- Climbing adds 50 W per m/s (350 W at 3 m/s). Descending costs only the hover term.
- Default battery: 100 Wh, which is about 30 minutes of hover.
- Each airborne step draws `P × dt` from the battery. No new random numbers are drawn.

**Simplification, stated plainly.** Real multicopters need slightly **less** power in moderate forward flight than in a hover, because moving through clean air gives the rotors extra lift (translational lift). The power curve is U-shaped: high in a hover, lowest at a moderate speed, high again at top speed. This model is monotonic instead: more airspeed always costs more. It is acceptable here because:

- the evals compare agents with each other (and with humans) **under the same model**, so a consistent bias does not change the ranking;
- the effects the agent must plan around are preserved: hovering costs energy, headwinds cost more per meter, climbing costs more than level flight, and far is more expensive than near;
- a monotonic, convex model keeps the estimates simple and conservative.

A U-shaped curve can replace `powerW` later without changing any caller.

**Return reserve.** Home is where the drone starts. `returnHomeEnergyWh` estimates the energy to fly the return route at the current altitude and then land, using the **last sampled wind** (the drone does not know future gusts). The estimate is multiplied by `1 + reserveMargin`, with a default margin of **20%**.

**Why a percentage and not a fixed amount.** The uncertainty grows with the length of the trip home: more time in the air means more exposure to gusts and to errors in the wind estimate. A fixed reserve, such as 5 Wh, would be far too large next to home (blocking reasonable short flights) and too small far away (where an error of 20% in a 25 Wh return is 5 Wh by itself). A percentage scales the safety margin with the risk.

**`BATTERY_LOW` as a value.** `takeOff`, `goTo` and `setAltitude` are rejected with `BATTERY_LOW`, and change nothing, when the energy now is less than (the command's own cost + the return from where it ends) × 1.2. `land` is never refused for battery reasons.

**Automatic return-to-home (RTH).** After every airborne step, if the energy left is at or below the return reserve, RTH starts. The drone flies the return route at its current altitude and lands at home. During RTH:

- the agent may only `land` (an emergency landing on the spot, which is a valid decision). Other commands get `BATTERY_LOW`;
- events are recorded: `rth_started` (with the energy left and the energy required) and `rth_ended`, with a reason: `landed_home`, `landed_by_agent` or `battery_depleted`.

**Safety net.** If the energy reaches zero anyway, for example because a headwind on the way home is much stronger than the estimate, the drone makes a **forced landing where it is**. It descends at its vertical speed and drifts with the wind, with no position hold and no further energy accounting. `battery_depleted` is recorded, `missionLost` becomes true (and stays true), and no command works afterwards.

**Events.** `step()` returns the events of the step, plus those raised by commands since the previous step. The drone does not know the time, so the simulation loop (step 9) timestamps them into the trace, where the evals count them.

**The return route is swappable.** RTH flies a `ReturnRoute`: a function `(from, home) → waypoints` passed in the drone's options. The default is a straight line home. The energy estimate uses the same function, so the plan and the estimate always agree.

## Alternatives considered

- **Power from ground speed** — a headwind would look cheaper (slower over the ground means less power), which is the opposite of reality.
- **A U-shaped (translational lift) power curve** — more realistic, but harder to explain and to estimate. It does not change the comparisons the evals make. Left as a later refinement.
- **A fixed energy reserve** — see above: wrong at both ends of the map.
- **Warning only, without automatic RTH** — the agent could hover the battery away. RTH is how real drones behave, and the number of RTH events becomes a metric.
- **A new `returning_home` state in the state machine** — RTH is "flying, with commands locked". An `emergency` field keeps the four-state machine of ADR 0011 intact.
- **Throwing or failing silently on depletion** — the mission must end in a defined, recorded way.

## Consequences

- Wind now costs energy, so the evals can measure whether an agent plans with margin.
- **In step 12, RTH must respect no-fly zones.** Today the return is a straight line and can cross one. Step 12 will pass a `ReturnRoute` that routes around the zones. The drone and the energy estimate need no other change, because both already take the route as a function.
- The estimates use the last sampled wind. A gust stronger than the drone makes the return impossible to estimate (infinite cost), which starts RTH at once. This never happens with the default wind (8.5 m/s at most), and it errs on the side of safety in strong-wind scenarios.
- Estimates treat horizontal and vertical legs as sequential, while the drone flies them at the same time. This slightly overestimates, which is the safe direction.
