import { describe, expect, it } from "vitest";
import { DEFAULT_DRONE_SPEC } from "../src/drone.js";
import {
  assertBatterySpec,
  cruiseEnergyWh,
  DEFAULT_BATTERY_SPEC,
  energyWh,
  powerW,
  returnHomeEnergyWh,
  routeEnergyWh,
  straightLineHome,
  verticalEnergyWh,
  withReserve,
  type ReturnRoute,
} from "../src/energy.js";
import type { Vec2 } from "../src/geometry.js";

const v = (x: number, y: number): Vec2 => ({ x, y });
const spec = DEFAULT_DRONE_SPEC;
const B = DEFAULT_BATTERY_SPEC;
const CALM = v(0, 0);

// Hand-computed reference values for the default spec.
const HOVER_W = 200;
const CRUISE_W = 200 + 0.55 * 12 * 12; // 279.2 W at 12 m/s airspeed
const CLIMB_W = 200 + 50 * 3; // 350 W climbing at 3 m/s

describe("powerW", () => {
  it("hover, cruise and climb match the hand-computed values", () => {
    expect(powerW(B, 0, 0)).toBe(HOVER_W);
    expect(powerW(B, 12, 0)).toBeCloseTo(CRUISE_W, 12);
    expect(powerW(B, 0, 3)).toBe(CLIMB_W);
  });

  it("descending costs only the hover term", () => {
    expect(powerW(B, 0, -3)).toBe(HOVER_W);
  });

  it("holding position against wind costs more than hovering in calm air", () => {
    expect(powerW(B, 5, 0)).toBeCloseTo(200 + 0.55 * 25, 12); // 213.75 W
  });
});

describe("energyWh", () => {
  it("converts W x s to Wh", () => {
    expect(energyWh(3600, 1)).toBe(1);
    expect(energyWh(HOVER_W, 60)).toBeCloseTo(3.3333333, 6);
  });

  it("gives about 30 minutes of hover on a full default battery", () => {
    expect((B.capacityWh / HOVER_W) * 60).toBe(30);
  });
});

describe("cruiseEnergyWh", () => {
  it("calm air: 1200 m at 12 m/s takes 100 s at 279.2 W", () => {
    expect(cruiseEnergyWh(spec, v(0, 0), v(1200, 0), CALM)).toBeCloseTo(
      energyWh(CRUISE_W, 100),
      12,
    );
  });

  it("headwind costs more per meter, tailwind less", () => {
    const calm = cruiseEnergyWh(spec, v(0, 0), v(1200, 0), CALM);
    const head = cruiseEnergyWh(spec, v(0, 0), v(1200, 0), v(-4, 0)); // 8 m/s ground, 150 s
    const tail = cruiseEnergyWh(spec, v(0, 0), v(1200, 0), v(4, 0)); // 16 m/s ground, 75 s
    expect(head).toBeCloseTo(energyWh(CRUISE_W, 150), 12);
    expect(tail).toBeCloseTo(energyWh(CRUISE_W, 75), 12);
    expect(head).toBeGreaterThan(calm);
    expect(tail).toBeLessThan(calm);
  });

  it("is zero for no distance and Infinity when the wind is stronger than the drone", () => {
    expect(cruiseEnergyWh(spec, v(5, 5), v(5, 5), CALM)).toBe(0);
    expect(cruiseEnergyWh(spec, v(0, 0), v(1000, 0), v(-15, 0))).toBe(Infinity);
  });
});

describe("verticalEnergyWh", () => {
  it("climbing 30 m takes 10 s at 350 W; descending 30 m takes 10 s at 200 W", () => {
    expect(verticalEnergyWh(spec, 0, 30, CALM)).toBeCloseTo(energyWh(CLIMB_W, 10), 12);
    expect(verticalEnergyWh(spec, 30, 0, CALM)).toBeCloseTo(energyWh(HOVER_W, 10), 12);
  });

  it("holding position against wind while climbing costs more; too much wind is Infinity", () => {
    expect(verticalEnergyWh(spec, 0, 30, v(5, 0))).toBeGreaterThan(
      verticalEnergyWh(spec, 0, 30, CALM),
    );
    expect(verticalEnergyWh(spec, 30, 0, v(0, 13))).toBe(Infinity);
  });
});

describe("return home", () => {
  it("straight line: cruise home plus landing", () => {
    const e = returnHomeEnergyWh(spec, straightLineHome, v(1200, 0), v(0, 0), 30, CALM);
    expect(e).toBeCloseTo(energyWh(CRUISE_W, 100) + energyWh(HOVER_W, 10), 12);
  });

  it("at home it only costs the landing", () => {
    expect(returnHomeEnergyWh(spec, straightLineHome, v(0, 0), v(0, 0), 30, CALM)).toBeCloseTo(
      energyWh(HOVER_W, 10),
      12,
    );
  });

  it("uses the route it is given (swappable for no-fly avoidance in step 12)", () => {
    const viaCorner: ReturnRoute = (_from, home) => [v(1200, 900), home];
    const direct = returnHomeEnergyWh(spec, straightLineHome, v(0, 900), v(0, 0), 30, CALM);
    const detour = returnHomeEnergyWh(spec, viaCorner, v(0, 900), v(0, 0), 30, CALM);
    // 1200 + 1500 = 2700 m instead of 900 m
    expect(detour - direct).toBeCloseTo(energyWh(CRUISE_W, 1800 / 12), 9);
    expect(routeEnergyWh(spec, v(0, 900), viaCorner(v(0, 900), v(0, 0)), CALM)).toBeCloseTo(
      energyWh(CRUISE_W, 2700 / 12),
      9,
    );
  });

  it("the reserve margin is a percentage of the estimate", () => {
    expect(withReserve(B, 10)).toBeCloseTo(12, 12);
    expect(withReserve(B, 1)).toBeCloseTo(1.2, 12);
  });
});

describe("assertBatterySpec", () => {
  it("rejects zero capacity and negative values", () => {
    expect(() => {
      assertBatterySpec({ ...B, capacityWh: 0 });
    }).toThrow(RangeError);
    expect(() => {
      assertBatterySpec({ ...B, reserveMargin: -0.1 });
    }).toThrow(RangeError);
  });
});
