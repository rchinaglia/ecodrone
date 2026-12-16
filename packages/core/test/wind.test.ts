import { describe, expect, it } from "vitest";
import { Rng } from "../src/rng.js";
import { PANTANAL_WIND, Wind, type WindSpec } from "../src/wind.js";

const windStream = (seed = 7) => new Rng(seed).derive("wind");
const speed = (w: { x: number; y: number }) => Math.hypot(w.x, w.y);

const noGusts = (spec: WindSpec): WindSpec => ({
  ...spec,
  gusts: { ...spec.gusts, maxExtraSpeed: 0 },
});

describe("Wind direction convention", () => {
  it.each([
    [0, 0, -1], // from the north: blows toward the south (-y)
    [90, -1, 0], // from the east: blows toward the west (-x)
    [180, 0, 1], // from the south: blows north
    [270, 1, 0], // from the west: blows east
  ])("from %s° blows toward (%s, %s)", (fromDegrees, x, y) => {
    const wind = new Wind(noGusts({ ...PANTANAL_WIND, meanSpeed: 1, fromDegrees }), windStream());
    const v = wind.velocityAt(0);
    expect(v.x).toBeCloseTo(x, 12);
    expect(v.y).toBeCloseTo(y, 12);
  });
});

describe("Wind as a pure function of time", () => {
  it("same seed, same wind", () => {
    const a = new Wind(PANTANAL_WIND, windStream());
    const b = new Wind(PANTANAL_WIND, windStream());
    for (let t = 0; t <= 600_000; t += 100) expect(a.velocityAt(t)).toEqual(b.velocityAt(t));
  });

  it("different seeds, different gusts", () => {
    const a = new Wind(PANTANAL_WIND, windStream(1));
    const b = new Wind(PANTANAL_WIND, windStream(2));
    expect(a.gustsUntil(300_000)).not.toEqual(b.gustsUntil(300_000));
  });

  it("does not depend on query order: t=60000 before t=1000 equals the reverse", () => {
    const lateFirst = new Wind(PANTANAL_WIND, windStream());
    const late1 = lateFirst.velocityAt(60_000);
    const early1 = lateFirst.velocityAt(1_000);

    const earlyFirst = new Wind(PANTANAL_WIND, windStream());
    const early2 = earlyFirst.velocityAt(1_000);
    const late2 = earlyFirst.velocityAt(60_000);

    expect(late1).toEqual(late2);
    expect(early1).toEqual(early2);
    expect(lateFirst.gustsUntil(60_000)).toEqual(earlyFirst.gustsUntil(60_000));
  });

  it("does not depend on how often it is sampled", () => {
    const dense = new Wind(PANTANAL_WIND, windStream());
    for (let t = 0; t < 120_000; t += 100) dense.velocityAt(t);
    const sparse = new Wind(PANTANAL_WIND, windStream());
    for (const t of [119_900, 37_400, 0, 88_800]) {
      expect(sparse.velocityAt(t)).toEqual(dense.velocityAt(t));
    }
  });

  it("does not disturb other streams derived from the same seed", () => {
    const root = new Rng(7);
    const before = root.derive("animals").nextUint32();
    new Wind(PANTANAL_WIND, root.derive("wind")).velocityAt(600_000);
    expect(root.derive("animals").nextUint32()).toBe(before);
  });

  it("rejects negative or fractional times", () => {
    const wind = new Wind(PANTANAL_WIND, windStream());
    expect(() => wind.velocityAt(-1)).toThrow(RangeError);
    expect(() => wind.velocityAt(0.5)).toThrow(RangeError);
  });
});

