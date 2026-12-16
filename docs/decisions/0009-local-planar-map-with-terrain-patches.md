# 0009. Local planar map with terrain patches

- Status: Accepted
- Date: 2026-12-16
- Step: 4

## Context

The engine needs a map for three things: missions are phrased per sector ("count the caimans in sector B"), animals choose a habitat by terrain (step 8), and the camera's detection chance depends on vegetation where the animal stands (step 11). The map is fictional and a few kilometers wide.

## Decision

- **Coordinates:** meters in a flat local frame (x east, y north, origin at the south-west corner).
- **Sectors:** six axis-aligned 1 km × 1 km rectangles (A–F) that tile a 3 km × 2 km map. Each sector owns its west and south edges, and the map's east and north edges belong to the sectors that touch them, so every point on the map has exactly one sector.
- **Terrain:** a default terrain (grassland) plus an ordered list of polygon patches (water, forest), where the last matching patch wins. Terrain is a property of a point, not of a sector.
- **Geometry:** written in the project (about 150 lines), covered by tests for the tricky cases (rays through vertices, concave polygons, collinear segments).

## Alternatives considered

- **Latitude and longitude** — needs geodesic formulas for something a flat plane does to well under 0.1% error at this scale, and makes tests hard to read.
- **One terrain per sector** (as first sketched in the plan) — simpler, but caimans would exist only in "water sectors", and the camera's vegetation model would be per sector instead of per animal. The point-based model costs one extra function.
- **A raster (grid) of terrain cells** — easy lookups, but resolution and memory become parameters, and polygons are easier to draw, test and render in the viewer.
- **A geometry library (turf.js and similar)** — a dependency for a handful of functions, and less explainable.

## Consequences

- Sector membership, terrain and no-fly checks are pure functions of the map and a point, which makes them easy to test and reuse in the viewer.
- The map is a plain data object, ready to be moved into a zod-validated scenario in step 9.
- The geometry tolerance is an absolute 1e-9 (in m²), which suits a meter-scale map and would need revisiting for very different scales.
