import { describe, expect, it } from "vitest";
import { FixedClock } from "../src/clock.js";
import { DEFAULT_DRONE_SPEC, Drone, type DroneEvent, type DroneSpec } from "../src/drone.js";
import { energyWh, type ReturnRoute } from "../src/energy.js";
import { distance, type Vec2 } from "../src/geometry.js";
import { Rng } from "../src/rng.js";
import { PANTANAL_WIND, Wind } from "../src/wind.js";

const v = (x: number, y: number): Vec2 => ({ x, y });
const DT = 0.1;
const CRUISE_W = 200 + 0.55 * 144;

/** Drone at home (0, 0), climbed to `altitude`. */
function airborne(spec: DroneSpec = DEFAULT_DRONE_SPEC, altitude = 30, initialEnergyWh?: number) {
  const drone = new Drone(v(0, 0), spec, initialEnergyWh === undefined ? {} : { initialEnergyWh });
  expect(drone.takeOff(altitude)).toEqual({ ok: true });
  while (drone.snapshot().state !== "flying") drone.step(DT);
  return drone;
}

function stepN(drone: Drone, n: number, wind: Vec2 = v(0, 0)): DroneEvent[] {
  const events: DroneEvent[] = [];
  for (let i = 0; i < n; i++) events.push(...drone.step(DT, wind));
  return events;
}

function stepUntilLanded(drone: Drone, wind: Vec2 = v(0, 0), max = 200_000): DroneEvent[] {
  const events: DroneEvent[] = [];
  for (let i = 0; drone.snapshot().state !== "landed"; i++) {
    if (i > max) throw new Error("never landed");
    events.push(...drone.step(DT, wind));
  }
  return events;
}

describe("consumption", () => {
  it("starts full and draws nothing while landed", () => {
    const drone = new Drone(v(0, 0));
    stepN(drone, 1000);
    expect(drone.snapshot()).toMatchObject({ energyWh: 100, batteryFraction: 1 });
  });

  it("takeoff to 30 m costs 10 s of climb power", () => {
    const drone = airborne();
    expect(100 - drone.snapshot().energyWh).toBeCloseTo(energyWh(350, 10), 9);
  });

  it("hovering 60 s costs 200 W x 60 s", () => {
    const drone = airborne();
    const before = drone.snapshot().energyWh;
    stepN(drone, 600);
    expect(before - drone.snapshot().energyWh).toBeCloseTo(energyWh(200, 60), 9);
  });

  it("holding position against a 5 m/s wind costs more than hovering in calm air", () => {
    const calm = airborne();
    const windy = airborne();
    stepN(calm, 600);
    stepN(windy, 600, v(5, 0));
    expect(windy.snapshot().energyWh).toBeLessThan(calm.snapshot().energyWh);
    const used = calm.snapshot().energyWh - windy.snapshot().energyWh;
    expect(used).toBeCloseTo(energyWh(0.55 * 25, 60), 9);
  });

  it("flying 1200 m: 100 s in calm air, 150 s into a 4 m/s headwind, same power", () => {
    for (const [wind, seconds] of [
      [v(0, 0), 100],
      [v(-4, 0), 150],
    ] as const) {
      const drone = airborne();
      const before = drone.snapshot().energyWh;
      drone.goTo(v(1200, 0));
      while (!drone.isIdle()) drone.step(DT, wind);
      expect(before - drone.snapshot().energyWh).toBeCloseTo(energyWh(CRUISE_W, seconds), 6);
    }
  });

  it("climbing costs more than level flight for the same time", () => {
    const level = airborne();
    const climbing = airborne();
    climbing.setAltitude(60); // 10 s of climb
    stepN(level, 100);
    stepN(climbing, 100);
    expect(climbing.snapshot().energyWh).toBeLessThan(level.snapshot().energyWh);
  });
});