describe("Gust schedule", () => {
  const wind = new Wind(PANTANAL_WIND, windStream());
  const gusts = wind.gustsUntil(3_600_000); // one simulated hour
  const g = PANTANAL_WIND.gusts;

  it("is chronological, non-overlapping and starts after t = 0", () => {
    expect(gusts.length).toBeGreaterThan(100);
    let previousEnd = 0;
    for (const gust of gusts) {
      expect(gust.startMs).toBeGreaterThan(previousEnd - 1);
      expect(gust.endMs).toBeGreaterThan(gust.startMs);
      previousEnd = gust.endMs;
    }
  });

  it("keeps gaps, durations, strength and deviation inside the spec", () => {
    let previousEnd = 0;
    for (const gust of gusts) {
      const gapS = (gust.startMs - previousEnd) / 1000;
      const durationS = (gust.endMs - gust.startMs) / 1000;
      expect(gapS).toBeGreaterThanOrEqual(g.minGapS - 0.001);
      expect(gapS).toBeLessThanOrEqual(g.maxGapS + 0.001);
      expect(durationS).toBeGreaterThanOrEqual(g.minDurationS - 0.001);
      expect(durationS).toBeLessThanOrEqual(g.maxDurationS + 0.001);
      expect(gust.extraSpeed).toBeGreaterThanOrEqual(0);
      expect(gust.extraSpeed).toBeLessThanOrEqual(g.maxExtraSpeed);
      expect(Math.abs(gust.deviationDeg)).toBeLessThanOrEqual(g.maxDeviationDeg);
      previousEnd = gust.endMs;
    }
  });

  it("returns exactly the mean wind outside gusts", () => {
    const first = gusts[0];
    if (first === undefined) throw new Error("expected at least one gust");
    const calm = new Wind(noGusts(PANTANAL_WIND), windStream()).velocityAt(0);
    expect(wind.velocityAt(first.startMs - 1)).toEqual(calm);
    expect(wind.velocityAt(first.endMs)).toEqual(calm);
  });

  it("ramps smoothly: no extra speed at the gust edges, peak in the middle", () => {
    const strong = gusts.find((x) => x.extraSpeed > 2);
    if (strong === undefined) throw new Error("expected a gust stronger than 2 m/s");
    const mean = PANTANAL_WIND.meanSpeed;
    const mid = Math.round((strong.startMs + strong.endMs) / 2);
    expect(speed(wind.velocityAt(strong.startMs))).toBeCloseTo(mean, 9);
    expect(speed(wind.velocityAt(mid))).toBeGreaterThan(mean + strong.extraSpeed * 0.8);
  });
});

describe("PANTANAL_WIND defaults", () => {
  it("stays in a realistic range and always below the drone's 12 m/s airspeed", () => {
    const wind = new Wind(PANTANAL_WIND, windStream());
    let max = 0;
    for (let t = 0; t <= 3_600_000; t += 100) max = Math.max(max, speed(wind.velocityAt(t)));
    expect(PANTANAL_WIND.meanSpeed).toBeGreaterThanOrEqual(3);
    expect(PANTANAL_WIND.meanSpeed).toBeLessThanOrEqual(6);
    expect(max).toBeGreaterThan(PANTANAL_WIND.meanSpeed);
    expect(max).toBeLessThanOrEqual(PANTANAL_WIND.meanSpeed + PANTANAL_WIND.gusts.maxExtraSpeed);
    expect(max).toBeLessThan(12);
  });
});

describe("Wind spec validation", () => {
  const base = PANTANAL_WIND;
  it.each<[string, WindSpec]>([
    ["negative mean speed", { ...base, meanSpeed: -1 }],
    ["non-finite direction", { ...base, fromDegrees: Number.NaN }],
    ["zero gap", { ...base, gusts: { ...base.gusts, minGapS: 0 } }],
    ["zero duration", { ...base, gusts: { ...base.gusts, minDurationS: 0 } }],
    ["max gap below min", { ...base, gusts: { ...base.gusts, maxGapS: 1 } }],
    ["negative gust speed", { ...base, gusts: { ...base.gusts, maxExtraSpeed: -1 } }],
  ])("rejects %s", (_name, spec) => {
    expect(() => new Wind(spec, windStream())).toThrow(RangeError);
  });
});
