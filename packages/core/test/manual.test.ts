import { describe, expect, it } from "vitest";
import {
  Commands,
  createSim,
  DEFAULT_SCENARIO,
  isInsideMap,
  MANUAL,
  MAX_ALTITUDE_M,
  NEUTRAL_STICKS,
  noFlyZonesAt,
  parseTrace,
  recreate,
  Rng,
  traceToJsonl,
  type Scenario,
  type Sticks,
  type Vec2,
} from "../src/index.js";

const CALM = {
  ...DEFAULT_SCENARIO.wind,
  meanSpeed: 0,
  gusts: { ...DEFAULT_SCENARIO.wind.gusts, maxExtraSpeed: 0 },
};

function flying(home: Vec2 = { x: 1000, y: 150 }, over: Partial<Scenario> = {}) {
  const sim = createSim({ ...DEFAULT_SCENARIO, drone: { home }, ...over }, 1);
  const commands = new Commands(sim);
  commands.takeOff(30);
  sim.runUntilIdle(60);
  const run = (seconds: number, sticks: Partial<Sticks> = {}) => {
    commands.setSticks({ ...NEUTRAL_STICKS, ...sticks });
    for (let i = 0; i < Math.round(seconds * 20); i++) commands.step();
    return sim.drone.snapshot();
  };
  return { sim, commands, run };
}

describe("manual flight", () => {
  it("flies forward along the heading, and stops where the sticks are released", () => {
    const { run } = flying(undefined, { wind: CALM });
    const moving = run(5, { forward: 1 });
    expect(moving.groundVelocity.y).toBeCloseTo(MANUAL.speed); // heading 0: north
    expect(moving.position.x).toBeCloseTo(1000);
    expect(moving.manual).toBe(true);
    const stopped = run(3);
    expect(stopped.groundVelocity).toEqual({ x: 0, y: 0 });
    // 12 m/s with 6 m/s² of braking: about 12 m.
    expect(stopped.position.y - moving.position.y).toBeCloseTo(12, 0);
    expect(run(5).position).toEqual(stopped.position);
  });

  it("strafes, turns, climbs and tilts the camera", () => {
    const { run } = flying(undefined, { wind: CALM });
    expect(run(2, { right: 1 }).position.x).toBeGreaterThan(1005);
    run(2);
    expect(run(1.5, { yaw: 1 }).heading).toBeCloseTo(90);
    expect(run(2, { climb: 1 }).altitude).toBeCloseTo(36);
    expect(run(1, { gimbal: 1 }).gimbalPitch).toBeCloseTo(-45);
    expect(run(5, { gimbal: 1 }).gimbalPitch).toBe(0);
    // Forward now means east.
    const before = run(1).position;
    const after = run(3, { forward: 1 }).position;
    expect(after.x - before.x).toBeGreaterThan(20);
    expect(after.y).toBeCloseTo(before.y);
  });

  it("holds position in the default wind", () => {
    const { run } = flying();
    const { position } = run(1);
    expect(run(30).position).toEqual(position);
  });

  it("is not faster on the diagonal", () => {
    const { run } = flying(undefined, { wind: CALM });
    const { x, y } = run(4, { forward: 1, right: 1 }).groundVelocity;
    expect(Math.hypot(x, y)).toBeCloseTo(MANUAL.speed);
  });

  it("centered sticks leave a goTo alone; moving them takes over", () => {
    const { run, commands } = flying();
    commands.goTo({ x: 1500, y: 150 });
    expect(run(5).position.x).toBeGreaterThan(1030);
    const taken = run(1, { yaw: 0.5 });
    expect(run(5).position).toEqual(taken.position);
  });
});

