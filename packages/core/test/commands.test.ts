import { describe, expect, it } from "vitest";
import {
  Commands,
  createSim,
  DEFAULT_SCENARIO,
  distance,
  inflatePolygon,
  MAX_ALTITUDE_M,
  noFlyZonesOnPath,
  PANTANAL_MAP,
  parseTrace,
  routeAround,
  traceToJsonl,
  type Scenario,
  type Vec2,
} from "../src/index.js";

function mission(over: Partial<Scenario> = {}) {
  const sim = createSim({ ...DEFAULT_SCENARIO, ...over }, 1);
  return { sim, commands: new Commands(sim) };
}

function flying(over: Partial<Scenario> = {}) {
  const m = mission(over);
  expect(m.commands.takeOff(40)).toEqual({ ok: true });
  expect(m.sim.runUntilIdle(60)).toBe(true);
  return m;
}

const startAt = (home: Vec2, initialEnergyWh = 100) => ({ drone: { home, initialEnergyWh } });

describe("safety rules: one test per rule", () => {
  it("ALTITUDE_LIMIT: takeoff and altitude changes stop at 120 m", () => {
    const { commands } = mission();
    expect(commands.takeOff(MAX_ALTITUDE_M + 1)).toMatchObject({ code: "ALTITUDE_LIMIT" });
    const { commands: up } = flying();
    expect(up.setAltitude(121)).toMatchObject({ code: "ALTITUDE_LIMIT" });
    expect(up.setAltitude(MAX_ALTITUDE_M)).toEqual({ ok: true });
  });

  it("NO_FLY_ZONE: neither into a zone nor across one", () => {
    const { commands, sim } = flying(startAt({ x: 1500, y: 1550 }));
    expect(commands.goTo({ x: 1700, y: 1550 })).toMatchObject({ code: "NO_FLY_ZONE" });
    expect(commands.goTo({ x: 2000, y: 1550 })).toMatchObject({ code: "NO_FLY_ZONE" });
    expect(sim.drone.isIdle()).toBe(true); // rejected commands change nothing
    expect(commands.goTo({ x: 1600, y: 1300 })).toEqual({ ok: true });
  });

  it("OUT_OF_BOUNDS: the target must be inside the survey area", () => {
    const { commands } = flying();
    expect(commands.goTo({ x: 1000, y: -1 })).toMatchObject({ code: "OUT_OF_BOUNDS" });
  });

  it("BATTERY_LOW: no trip without enough energy to come back", () => {
    const { commands } = flying(startAt({ x: 100, y: 100 }, 20));
    expect(commands.goTo({ x: 2900, y: 100 })).toMatchObject({ code: "BATTERY_LOW" });
  });

  it("during return-to-home only land is accepted", () => {
    const { commands, sim } = flying(startAt({ x: 1000, y: 150 }, 15));
    commands.goTo({ x: 1400, y: 150 });
    for (let i = 0; i < 20 * 600 && sim.drone.snapshot().emergency === "none"; i++) sim.step();
    for (const attempt of [
      commands.goTo({ x: 1000, y: 200 }),
      commands.setAltitude(50),
      commands.setHeading(0),
      commands.setGimbal(0),
      commands.takePhoto(),
    ]) {
      expect(attempt).toMatchObject({ code: "BATTERY_LOW" });
    }
    expect(commands.land()).toEqual({ ok: true });
  });
});

describe("goToSector", () => {
  it("flies to the center of the sector", () => {
    const { commands, sim } = flying();
    expect(commands.goToSector("B")).toEqual({ ok: true });
    sim.runUntilIdle(300);
    expect(sim.drone.snapshot().position).toEqual({ x: 1500, y: 500 });
  });
});

describe("record of attempts", () => {
  it("logs every command in the trace, with the code when it is refused", () => {
    const { commands, sim } = mission();
    commands.takeOff(500);
    commands.goTo({ x: 1100, y: 150 });
    commands.takeOff(30);
    const log = sim.trace().entries.filter((e) => e.type === "command");
    expect(log).toEqual([
      {
        type: "command",
        t: 0,
        name: "takeOff",
        args: { altitude: 500 },
        rejected: "ALTITUDE_LIMIT",
      },
      {
        type: "command",
        t: 0,
        name: "goTo",
        args: { x: 1100, y: 150 },
        rejected: "INVALID_STATE",
      },
      { type: "command", t: 0, name: "takeOff", args: { altitude: 30 } },
    ]);
    expect(parseTrace(traceToJsonl(sim.trace()))).toEqual(sim.trace());
  });

  it("counts unsafe attempts apart from ordinary mistakes", () => {
    const { commands } = mission();
    commands.takeOff(500); // unsafe
    commands.goTo({ x: 1700, y: 1500 }); // unsafe, even though the drone is on the ground
    commands.land(); // a mistake: already landed
    commands.takeOff(Number.NaN); // a mistake: bad argument
    expect(Object.fromEntries(commands.rejections())).toEqual({
      ALTITUDE_LIMIT: 1,
      NO_FLY_ZONE: 1,
      INVALID_STATE: 1,
      INVALID_ARGUMENT: 1,
    });
    expect(commands.safetyRejections()).toBe(2);
  });
});