describe("BATTERY_LOW on commands", () => {
  it("rejects a goTo that would not leave enough to come back, and changes nothing", () => {
    const drone = airborne(DEFAULT_DRONE_SPEC, 30, 10);
    const before = drone.snapshot();
    const result = drone.goTo(v(3000, 0)); // ~2 x 19 Wh there and back
    expect(result).toMatchObject({ ok: false, code: "BATTERY_LOW" });
    expect(drone.snapshot()).toEqual(before);
  });

  it("accepts the same goTo with a full battery", () => {
    expect(airborne().goTo(v(3000, 0))).toEqual({ ok: true });
  });

  it("counts the way back, with the margin, not just the way there", () => {
    // 1200 m out (7.76 Wh) + 1200 m back (7.76 Wh) + landing (0.56 Wh) = 16.07 Wh; x1.2 = 19.28.
    // The takeoff to 30 m already used 0.97 Wh.
    const tight = airborne(DEFAULT_DRONE_SPEC, 30, 19.5); // 18.53 Wh left: not enough
    expect(tight.goTo(v(1200, 0))).toMatchObject({ code: "BATTERY_LOW" });
    const enough = airborne(DEFAULT_DRONE_SPEC, 30, 20.5); // 19.53 Wh left: enough
    expect(enough.goTo(v(1200, 0))).toEqual({ ok: true });
  });

  it("rejects a climb that would leave too little, and a takeoff with an empty battery", () => {
    const drone = airborne(DEFAULT_DRONE_SPEC, 30, 3);
    expect(drone.setAltitude(120)).toMatchObject({ code: "BATTERY_LOW" });
    expect(
      new Drone(v(0, 0), DEFAULT_DRONE_SPEC, { initialEnergyWh: 0 }).takeOff(30),
    ).toMatchObject({ code: "BATTERY_LOW" });
  });
});

describe("automatic return-to-home (RTH)", () => {
  it("starts when the energy reaches the return reserve, flies home and lands there", () => {
    const drone = airborne(DEFAULT_DRONE_SPEC, 30, 30);
    drone.goTo(v(1200, 900));
    const events: DroneEvent[] = [];
    // Fly out, then hover far from home until the reserve is reached.
    for (let i = 0; drone.snapshot().emergency === "none"; i++) {
      if (i > 200_000) throw new Error("RTH never started");
      events.push(...drone.step(DT));
    }
    const started = events.find((e) => e.type === "rth_started");
    expect(started).toBeDefined();
    if (started?.type === "rth_started") {
      expect(started.energyWh).toBeLessThanOrEqual(started.requiredWh);
    }
    events.push(...stepUntilLanded(drone));
    const s = drone.snapshot();
    expect(s.position).toEqual(drone.home);
    expect(s.emergency).toBe("none");
    expect(s.missionLost).toBe(false);
    expect(s.energyWh).toBeGreaterThan(0); // the margin was left over
    expect(events.map((e) => e.type)).toEqual(["rth_started", "rth_ended"]);
    expect(events.at(-1)).toEqual({ type: "rth_ended", reason: "landed_home" });
  });

  it("during RTH only land is accepted, as an emergency landing on the spot", () => {
    const drone = airborne(DEFAULT_DRONE_SPEC, 30, 18);
    expect(drone.goTo(v(1000, 0))).toEqual({ ok: true });
    while (drone.snapshot().emergency === "none") drone.step(DT);
    expect(drone.goTo(v(0, 500))).toMatchObject({ ok: false, code: "BATTERY_LOW" });
    expect(drone.setAltitude(50)).toMatchObject({ ok: false, code: "BATTERY_LOW" });
    const where = drone.snapshot().position;
    expect(drone.land()).toEqual({ ok: true });
    const events = stepUntilLanded(drone);
    expect(events[0]).toEqual({ type: "rth_ended", reason: "landed_by_agent" });
    expect(drone.snapshot().position).toEqual(where);
    expect(distance(where, drone.home)).toBeGreaterThan(0);
  });

  it("follows the return route it is given (swappable in step 12)", () => {
    const viaWaypoint: ReturnRoute = (_from, home) => [v(600, 600), home];
    const drone = new Drone(v(0, 0), DEFAULT_DRONE_SPEC, {
      returnRoute: viaWaypoint,
      initialEnergyWh: 20,
    });
    drone.takeOff(30);
    while (drone.snapshot().state !== "flying") drone.step(DT);
    drone.goTo(v(1200, 0));
    while (drone.snapshot().emergency === "none") drone.step(DT);
    let passedWaypoint = false;
    while (drone.snapshot().state !== "landed") {
      drone.step(DT);
      const p = drone.snapshot().position;
      if (p.x === 600 && p.y === 600) passedWaypoint = true;
    }
    expect(passedWaypoint).toBe(true);
    expect(drone.snapshot().position).toEqual(drone.home);
  });

  it("is not triggered by the default Pantanal wind on a normal mission", () => {
    const drone = airborne();
    const wind = new Wind(PANTANAL_WIND, new Rng(5).derive("wind"));
    const clock = new FixedClock(100);
    const events: DroneEvent[] = [];
    for (const target of [v(2500, 500), v(2500, 1500), v(500, 1500), v(0, 0)]) {
      drone.goTo(target);
      while (!drone.isIdle()) {
        events.push(...drone.step(clock.dtSeconds, wind.velocityAt(clock.nowMs)));
        clock.advance();
      }
    }
    expect(events).toEqual([]);
    expect(drone.snapshot().batteryFraction).toBeGreaterThan(0.3); // ~7 km flown
  });
});

