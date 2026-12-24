import { createSim, DEFAULT_SCENARIO, type Trace, type Vec2 } from "@ecodrone/core";
import { describe, expect, it } from "vitest";
import { photographedFraction } from "../src/index.js";

const AREA = { minX: 1000, minY: 0, maxX: 2000, maxY: 1000 };

/** A trace that has only photos, each one covering the given ground. */
function photos(...footprints: Vec2[][]): Trace {
  const { header } = createSim(DEFAULT_SCENARIO, 1).trace();
  const pose = { position: { x: 0, y: 0 }, altitude: 50, heading: 0, pitch: -90 };
  return {
    header,
    entries: footprints.map((footprint, i) => ({
      type: "photo",
      t: i,
      photo: { id: `photo-${String(i + 1)}`, t: i, pose, footprint, detections: [] },
      truth: { inFrame: [], sources: [] },
    })),
  };
}
const box = (x: number, y: number, w: number, h: number): Vec2[] => [
  { x, y },
  { x: x + w, y },
  { x: x + w, y: y + h },
  { x, y: y + h },
];

describe("photographed area", () => {
  it("is zero without photos and one when everything was seen", () => {
    expect(photographedFraction(photos(), AREA)).toBe(0);
    expect(photographedFraction(photos(box(0, -500, 5000, 5000)), AREA)).toBeCloseTo(1);
  });

  it("counts ground seen twice only once", () => {
    const one = photographedFraction(photos(box(1100, 100, 200, 100)), AREA);
    expect(one).toBeCloseTo(0.02);
    const twice = photos(box(1100, 100, 200, 100), box(1100, 100, 200, 100));
    expect(photographedFraction(twice, AREA)).toBeCloseTo(one);
    const overlapping = photos(box(1100, 100, 200, 100), box(1200, 100, 200, 100));
    expect(photographedFraction(overlapping, AREA)).toBeCloseTo(0.03);
    // One photo inside another, and two apart.
    const nested = photos(box(1100, 100, 200, 100), box(1150, 120, 50, 50));
    expect(photographedFraction(nested, AREA)).toBeCloseTo(0.02);
    const apart = photos(box(1600, 100, 100, 100), box(1100, 100, 100, 100));
    expect(photographedFraction(apart, AREA)).toBeCloseTo(0.02);
  });

  it("ignores ground outside the sector", () => {
    expect(photographedFraction(photos(box(900, 100, 200, 100)), AREA)).toBeCloseTo(0.01);
    expect(photographedFraction(photos(box(0, 0, 500, 500)), AREA)).toBe(0);
  });

  it("measures a photo taken at an angle", () => {
    const diamond = [
      { x: 1500, y: 400 },
      { x: 1600, y: 500 },
      { x: 1500, y: 600 },
      { x: 1400, y: 500 },
    ];
    expect(photographedFraction(photos(diamond), AREA)).toBeCloseTo(0.02, 4);
  });
});
