import { describe, expect, it } from "vitest";
import {
  distance,
  isPointInPolygon,
  isPointOnSegment,
  rectArea,
  rectCenter,
  rectContains,
  rectsOverlap,
  rectToPolygon,
  segmentIntersectsPolygon,
  segmentsIntersect,
  signedArea,
  type Polygon,
  type Vec2,
} from "../src/geometry.js";

const v = (x: number, y: number): Vec2 => ({ x, y });

const square: Polygon = [v(0, 0), v(10, 0), v(10, 10), v(0, 10)];
// Concave "U" shape: notch between x=3..7 from y=3 up.
const uShape: Polygon = [
  v(0, 0),
  v(10, 0),
  v(10, 10),
  v(7, 10),
  v(7, 3),
  v(3, 3),
  v(3, 10),
  v(0, 10),
];

describe("distance", () => {
  it("is Euclidean", () => {
    expect(distance(v(0, 0), v(3, 4))).toBe(5);
  });
});

describe("isPointOnSegment", () => {
  it("includes interior points and endpoints", () => {
    expect(isPointOnSegment(v(5, 0), v(0, 0), v(10, 0))).toBe(true);
    expect(isPointOnSegment(v(10, 0), v(0, 0), v(10, 0))).toBe(true);
  });

  it("excludes collinear points beyond the ends and points off the line", () => {
    expect(isPointOnSegment(v(11, 0), v(0, 0), v(10, 0))).toBe(false);
    expect(isPointOnSegment(v(5, 0.1), v(0, 0), v(10, 0))).toBe(false);
  });
});

describe("segmentsIntersect", () => {
  it("detects a proper crossing", () => {
    expect(segmentsIntersect(v(0, 0), v(10, 10), v(0, 10), v(10, 0))).toBe(true);
  });

  it("rejects disjoint and parallel segments", () => {
    expect(segmentsIntersect(v(0, 0), v(1, 1), v(2, 2.5), v(3, 4))).toBe(false);
    expect(segmentsIntersect(v(0, 0), v(10, 0), v(0, 1), v(10, 1))).toBe(false);
  });

  it("counts touching at an endpoint (conservative)", () => {
    expect(segmentsIntersect(v(0, 0), v(5, 5), v(5, 5), v(10, 0))).toBe(true);
    expect(segmentsIntersect(v(0, 0), v(10, 0), v(5, 0), v(5, 5))).toBe(true);
  });

  it("handles collinear overlap and collinear gap", () => {
    expect(segmentsIntersect(v(0, 0), v(6, 0), v(4, 0), v(10, 0))).toBe(true);
    expect(segmentsIntersect(v(0, 0), v(3, 0), v(4, 0), v(10, 0))).toBe(false);
  });
});

describe("isPointInPolygon", () => {
  it("classifies inside and outside points of a square", () => {
    expect(isPointInPolygon(v(5, 5), square)).toBe(true);
    expect(isPointInPolygon(v(15, 5), square)).toBe(false);
    expect(isPointInPolygon(v(-1, -1), square)).toBe(false);
  });

  it("counts edges and vertices as inside", () => {
    expect(isPointInPolygon(v(10, 5), square)).toBe(true);
    expect(isPointInPolygon(v(0, 0), square)).toBe(true);
  });

  it("is not fooled by a ray passing exactly through a vertex", () => {
    // Ray from (-5, 10) to +x runs along the top edge and through two vertices.
    expect(isPointInPolygon(v(-5, 10), square)).toBe(false);
    // Diamond: the ray from (-1, 0) passes exactly through the side vertices (0, 0) and (4, 0).
    const diamond: Polygon = [v(0, 0), v(2, -2), v(4, 0), v(2, 2)];
    expect(isPointInPolygon(v(-1, 0), diamond)).toBe(false);
    expect(isPointInPolygon(v(1, 0), diamond)).toBe(true);
  });

  it("handles concave polygons", () => {
    expect(isPointInPolygon(v(1.5, 8), uShape)).toBe(true); // left arm
    expect(isPointInPolygon(v(5, 8), uShape)).toBe(false); // the notch
    expect(isPointInPolygon(v(5, 1), uShape)).toBe(true); // the base
  });

  it("does not depend on vertex order", () => {
    const clockwise = [...square].reverse();
    expect(isPointInPolygon(v(5, 5), clockwise)).toBe(true);
    expect(isPointInPolygon(v(15, 5), clockwise)).toBe(false);
  });
});

describe("segmentIntersectsPolygon", () => {
  it("detects a path that crosses the polygon with both ends outside", () => {
    expect(segmentIntersectsPolygon(v(-5, 5), v(15, 5), square)).toBe(true);
  });

  it("detects a path that ends inside", () => {
    expect(segmentIntersectsPolygon(v(-5, 5), v(5, 5), square)).toBe(true);
  });

  it("detects a path entirely inside (no edge crossing)", () => {
    expect(segmentIntersectsPolygon(v(2, 2), v(8, 8), square)).toBe(true);
  });

  it("counts grazing an edge or a vertex", () => {
    expect(segmentIntersectsPolygon(v(-5, 10), v(15, 10), square)).toBe(true);
    expect(segmentIntersectsPolygon(v(-5, 5), v(5, 15), square)).toBe(true); // through (0, 10)
  });

  it("ignores a path that misses", () => {
    expect(segmentIntersectsPolygon(v(-5, -5), v(15, -5), square)).toBe(false);
  });

  it("lets a path pass through the notch of a concave polygon", () => {
    expect(segmentIntersectsPolygon(v(5, 12), v(5, 4), uShape)).toBe(false);
    expect(segmentIntersectsPolygon(v(5, 12), v(5, 2), uShape)).toBe(true);
  });
});

describe("signedArea", () => {
  it("is positive for counter-clockwise and negative for clockwise", () => {
    expect(signedArea(square)).toBe(100);
    expect(signedArea([...square].reverse())).toBe(-100);
  });

  it("measures concave polygons", () => {
    expect(signedArea(uShape)).toBe(100 - 4 * 7);
  });
});

describe("Rect helpers", () => {
  const r = { minX: 0, minY: 0, maxX: 4, maxY: 2 };

  it("computes area and center", () => {
    expect(rectArea(r)).toBe(8);
    expect(rectCenter(r)).toEqual({ x: 2, y: 1 });
  });

  it("contains its edges", () => {
    expect(rectContains(r, v(4, 2))).toBe(true);
    expect(rectContains(r, v(4.01, 2))).toBe(false);
  });

  it("does not treat a shared edge as overlap", () => {
    expect(rectsOverlap(r, { minX: 4, minY: 0, maxX: 8, maxY: 2 })).toBe(false);
    expect(rectsOverlap(r, { minX: 3, minY: 1, maxX: 8, maxY: 2 })).toBe(true);
  });

  it("converts to a counter-clockwise polygon", () => {
    expect(signedArea(rectToPolygon(r))).toBe(8);
  });
});
