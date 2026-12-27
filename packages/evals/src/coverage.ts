import type { Rect, Trace, Vec2 } from "@ecodrone/core";

/** Height of the strips the area is measured in, m. */
const STRIP_M = 1;

type Interval = readonly [from: number, to: number];

/** Where a horizontal line crosses the inside of a polygon. */
function crossings(polygon: readonly Vec2[], y: number): Interval[] {
  const xs: number[] = [];
  polygon.forEach((a, i) => {
    const b = polygon[(i + 1) % polygon.length] ?? a;
    if (a.y > y !== b.y > y) xs.push(a.x + ((y - a.y) * (b.x - a.x)) / (b.y - a.y));
  });
  xs.sort((a, b) => a - b);
  return xs.flatMap((from, i): Interval[] => {
    const to = xs[i + 1];
    return i % 2 === 0 && to !== undefined ? [[from, to]] : [];
  });
}

/** Total length covered by at least one interval, inside [min, max]. */
function unionLength(intervals: readonly Interval[], min: number, max: number): number {
  let total = 0;
  let reached = min;
  for (const [from, to] of [...intervals].sort((a, b) => a[0] - b[0])) {
    const end = Math.min(to, max);
    if (end > reached) {
      total += end - Math.max(from, reached);
      reached = end;
    }
  }
  return total;
}

/**
 * Fraction of an area that was inside at least one photo, 0..1. Ground photographed twice
 * counts once, and ground outside the area does not count. It says nothing about how well
 * the ground was seen: from high up a photo covers more and the detector misses more.
 */
export function photographedFraction(trace: Trace, { minX, minY, maxX, maxY }: Rect): number {
  const footprints = trace.entries.flatMap((e) => (e.type === "photo" ? [e.photo.footprint] : []));
  const strips = Math.ceil((maxY - minY) / STRIP_M);
  let covered = 0;
  for (let i = 0; i < strips; i++) {
    const y = minY + ((i + 0.5) * (maxY - minY)) / strips;
    covered += unionLength(
      footprints.flatMap((polygon) => crossings(polygon, y)),
      minX,
      maxX,
    );
  }
  return covered / strips / (maxX - minX);
}
