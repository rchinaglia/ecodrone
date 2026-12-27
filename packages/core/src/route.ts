import type { ReturnRoute } from "./energy.js";
import {
  distance,
  isPointInPolygon,
  segmentIntersectsPolygon,
  signedArea,
  type Polygon,
  type Vec2,
} from "./geometry.js";
import { isInsideMap, type WorldMap } from "./map.js";

/**
 * Shortest route around no-fly zones: a visibility graph (start, goal and the corners of the
 * zones, connected when the straight line between them is clear) searched with Dijkstra.
 */

/** Distance kept from the zones, m. */
export const ZONE_CLEARANCE_M = 20;

/** Move every edge outward by `margin` and return the polygon formed by the new edges. */
export function inflatePolygon(polygon: Polygon, margin: number): Polygon {
  const sign = signedArea(polygon) > 0 ? 1 : -1;
  const n = polygon.length;
  const normal = (i: number): Vec2 => {
    const a = polygon[i % n] as Vec2;
    const b = polygon[(i + 1) % n] as Vec2;
    const length = distance(a, b);
    return { x: (sign * (b.y - a.y)) / length, y: (-sign * (b.x - a.x)) / length };
  };
  return polygon.map((vertex, i) => {
    // The corner moves along the bisector so that both of its edges move by `margin`.
    const p = normal(i + n - 1);
    const q = normal(i);
    const k = margin / (1 + p.x * q.x + p.y * q.y);
    return { x: vertex.x + (p.x + q.x) * k, y: vertex.y + (p.y + q.y) * k };
  });
}

interface Obstacles {
  readonly zones: readonly { readonly exact: Polygon; readonly buffered: Polygon }[];
  readonly corners: readonly Vec2[];
}

/** The return estimate asks for a route at every step, so this is computed once per map. */
const obstaclesByMap = new WeakMap<WorldMap, Obstacles>();

function obstaclesOf(map: WorldMap): Obstacles {
  let obstacles = obstaclesByMap.get(map);
  if (obstacles === undefined) {
    obstacles = {
      zones: map.noFlyZones.map(({ polygon }) => ({
        exact: polygon,
        buffered: inflatePolygon(polygon, ZONE_CLEARANCE_M),
      })),
      corners: map.noFlyZones
        // One meter outside the buffer, so that routes along its edge do not touch it.
        .flatMap(({ polygon }) => inflatePolygon(polygon, ZONE_CLEARANCE_M + 1))
        .filter((p) => isInsideMap(map, p)),
    };
    obstaclesByMap.set(map, obstacles);
  }
  return obstacles;
}

/**
 * Waypoints from `from` to `to` (excluded and included), or undefined if there is no way.
 * An endpoint closer to a zone than the clearance is accepted, as long as it is outside the
 * zone itself: the drone must be able to leave from wherever it legally is.
 */
export function routeAround(map: WorldMap, from: Vec2, to: Vec2): readonly Vec2[] | undefined {
  const { zones, corners } = obstaclesOf(map);
  const isClear = (a: Vec2, b: Vec2): boolean =>
    zones.every(({ exact, buffered }) => {
      const nearZone = isPointInPolygon(a, buffered) || isPointInPolygon(b, buffered);
      return !segmentIntersectsPolygon(a, b, nearZone ? exact : buffered);
    });
  if (isClear(from, to)) return [to];

  const open = [from, ...corners, to].map((point) => ({
    point,
    cost: point === from ? 0 : Infinity,
    previous: undefined as Vec2[] | undefined,
  }));
  while (open.length > 0) {
    open.sort((a, b) => a.cost - b.cost);
    const node = open.shift();
    if (node === undefined || node.cost === Infinity) return undefined;
    const path = node.point === from ? [] : [...(node.previous ?? []), node.point];
    if (node.point === to) return path;
    for (const other of open) {
      const cost = node.cost + distance(node.point, other.point);
      if (cost < other.cost && isClear(node.point, other.point)) {
        other.cost = cost;
        other.previous = path;
      }
    }
  }
  return undefined;
}

/** Return-to-home route that respects no-fly zones. Straight line only if nothing else works. */
export function returnRouteAvoidingZones(map: WorldMap): ReturnRoute {
  return (from, home) => routeAround(map, from, home) ?? [home];
}
