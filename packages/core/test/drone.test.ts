import { describe, expect, it } from "vitest";
import { FixedClock } from "../src/clock.js";
import { DEFAULT_DRONE_SPEC, Drone, type CommandResult, type DroneState } from "../src/drone.js";
import { distance, type Vec2 } from "../src/geometry.js";

const v = (x: number, y: number): Vec2 => ({ x, y });
const DT = 0.1; // 100 ms, the default simulation step

/** Step until the drone is idle; returns the number of steps taken. */
function runUntilIdle(drone: Drone, dt = DT, maxSteps = 100_000): number {
  let steps = 0;
  while (!drone.isIdle()) {
    drone.step(dt);
    steps++;
    if (steps > maxSteps) throw new Error("drone never became idle");
  }
  return steps;
}

function flyingDrone(altitude = 30, at: Vec2 = v(0, 0)): Drone {
  const drone = new Drone(at);
  drone.takeOff(altitude);
  runUntilIdle(drone);
  return drone;
}

const okResult: CommandResult = { ok: true };

describe("Drone construction", () => {
  it("starts landed at its position with altitude 0", () => {
    const s = new Drone(v(100, 200)).snapshot();
    expect(s).toMatchObject({ state: "landed", position: v(100, 200), altitude: 0 });
  });

  it("rejects non-finite positions and non-positive speeds", () => {
    expect(() => new Drone(v(Number.NaN, 0))).toThrow(RangeError);
    expect(() => new Drone(v(0, 0), { ...DEFAULT_DRONE_SPEC, horizontalSpeed: 0 })).toThrow(
      RangeError,
    );
  });
});

describe("state machine", () => {
  // Which commands are accepted in which state. Everything else is INVALID_STATE.
  const cases: [DroneState, "takeOff" | "goTo" | "setAltitude" | "land", boolean][] = [
    ["landed", "takeOff", true],
    ["landed", "goTo", false],
    ["landed", "setAltitude", false],
    ["landed", "land", false],
    ["taking_off", "takeOff", false],
    ["taking_off", "goTo", false],
    ["taking_off", "setAltitude", false],
    ["taking_off", "land", true],
    ["flying", "takeOff", false],
    ["flying", "goTo", true],
    ["flying", "setAltitude", true],
    ["flying", "land", true],
    ["landing", "takeOff", false],
    ["landing", "goTo", false],
    ["landing", "setAltitude", false],
    ["landing", "land", false],
  ];

  function droneIn(state: DroneState): Drone {
    const drone = new Drone(v(0, 0));
    if (state === "landed") return drone;
    drone.takeOff(30);
    if (state === "taking_off") return drone;
    runUntilIdle(drone);
    if (state === "flying") return drone;
    drone.land();
    return drone; // landing
  }

  function issue(drone: Drone, command: (typeof cases)[number][1]): CommandResult {
    switch (command) {
      case "takeOff":
        return drone.takeOff(20);
      case "goTo":
        return drone.goTo(v(50, 50));
      case "setAltitude":
        return drone.setAltitude(40);
      case "land":
        return drone.land();
    }
  }

  it.each(cases)("in %s, %s accepted = %s", (state, command, accepted) => {
    const drone = droneIn(state);
    expect(drone.state).toBe(state);
    const before = drone.snapshot();
    const result = issue(drone, command);
    if (accepted) {
      expect(result).toEqual(okResult);
    } else {
      expect(result).toMatchObject({ ok: false, code: "INVALID_STATE" });
      expect(drone.snapshot()).toEqual(before); // a rejected command changes nothing
    }
  });
});

describe("takeoff", () => {
  it("climbs at the vertical speed and becomes flying at the target altitude", () => {
    const drone = new Drone(v(10, 10));
    drone.takeOff(30);
    drone.step(1);
    expect(drone.snapshot()).toMatchObject({ state: "taking_off", altitude: 3 });
    const steps = runUntilIdle(drone);
    expect(drone.snapshot()).toMatchObject({ state: "flying", altitude: 30, position: v(10, 10) });
    // 30 m at 3 m/s = 10 s; 1 s already done, 9 s left = exactly 90 steps of 0.1 s,
    // with no extra step caused by floating-point error.
    expect(steps).toBe(90);
  });

  it.each([0, -5, Number.NaN, Infinity])("rejects altitude %s", (altitude) => {
    expect(new Drone(v(0, 0)).takeOff(altitude)).toMatchObject({
      ok: false,
      code: "INVALID_ARGUMENT",
    });
  });
});

