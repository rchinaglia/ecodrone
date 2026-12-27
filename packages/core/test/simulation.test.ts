import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  Commands,
  createSim,
  DEFAULT_SCENARIO,
  parseScenario,
  parseTrace,
  SCENARIOS,
  traceToJsonl,
  type Simulation,
} from "../src/index.js";

/** A short fixed mission: take off, fly to the bay of sector B, come back, land. */
function flyReferenceMission(seed: number): Simulation {
  const sim = createSim(DEFAULT_SCENARIO, seed);
  const commands = new Commands(sim);
  const steps = [
    () => commands.takeOff(40),
    () => commands.goTo({ x: 1500, y: 700 }),
    () => commands.takePhoto(),
    () => commands.goTo(sim.drone.home),
    () => commands.land(),
  ];
  for (const command of steps) {
    expect(command().ok).toBe(true);
    expect(sim.runUntilIdle(300)).toBe(true);
  }
  return sim;
}

const jsonl = (sim: Simulation) => traceToJsonl(sim.trace());
const sha256 = (text: string) => createHash("sha256").update(text).digest("hex");

describe("scenario validation", () => {
  it.each(SCENARIOS)("accepts the built-in $id, also after a JSON round trip", (scenario) => {
    expect(parseScenario(JSON.parse(JSON.stringify(scenario)))).toEqual(scenario);
    expect(() => createSim(scenario, 1)).not.toThrow();
  });

  it.each([
    ["an unknown field", { ...DEFAULT_SCENARIO, extra: 1 }, /extra/],
    ["an unknown map", { ...DEFAULT_SCENARIO, map: "mars" }, /map/],
    ["home outside the map", { ...DEFAULT_SCENARIO, drone: { home: { x: -5, y: 0 } } }, /outside/],
    [
      "home in a no-fly zone",
      { ...DEFAULT_SCENARIO, drone: { home: { x: 1700, y: 1500 } } },
      /no-fly/,
    ],
    ["a missing block", { ...DEFAULT_SCENARIO, wind: undefined }, /wind/],
  ])("rejects %s", (_name, data, message) => {
    expect(() => createSim(data, 1)).toThrow(message);
  });
});

describe("determinism", () => {
  it("same scenario and seed give exactly the same trace; another seed does not", () => {
    const a = jsonl(flyReferenceMission(42));
    expect(jsonl(flyReferenceMission(42))).toBe(a);
    expect(jsonl(flyReferenceMission(43))).not.toBe(a);
  });

  it("matches the reference hash", () => {
    // If this fails, simulation behavior or the trace format changed. When that is
    // intended, update the hash in the same commit that explains the change.
    expect(sha256(jsonl(flyReferenceMission(42)))).toBe(
      "7e0010d424dc01e4387cf8b110daf1bb940b551121f2141c6e72cc3bd087696e",
    );
  });
});

describe("trace", () => {
  it("round-trips through JSONL", () => {
    const trace = flyReferenceMission(7).trace();
    expect(parseTrace(traceToJsonl(trace))).toEqual(trace);
  });

  it("samples frames every 200 ms and animals every 2 s, in time order", () => {
    const sim = createSim(DEFAULT_SCENARIO, 1);
    for (let i = 0; i < 200; i++) sim.step(); // 10 s
    const { entries, header } = sim.trace();
    expect(entries.filter((e) => e.type === "frame").map((e) => e.t)).toEqual(
      Array.from({ length: 51 }, (_, i) => i * 200),
    );
    const animals = entries.filter((e) => e.type === "animals");
    expect(animals.map((e) => e.t)).toEqual([0, 2000, 4000, 6000, 8000, 10000]);
    expect(animals.every((e) => e.poses.length === header.animals.length)).toBe(true);
    const times = entries.map((e) => e.t);
    expect(times).toEqual([...times].sort((a, b) => a - b));
  });

  it("records return-to-home from start to end", () => {
    const sim = createSim(
      { ...DEFAULT_SCENARIO, drone: { ...DEFAULT_SCENARIO.drone, initialEnergyWh: 15 } },
      1,
    );
    sim.drone.takeOff(30);
    sim.runUntilIdle(60);
    sim.drone.goTo({ x: 1400, y: 150 });
    for (let i = 0; i < 20 * 600 && sim.drone.state !== "landed"; i++) sim.step();
    const events = sim.trace().entries.filter((e) => e.type === "event");
    expect(events.map((e) => e.event.type)).toEqual(["rth_started", "rth_ended"]);
    expect(events[1]?.event["reason"]).toBe("landed_home");
    expect(sim.drone.snapshot().position).toEqual(DEFAULT_SCENARIO.drone.home);
  });

  it("names the line of an invalid trace", () => {
    const [header = ""] = jsonl(createSim(DEFAULT_SCENARIO, 1)).split("\n");
    expect(() => parseTrace("")).toThrow(/line 1/);
    expect(() => parseTrace(`${header}\n{"type":"frame"}\n`)).toThrow(/line 2/);
    expect(() => parseTrace(`${header}\nnot json\n`)).toThrow(/line 2/);
  });
});

describe("runUntilIdle", () => {
  it("gives up at the time limit", () => {
    const sim = createSim(DEFAULT_SCENARIO, 1);
    sim.drone.takeOff(100);
    expect(sim.runUntilIdle(5)).toBe(false);
    expect(sim.nowMs).toBe(5000);
  });
});
