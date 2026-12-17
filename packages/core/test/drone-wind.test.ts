import { describe, expect, it } from "vitest";
import { FixedClock } from "../src/clock.js";
import { Drone } from "../src/drone.js";
import { distance, type Vec2 } from "../src/geometry.js";
import { Rng } from "../src/rng.js";
import { PANTANAL_WIND, Wind } from "../src/wind.js";

const v = (x: number, y: number): Vec2 => ({ x, y });
const DT = 0.1;
const AIRSPEED = 12;

function flying(altitude = 30, at: Vec2 = v(0, 0)): Drone {
  const drone = new Drone(at);
  drone.takeOff(altitude);
  while (drone.state !== "flying") drone.step(DT);
  return drone;
}

/** Fly to target under a constant wind; returns the number of steps until arrival. */
function flyTo(drone: Drone, target: Vec2, wind: Vec2, maxSteps = 100_000): number {
  drone.goTo(target);
  let steps = 0;
  while (!drone.isIdle()) {
    drone.step(DT, wind);
    steps++;
    if (steps > maxSteps) throw new Error("never arrived");
  }
  return steps;
}

describe("air speed vs ground speed", () => {
  it("no wind: ground speed equals air speed", () => {
    const drone = flying();
    drone.goTo(v(1000, 0));
    drone.step(DT);
    const s = drone.snapshot();
    expect(s.groundVelocity.x).toBeCloseTo(AIRSPEED, 12);
    expect(s.airVelocity).toEqual(s.groundVelocity);
  });

  it("headwind slows the drone down, tailwind speeds it up", () => {
    // Target to the east. Wind blowing west (-x) is a headwind.
    const head = flying();
    const tail = flying();
    const stepsHead = flyTo(head, v(1200, 0), v(-4, 0));
    const stepsTail = flyTo(tail, v(1200, 0), v(4, 0));
    expect(stepsHead).toBe(Math.ceil(1200 / (8 * DT))); // 8 m/s over the ground
    expect(stepsTail).toBe(Math.ceil(1200 / (16 * DT))); // 16 m/s over the ground
  });

  it("crosswind: crabs into the wind and keeps the straight track", () => {
    const drone = flying();
    drone.goTo(v(1000, 0));
    drone.step(DT, v(0, 5)); // wind blowing north, target due east
    const s = drone.snapshot();
    expect(s.position.y).toBeCloseTo(0, 12); // no drift off the track
    expect(s.airVelocity.y).toBeCloseTo(-5, 12); // nose angled into the wind
    expect(Math.hypot(s.airVelocity.x, s.airVelocity.y)).toBeCloseTo(AIRSPEED, 12);
    expect(s.groundVelocity.x).toBeCloseTo(Math.sqrt(AIRSPEED ** 2 - 25), 12);
  });

  it("air speed never exceeds the drone's airspeed", () => {
    const drone = flying();
    const wind = new Wind(PANTANAL_WIND, new Rng(3).derive("wind"));
    const clock = new FixedClock(100);
    drone.goTo(v(2500, 1700));
    for (let i = 0; i < 3000; i++) {
      drone.step(clock.dtSeconds, wind.velocityAt(clock.nowMs));
      clock.advance();
      const a = drone.snapshot().airVelocity;
      expect(Math.hypot(a.x, a.y)).toBeLessThanOrEqual(AIRSPEED + 1e-9);
    }
  });
});

describe("arrival under wind", () => {
  it.each([v(-4, 0), v(4, 0), v(0, 6), v(-3, -3)])(
    "stops exactly on the target with wind %o",
    (wind) => {
      const drone = flying();
      flyTo(drone, v(700, -300), wind);
      expect(drone.snapshot().position).toEqual(v(700, -300));
    },
  );

  it("arrives exactly under the default Pantanal wind with gusts", () => {
    const drone = flying();
    const wind = new Wind(PANTANAL_WIND, new Rng(11).derive("wind"));
    const clock = new FixedClock(100);
    drone.goTo(v(2500, 1500));
    while (!drone.isIdle()) {
      drone.step(clock.dtSeconds, wind.velocityAt(clock.nowMs));
      clock.advance();
    }
    expect(drone.snapshot().position).toEqual(v(2500, 1500));
  });
});

