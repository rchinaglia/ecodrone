/**
 * 2D geometry on the local map plane.
 *
 * Coordinates are meters in a local frame: x grows east, y grows north, origin at the
 * south-west corner of the map. Over a few kilometers a flat plane is accurate enough
 * and keeps distances, speeds and tests readable.
 *
 * Safety-related checks are conservative: touching a polygon's edge counts as being
 * inside it, so a path that grazes a no-fly zone is treated as entering it.
 */

export interface Vec2 {
  readonly x: number;
  readonly y: number;
}

/** Simple polygon (no self-intersections), as a list of vertices; closing edge implied. */
export type Polygon = readonly Vec2[];

/** Axis-aligned rectangle. */
export interface Rect {
  readonly minX: number;
  readonly minY: number;
  readonly maxX: number;
  readonly maxY: number;
}

/** Tolerance in meters for "on the line" tests. Far below any distance that matters. */
export const EPSILON_M = 1e-9;

export function distance(a: Vec2, b: Vec2): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

/** z component of (b - a) x (c - a): > 0 if c is left of a->b, < 0 if right, 0 if collinear. */
export function cross(a: Vec2, b: Vec2, c: Vec2): number {
  return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
}

function orientation(a: Vec2, b: Vec2, c: Vec2): -1 | 0 | 1 {
  const value = cross(a, b, c);
  if (Math.abs(value) <= EPSILON_M) return 0;
  return value > 0 ? 1 : -1;
}

/** True if p lies on segment a-b (endpoints included), given that p is collinear with it. */
function withinSegmentBox(a: Vec2, b: Vec2, p: Vec2): boolean {
  return (
    p.x >= Math.min(a.x, b.x) - EPSILON_M &&
    p.x <= Math.max(a.x, b.x) + EPSILON_M &&
    p.y >= Math.min(a.y, b.y) - EPSILON_M &&
    p.y <= Math.max(a.y, b.y) + EPSILON_M
  );
}

export function isPointOnSegment(p: Vec2, a: Vec2, b: Vec2): boolean {
  return orientation(a, b, p) === 0 && withinSegmentBox(a, b, p);
}

/** True if segments p1-p2 and q1-q2 share at least one point (touching counts). */
export function segmentsIntersect(p1: Vec2, p2: Vec2, q1: Vec2, q2: Vec2): boolean {
  const o1 = orientation(p1, p2, q1);
  const o2 = orientation(p1, p2, q2);
  const o3 = orientation(q1, q2, p1);
  const o4 = orientation(q1, q2, p2);

  if (o1 !== o2 && o3 !== o4) return true;

  // Collinear or touching cases: an endpoint lies on the other segment.
  return (
    (o1 === 0 && withinSegmentBox(p1, p2, q1)) ||
    (o2 === 0 && withinSegmentBox(p1, p2, q2)) ||
    (o3 === 0 && withinSegmentBox(q1, q2, p1)) ||
    (o4 === 0 && withinSegmentBox(q1, q2, p2))
  );
}

function edges(polygon: Polygon): [Vec2, Vec2][] {
  return polygon.map((vertex, i) => [vertex, polygon[(i + 1) % polygon.length] as Vec2]);
}

/**
 * Point in polygon by ray casting: cast a ray to +x and count edge crossings (odd = inside).
 * Points on an edge or vertex count as inside.
 */
export function isPointInPolygon(p: Vec2, polygon: Polygon): boolean {
  let inside = false;
  for (const [a, b] of edges(polygon)) {
    if (isPointOnSegment(p, a, b)) return true;
    // Half-open rule on y (a.y > p.y) !== (b.y > p.y) counts a vertex on the ray once.
    if (a.y > p.y !== b.y > p.y) {
      const xAtY = a.x + ((p.y - a.y) * (b.x - a.x)) / (b.y - a.y);
      if (xAtY > p.x) inside = !inside;
    }
  }
  return inside;
}

/** True if any point of segment a-b is inside or on the polygon. */
export function segmentIntersectsPolygon(a: Vec2, b: Vec2, polygon: Polygon): boolean {
  if (isPointInPolygon(a, polygon) || isPointInPolygon(b, polygon)) return true;
  return edges(polygon).some(([e1, e2]) => segmentsIntersect(a, b, e1, e2));
}

export function distanceToSegment(p: Vec2, a: Vec2, b: Vec2): number {
  const lengthSq = (b.x - a.x) ** 2 + (b.y - a.y) ** 2;
  if (lengthSq === 0) return distance(p, a);
  const t = ((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / lengthSq;
  const k = Math.min(1, Math.max(0, t));
  return distance(p, { x: a.x + k * (b.x - a.x), y: a.y + k * (b.y - a.y) });
}

/** Distance from p to the polygon, 0 if p is inside it. */
export function distanceToPolygon(p: Vec2, polygon: Polygon): number {
  if (isPointInPolygon(p, polygon)) return 0;
  return Math.min(...edges(polygon).map(([a, b]) => distanceToSegment(p, a, b)));
}

/** Signed area by the shoelace formula: positive for counter-clockwise vertex order. */
export function signedArea(polygon: Polygon): number {
  let twice = 0;
  for (const [a, b] of edges(polygon)) {
    twice += a.x * b.y - b.x * a.y;
  }
  return twice / 2;
}

export function rectWidth(rect: Rect): number {
  return rect.maxX - rect.minX;
}

export function rectHeight(rect: Rect): number {
  return rect.maxY - rect.minY;
}

export function rectArea(rect: Rect): number {
  return rectWidth(rect) * rectHeight(rect);
}

export function rectCenter(rect: Rect): Vec2 {
  return { x: (rect.minX + rect.maxX) / 2, y: (rect.minY + rect.maxY) / 2 };
}

/** Closed containment: edges included. */
export function rectContains(rect: Rect, p: Vec2): boolean {
  return p.x >= rect.minX && p.x <= rect.maxX && p.y >= rect.minY && p.y <= rect.maxY;
}

/** True if the interiors overlap (sharing only an edge does not count). */
export function rectsOverlap(a: Rect, b: Rect): boolean {
  return a.minX < b.maxX && b.minX < a.maxX && a.minY < b.maxY && b.minY < a.maxY;
}

export function rectToPolygon(rect: Rect): Polygon {
  return [
    { x: rect.minX, y: rect.minY },
    { x: rect.maxX, y: rect.minY },
    { x: rect.maxX, y: rect.maxY },
    { x: rect.minX, y: rect.maxY },
  ];
}