describe("goTo", () => {
  it("flies in a straight line at the horizontal speed and stops exactly on target", () => {
    const drone = flyingDrone();
    drone.goTo(v(300, 400)); // 500 m at 12 m/s
    drone.step(1);
    const after1s = drone.snapshot().position;
    expect(distance(v(0, 0), after1s)).toBeCloseTo(12, 9);
    expect(after1s.y / after1s.x).toBeCloseTo(400 / 300, 9); // on the straight line
    const steps = runUntilIdle(drone);
    expect(drone.snapshot().position).toEqual(v(300, 400));
    expect(steps).toBe(Math.ceil(488 / 1.2)); // 488 m left at 1.2 m per step
  });

  it("never overshoots, even with a step much larger than the remaining distance", () => {
    const drone = flyingDrone();
    drone.goTo(v(5, 0));
    drone.step(60);
    expect(drone.snapshot().position).toEqual(v(5, 0));
  });

  it("keeps altitude unless told otherwise", () => {
    const drone = flyingDrone(25);
    drone.goTo(v(100, 0));
    runUntilIdle(drone);
    expect(drone.snapshot().altitude).toBe(25);
  });

  it("can be redirected mid-flight", () => {
    const drone = flyingDrone();
    drone.goTo(v(1000, 0));
    drone.step(5);
    drone.goTo(v(0, 0));
    runUntilIdle(drone);
    expect(drone.snapshot().position).toEqual(v(0, 0));
  });

  it("rejects non-finite targets", () => {
    expect(flyingDrone().goTo(v(Infinity, 0))).toMatchObject({ code: "INVALID_ARGUMENT" });
  });
});

describe("setAltitude", () => {
  it("climbs and descends while moving horizontally at the same time", () => {
    const drone = flyingDrone(30);
    drone.goTo(v(120, 0));
    drone.setAltitude(60);
    drone.step(1);
    expect(drone.snapshot()).toMatchObject({ altitude: 33, position: v(12, 0) });
    runUntilIdle(drone);
    expect(drone.snapshot()).toMatchObject({ altitude: 60, position: v(120, 0) });
    drone.setAltitude(10);
    runUntilIdle(drone);
    expect(drone.snapshot().altitude).toBe(10);
  });

  it("rejects non-positive altitude (use land to go down to the ground)", () => {
    expect(flyingDrone().setAltitude(0)).toMatchObject({ code: "INVALID_ARGUMENT" });
  });
});

describe("land", () => {
  it("descends where it is and becomes landed", () => {
    const drone = flyingDrone(30);
    drone.goTo(v(200, 0));
    drone.step(5); // 60 m along the way
    drone.land();
    runUntilIdle(drone);
    expect(drone.snapshot()).toMatchObject({ state: "landed", altitude: 0, position: v(60, 0) });
  });

  it("aborts a takeoff in progress", () => {
    const drone = new Drone(v(0, 0));
    drone.takeOff(30);
    drone.step(2); // 6 m up
    expect(drone.land()).toEqual(okResult);
    const steps = runUntilIdle(drone);
    expect(drone.state).toBe("landed");
    expect(steps).toBe(20); // 6 m down at 0.3 m per step
  });

  it("allows a new takeoff after landing", () => {
    const drone = flyingDrone();
    drone.land();
    runUntilIdle(drone);
    expect(drone.takeOff(10)).toEqual(okResult);
  });
});

describe("step", () => {
  it.each([0, -0.1, Number.NaN])("throws for invalid dt %s (a programming error)", (dt) => {
    expect(() => {
      new Drone(v(0, 0)).step(dt);
    }).toThrow(RangeError);
  });

  it("does nothing while landed", () => {
    const drone = new Drone(v(1, 2));
    const before = drone.snapshot();
    drone.step(10);
    expect(drone.snapshot()).toEqual(before);
  });

  it("is deterministic: the same commands give the same trajectory", () => {
    function trajectory(): unknown[] {
      const drone = new Drone(v(0, 0));
      const clock = new FixedClock(100);
      const out: unknown[] = [];
      drone.takeOff(30);
      for (let i = 0; i < 2000; i++) {
        if (i === 150) drone.goTo(v(700, -300));
        if (i === 400) drone.setAltitude(80);
        if (i === 900) drone.land();
        drone.step(clock.dtSeconds);
        clock.advance();
        out.push(drone.snapshot());
      }
      return out;
    }
    expect(trajectory()).toEqual(trajectory());
  });
});