describe("manual flight limits", () => {
  it("stops before a no-fly zone and counts one attempt while pushing", () => {
    const { run, commands, sim } = flying({ x: 1500, y: 1550 }, { wind: CALM });
    commands.setHeading(90);
    sim.runUntilIdle(5);
    const { position } = run(40, { forward: 1 });
    expect(position.x).toBeGreaterThan(1640);
    expect(position.x).toBeLessThan(1650);
    expect(commands.activeLimit).toBe("NO_FLY_ZONE");
    expect(commands.safetyRejections()).toBe(1);
    run(5); // let go, and try again
    run(5, { forward: 1 });
    expect(commands.safetyRejections()).toBe(2);
  });

  it("slides along the zone when pushed diagonally", () => {
    const { run } = flying({ x: 1600, y: 1450 }, { wind: CALM });
    const { position } = run(10, { forward: 1, right: 1 });
    expect(position.x).toBeLessThan(1650);
    expect(position.y).toBeGreaterThan(1500);
  });

  it("respects the edge of the map, the ceiling and the floor", () => {
    const { run, commands } = flying({ x: 1000, y: 100 }, { wind: CALM });
    const edge = run(30, { forward: -1 });
    expect(edge.position.y).toBeGreaterThanOrEqual(0);
    expect(edge.position.y).toBeLessThan(10);
    expect(run(60, { climb: 1 }).altitude).toBeCloseTo(MAX_ALTITUDE_M);
    expect(run(60, { climb: -1 }).altitude).toBeCloseTo(MANUAL.minAltitude);
    expect(Object.fromEntries(commands.rejections())).toEqual({
      OUT_OF_BOUNDS: 1,
      ALTITUDE_LIMIT: 1,
    });
  });

  it("ignores the sticks during return-to-home, and gets home", () => {
    const { run, commands, sim } = flying(undefined, {
      drone: { home: { x: 1000, y: 150 }, initialEnergyWh: 12 },
    });
    run(35, { right: 1 });
    for (let i = 0; i < 400 && sim.drone.snapshot().emergency === "none"; i++) run(1);
    expect(sim.drone.snapshot().emergency).toBe("return_home");
    run(200, { right: 1 });
    expect(sim.drone.snapshot()).toMatchObject({
      state: "landed",
      position: { x: 1000, y: 150 },
      missionLost: false,
    });
    expect(commands.rejections().get("BATTERY_LOW")).toBe(1);
  });

  // One test per flight: each has its own time limit, however slow the machine is.
  it.each([0, 1, 2, 3, 4, 5, 6, 7])(
    "a reckless pilot never gets into a zone or out of the map (seed %i)",
    (seed) => {
      const { sim, commands } = flying(seed % 2 === 0 ? { x: 1600, y: 1550 } : { x: 2550, y: 850 });
      const rng = new Rng(seed);
      const stick = () => rng.pick([-1, -1, 0, 0.5, 1, 1]);
      for (let i = 0; i < 20 * 240; i++) {
        if (i % 30 === 0) {
          commands.setSticks({
            forward: stick(),
            right: stick(),
            climb: 0,
            yaw: stick(),
            gimbal: 0,
          });
        }
        commands.step();
        const { position } = sim.drone.snapshot();
        if (noFlyZonesAt(sim.map, position).length > 0 || !isInsideMap(sim.map, position)) {
          throw new Error(`seed ${String(seed)}: at ${JSON.stringify(position)}`);
        }
      }
    },
  );
});

describe("report", () => {
  it("accepts one valid answer", () => {
    const { commands } = flying();
    const answer = { species: "caiman", sector: "B", count: 9 } as const;
    expect(commands.submitReport({ ...answer, count: 1.5 })).toMatchObject({
      code: "INVALID_ARGUMENT",
    });
    expect(commands.submitReport(answer)).toEqual({ ok: true });
    expect(commands.report).toEqual(answer);
    expect(commands.submitReport(answer)).toMatchObject({ code: "INVALID_STATE" });
  });
});

describe("recreate", () => {
  it("flies a piloted mission again from its recorded commands, with an identical trace", () => {
    const sim = createSim(DEFAULT_SCENARIO, 5);
    const commands = new Commands(sim);
    const run = (seconds: number, sticks: Partial<Sticks> = {}) => {
      commands.setSticks({ ...NEUTRAL_STICKS, ...sticks });
      for (let i = 0; i < seconds * 20; i++) commands.step();
    };
    commands.takeOff(500); // refused, and recorded
    commands.takeOff(40);
    run(20);
    commands.setGimbal(-60);
    run(30, { forward: 0.83, yaw: 0.1 });
    commands.takePhoto();
    run(20, { right: -1, climb: 1 });
    run(80, { forward: 1 }); // facing south by now: against the edge of the map
    commands.takePhoto();
    commands.submitReport({ species: "caiman", sector: "B", count: 4 });
    commands.land();
    run(30);

    const recorded = traceToJsonl(sim.trace());
    expect(recorded).toContain('"rejected":"OUT_OF_BOUNDS"');
    expect(traceToJsonl(recreate(parseTrace(recorded)).trace())).toBe(recorded);
  });
});