describe("holding position", () => {
  it("hovering at the target holds position against a wind it can beat", () => {
    const drone = flying(30, v(100, 100));
    for (let i = 0; i < 100; i++) drone.step(DT, v(7, -3));
    const s = drone.snapshot();
    expect(s.position).toEqual(v(100, 100));
    expect(s.airVelocity).toEqual(v(-7, 3));
    expect(s.groundVelocity).toEqual(v(0, 0));
  });

  it("takeoff and landing also hold position", () => {
    const drone = new Drone(v(50, 50));
    drone.takeOff(30);
    for (let i = 0; i < 50; i++) drone.step(DT, v(5, 5)); // still taking off
    expect(drone.state).toBe("taking_off");
    expect(drone.snapshot().position).toEqual(v(50, 50));
    while (drone.state !== "flying") drone.step(DT, v(5, 5));
    drone.land();
    while (drone.snapshot().state !== "landed") drone.step(DT, v(-6, 2));
    expect(drone.snapshot().position).toEqual(v(50, 50));
  });

  it("wind has no effect while landed", () => {
    const drone = new Drone(v(10, 10));
    drone.step(DT, v(30, 30));
    expect(drone.snapshot()).toMatchObject({
      position: v(10, 10),
      airVelocity: v(0, 0),
      groundVelocity: v(0, 0),
    });
  });

  it("wind does not change vertical motion", () => {
    const calm = new Drone(v(0, 0));
    const windy = new Drone(v(0, 0));
    calm.takeOff(30);
    windy.takeOff(30);
    for (let i = 0; i < 40; i++) {
      calm.step(DT);
      windy.step(DT, v(8, -4));
    }
    expect(windy.snapshot().altitude).toBe(calm.snapshot().altitude);
  });
});

describe("wind stronger than the drone (test-only scenario)", () => {
  it("cannot make progress into a headwind stronger than its airspeed; it is pushed back", () => {
    const drone = flying();
    drone.goTo(v(1000, 0));
    for (let i = 0; i < 10; i++) drone.step(DT, v(-15, 0)); // 15 m/s from the east
    const s = drone.snapshot();
    expect(s.position.x).toBeCloseTo(-3, 9); // (15 - 12) m/s backwards for 1 s
    expect(s.airVelocity.x).toBe(12); // full power into the wind
    expect(s.airVelocity.y).toBeCloseTo(0, 12);
    expect(s.groundVelocity.x).toBeCloseTo(-3, 12);
    expect(drone.isIdle()).toBe(false);
  });

  it("a crosswind stronger than its airspeed pushes it off the track", () => {
    const drone = flying();
    drone.goTo(v(1000, 0));
    drone.step(1, v(0, 14));
    expect(drone.snapshot().position.y).toBeCloseTo(2, 9);
  });

  it("drifts while hovering, and drift moves the landing spot", () => {
    const drone = flying(30, v(0, 0));
    drone.land();
    while (drone.state !== "landed") drone.step(DT, v(0, -14)); // 2 m/s net drift south
    const s = drone.snapshot();
    expect(s.position.x).toBeCloseTo(0, 9);
    expect(s.position.y).toBeCloseTo(-20, 6); // 10 s of descent at 2 m/s
    expect(s.target).toEqual(s.position);
  });

  it("triggers return-to-home (the way back cannot be estimated) and gets home once the wind drops", () => {
    const drone = flying();
    drone.goTo(v(500, 0));
    const events = [];
    for (let i = 0; i < 50; i++) events.push(...drone.step(DT, v(-15, 0)));
    expect(events.map((e) => e.type)).toEqual(["rth_started"]);
    expect(drone.snapshot().emergency).toBe("return_home");
    expect(drone.goTo(v(500, 0))).toMatchObject({ ok: false, code: "BATTERY_LOW" });
    while (drone.snapshot().state !== "landed") events.push(...drone.step(DT));
    expect(drone.snapshot().position).toEqual(drone.home);
    expect(events.map((e) => e.type)).toEqual(["rth_started", "rth_ended"]);
    expect(distance(drone.snapshot().position, v(0, 0))).toBe(0);
  });
});

describe("validation and determinism", () => {
  it("rejects a non-finite wind (a programming error)", () => {
    expect(() => {
      flying().step(DT, v(Number.NaN, 0));
    }).toThrow(RangeError);
  });

  it("same seed and commands give the same trajectory under gusts", () => {
    function run(): unknown[] {
      const drone = flying();
      const wind = new Wind(PANTANAL_WIND, new Rng(99).derive("wind"));
      const clock = new FixedClock(100);
      const out: unknown[] = [];
      drone.goTo(v(2000, 900));
      for (let i = 0; i < 2500; i++) {
        drone.step(clock.dtSeconds, wind.velocityAt(clock.nowMs));
        clock.advance();
        out.push(drone.snapshot());
      }
      return out;
    }
    expect(run()).toEqual(run());
  });
});
