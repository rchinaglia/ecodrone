# 0020. Piloted mode: a person flies through the agent's command layer

- Status: Accepted
- Date: 2026-12-23
- Step: 19

## Context

A score means more next to a reference. If a person flies the same missions as the AI agent, under the same rules and with the same metrics, the evals can answer "is the agent better than a human pilot?". For that the comparison must be fair, and flying must feel like flying a drone.

This step was done right after step 12, before the MCP server and the agent, because it only depends on the engine and lets a person test the world first.

## Decision

**The engine runs live in the browser.** `core` has no DOM and no clock of its own, so the page only calls `commands.step()` at the scenario's fixed 50 ms and interpolates between steps to draw. A test flight in the browser and its recreation in Node gave traces with the same hash.

**Same command layer, same rules, same trace.** The pilot uses `Commands`, like the agent will. New in the layer: `setSticks`, `step` and `submitReport` (one answer per mission).

**Sticks ask for a velocity over the ground**, in the drone's own frame, as in a GPS-assisted camera drone: up to 12 m/s, with 6 m/s² of acceleration. Centered sticks mean "stay there". Manual input lasts one step, so if the inputs stop, the drone stops.

**Geofence for manual flight.** A `goTo` can be checked before it starts; a stick cannot. So one property is kept at every step: _from the current velocity, the drone can brake to a stop inside the allowed area, 5 m from the limit_. A velocity that would break it is replaced by sliding along the limit, or by braking.

**Counting violations.** Holding the stick against a limit is one attempt until the pilot leaves it alone for 2 seconds. Otherwise one second of pushing would count as twenty violations, and people could not be compared with an agent that sends single commands.

**A mission can be recreated from its commands.** Stick positions are rounded to 0.05 before they are used, and each change is recorded. `recreate(trace)` flies the mission again and must give an identical trace. It also exposes an edited trace: changed photos or positions no longer match the commands.

**One camera.** The first-person view uses the optics and the pose from `core` (ADR 0018), and shows the whole photo frame and nothing else, with black bars if needed. A test draws 2000 random poses and points and compares the ones in frame: Three.js puts them in the same place of the image as the sensor model, within a millionth of the image size.

**Controls.** Gamepad in "mode 2" (left stick climbs and turns, right stick moves), the most common layout for drones, with a dead zone and softer response near the center. The keyboard uses physical key positions, so it does not depend on the layout.

## Alternatives considered

- **Sticks that set tilt angles** (as in racing drones): needs rigid-body physics and practice. Here piloting skill is not what is measured.
- **Recording positions only**: smaller, but the mission could be neither recreated nor verified.
- **Rejecting manual commands near a zone**: the drone would keep its last velocity and could still enter.
- **An invisible wall that stops the drone instantly**: simpler, but it would hide the pilot's braking distance.
- **A separate engine for the game**: two physics, no comparison.

## Consequences

- **The comparison is not perfectly even.** A person sees the live image, where every animal is drawn, while an agent only gets the detector's output. The pilot also sees the same detector output on every photo. This must be stated next to any human x AI result.
- Trees are decoration: the drone flies through them, and they are not what lowers the detection rate (the terrain factor is).
- Gamepad support was tested with simulated input only.
- The result screen computes the truth in the page. Step 13 will move it to the truth API.