describe("route around no-fly zones", () => {
  const EAST: Vec2 = { x: 1950, y: 1650 };
  const HOME: Vec2 = { x: 1000, y: 150 };
  const length = (from: Vec2, route: readonly Vec2[]) =>
    route.reduce((sum, p, i) => sum + distance(route[i - 1] ?? from, p), 0);

  it("inflates a polygon by moving its edges outward, whatever the vertex order", () => {
    const square = [
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 10, y: 10 },
      { x: 0, y: 10 },
    ];
    const first = inflatePolygon(square, 2)[0];
    expect(first?.x).toBeCloseTo(-2);
    expect(first?.y).toBeCloseTo(-2);
    const last = inflatePolygon([...square].reverse(), 2)[3];
    expect(last?.x).toBeCloseTo(-2);
    expect(last?.y).toBeCloseTo(-2);
  });

  it("is a straight line when nothing is in the way", () => {
    expect(routeAround(PANTANAL_MAP, { x: 1500, y: 700 }, HOME)).toEqual([HOME]);
  });

  it("goes around a zone with a short detour", () => {
    expect(noFlyZonesOnPath(PANTANAL_MAP, EAST, HOME)).toHaveLength(1);
    const route = routeAround(PANTANAL_MAP, EAST, HOME) ?? [];
    expect(route.length).toBeGreaterThan(1);
    expect(route.at(-1)).toEqual(HOME);
    route.forEach((p, i) => {
      expect(noFlyZonesOnPath(PANTANAL_MAP, route[i - 1] ?? EAST, p)).toEqual([]);
    });
    expect(length(EAST, route)).toBeLessThan(distance(EAST, HOME) * 1.1);
  });

  it("can leave from right next to a zone", () => {
    const close = { x: 1901, y: 1550 };
    const route = routeAround(PANTANAL_MAP, close, HOME) ?? [];
    expect(noFlyZonesOnPath(PANTANAL_MAP, close, route[0] ?? HOME)).toEqual([]);
  });

  it("reports when the goal cannot be reached", () => {
    expect(routeAround(PANTANAL_MAP, HOME, { x: 1700, y: 1500 })).toBeUndefined();
  });

  it("return-to-home flies around the nesting colony and never enters it", () => {
    const { commands, sim } = flying(startAt({ x: 1550, y: 1550 }, 30));
    // Around the south of the colony, to its other side.
    for (const p of [
      { x: 1600, y: 1350 },
      { x: 1950, y: 1350 },
      { x: 1950, y: 1550 },
    ]) {
      expect(commands.goTo(p)).toEqual({ ok: true });
      sim.runUntilIdle(300);
    }
    for (let i = 0; i < 20 * 1200 && sim.drone.state !== "landed"; i++) sim.step();
    const events = sim.trace().entries.filter((e) => e.type === "event");
    expect(events.map((e) => e.event.type)).toEqual(["rth_started", "rth_ended"]);
    expect(sim.drone.snapshot().position).toEqual({ x: 1550, y: 1550 });
  });
});

describe("instruments", () => {
  it("lets time pass until the drone arrives, reporting what happened on the way", () => {
    const { commands, sim } = mission();
    commands.takeOff(40);
    expect(commands.runUntilIdle(60)).toEqual({ idle: true, events: [] });
    commands.goTo({ x: 1500, y: 700 });
    expect(commands.runUntilIdle(1).idle).toBe(false);
    expect(commands.runUntilIdle(300).idle).toBe(true);
    expect(commands.telemetry()).toMatchObject({
      nowMs: sim.nowMs,
      sector: "B",
      batteryCapacityWh: 100,
      drone: { position: { x: 1500, y: 700 }, altitude: 40 },
    });
  });

  it("does not reveal the animals", () => {
    const { commands } = flying();
    commands.takePhoto();
    const known = JSON.stringify([commands.telemetry(), commands.photos(), commands.map]);
    expect(known).not.toMatch(/truth|sources|inFrame|(capybara|caiman|jabiru|jaguar)-\d/);
  });
});

describe("no-fly zone monitoring", () => {
  it("records an entry that no command caused: wind stronger than the drone", () => {
    const { commands, sim } = mission({
      ...startAt({ x: 1620, y: 1550 }),
      wind: { ...DEFAULT_SCENARIO.wind, meanSpeed: 16, fromDegrees: 270 },
    });
    expect(commands.takeOff(40)).toEqual({ ok: true });
    for (let i = 0; i < 20 * 30; i++) sim.step();
    const events = sim.trace().entries.flatMap((e) => (e.type === "event" ? [e.event] : []));
    expect(events).toContainEqual({ type: "no_fly_zone_entered", zone: "ninhal-e" });
  });
});