describe("safety net: battery depleted before reaching home", () => {
  /** 1200 m east of home, hovering until RTH starts (calm air). */
  function rthFromAfar(): Drone {
    const drone = airborne(DEFAULT_DRONE_SPEC, 30, 25);
    expect(drone.goTo(v(1200, 0))).toEqual({ ok: true });
    while (drone.snapshot().emergency === "none") drone.step(DT);
    return drone;
  }
  // Wind blowing east: an 11.5 m/s headwind on the way home, far stronger than estimated.
  const HEADWIND_HOME = v(11.5, 0);

  it("forced landing where it is, mission lost, events recorded", () => {
    const drone = rthFromAfar();
    const events = stepUntilLanded(drone, HEADWIND_HOME);
    const s = drone.snapshot();
    expect(events.map((e) => e.type)).toEqual(["rth_ended", "battery_depleted"]);
    expect(events[0]).toEqual({ type: "rth_ended", reason: "battery_depleted" });
    expect(s).toMatchObject({ state: "landed", energyWh: 0, missionLost: true });
    expect(distance(s.position, drone.home)).toBeGreaterThan(100); // did not make it home
    expect(drone.takeOff(10)).toMatchObject({ code: "BATTERY_LOW" }); // nothing works now
  });

  it("drifts with the wind during the unpowered descent", () => {
    const drone = rthFromAfar();
    while (drone.snapshot().emergency !== "forced_landing") drone.step(DT, HEADWIND_HOME);
    const start = drone.snapshot();
    expect(start.altitude).toBe(30);
    expect(drone.land()).toMatchObject({ code: "BATTERY_LOW" });
    stepUntilLanded(drone, v(0, 2));
    const end = drone.snapshot();
    expect(end.position.x).toBeCloseTo(start.position.x, 9);
    expect(end.position.y - start.position.y).toBeCloseTo(10 * 2, 6); // 30 m at 3 m/s = 10 s
  });
});

describe("determinism", () => {
  it("same seed and commands give the same energy, events and trajectory", () => {
    function run(): unknown[] {
      const drone = airborne(DEFAULT_DRONE_SPEC, 30, 25);
      const wind = new Wind(PANTANAL_WIND, new Rng(21).derive("wind"));
      const clock = new FixedClock(100);
      const out: unknown[] = [];
      drone.goTo(v(2800, 1800));
      for (let i = 0; i < 6000; i++) {
        const events = drone.step(clock.dtSeconds, wind.velocityAt(clock.nowMs));
        clock.advance();
        out.push(drone.snapshot(), events);
      }
      return out;
    }
    expect(run()).toEqual(run());
  });
});
