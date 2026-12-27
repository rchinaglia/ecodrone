# 0017. A minimal viewer that replays traces

- Status: Accepted
- Date: 2026-12-23
- Step: 10

## Context

Numbers alone do not show why a mission went wrong. A person has to be able to watch it, including missions flown by CI or by an agent on another machine. Phase 1 allows only simple shapes.

## Decision

- **`packages/viewer`** uses Vite and Three.js. It opens a JSONL trace, or plays a built-in demo flight, with play, pause, a time slider, speeds and two views (following the drone, and from above).
- **The player only reads the trace.** It interpolates between samples (positions linearly, angles the short way around) and never decides what happens. The interpolation is a pure module, tested in Node.
- **One module (`coords.ts`) converts frames**: map (x east, y north, altitude) to scene (x, altitude, -y).
- **Ground areas are flat, drawn in order and without the depth buffer.** Coplanar surfaces several kilometers away would otherwise flicker (z-fighting).
- **A state change always records a frame.** The viewer's first test showed that a touchdown between two samples was missing from the trace. The simulation now records a frame whenever the drone's state changes, and the reference hash was updated for that reason.
- **The viewer has its own `tsconfig`** (DOM types, bundler resolution), so `core` still cannot use browser types by accident. CI type-checks and builds the viewer.

## Alternatives considered

- **Running the simulation live in the browser**: needed for the piloted mode (step 19), but a player must also work with traces that came from elsewhere.
- **React Three Fiber**: one more layer for a page with five controls.
- **A game engine (Unity, Godot)**: better graphics, but it cannot import the TypeScript engine directly.

## Consequences

- Any trace can be inspected without rerunning the mission.
- Rendering itself is checked by eye, not by automated tests. Only the pure parts have tests.
- Animals are drawn larger than life in this view, which is a map and not a photo.
