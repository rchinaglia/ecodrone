import { describe, expect, it } from "vitest";
import {
  Commands,
  createSim,
  DEFAULT_SCENARIO,
  parseTrace,
  SECTOR_IDS,
  SPECIES,
  traceToJsonl,
  type Trace,
} from "../src/index.js";
import * as publicApi from "../src/index.js";
import { surveyTruth, trueCount } from "../src/truth.js";

describe("trueCount", () => {
  it("matches the scenario's population for every species and sector", () => {
    const { header } = createSim(DEFAULT_SCENARIO, 42).trace();
    for (const species of SPECIES) {
      for (const sector of SECTOR_IDS) {
        const expected = DEFAULT_SCENARIO.population
          .filter((p) => p.species === species && p.sector === sector)
          .reduce((sum, p) => sum + p.count, 0);
        expect(trueCount(header, species, sector)).toBe(expected);
      }
    }
  });

  it("stays right while the animals move", () => {
    const sim = createSim(DEFAULT_SCENARIO, 7);
    for (let i = 0; i < 20 * 300; i++) sim.step();
    const caimans = sim.animals().filter((a) => a.species === "caiman");
    const inB = caimans.filter(({ position: p }) => p.x >= 1000 && p.x < 2000 && p.y < 1000);
    expect(inB).toHaveLength(trueCount(sim.trace().header, "caiman", "B"));
  });
});

/** A trace with hand-written photos, so each number can be checked by eye. */
function traceWith(photos: { inFrame: string[]; seen: (string | null)[] }[]): Trace {
  const { header } = createSim({ ...DEFAULT_SCENARIO, population: [] }, 1).trace();
  return {
    header: {
      ...header,
      animals: [
        { id: "c1", species: "caiman", sector: "B" },
        { id: "c2", species: "caiman", sector: "B" },
        { id: "c3", species: "caiman", sector: "B" },
        { id: "other", species: "caiman", sector: "A" },
      ],
    },
    entries: photos.map(({ inFrame, seen }, i) => ({
      type: "photo",
      t: i,
      photo: {
        id: `photo-${String(i + 1)}`,
        t: i,
        pose: { position: { x: 0, y: 0 }, altitude: 60, heading: 0, pitch: -90 },
        footprint: [],
        detections: seen.map(() => ({
          species: "caiman" as const,
          confidence: 0.9,
          image: { u: 0.5, v: 0.5 },
          ground: { x: 0, y: 0 },
        })),
      },
      truth: { inFrame, sources: seen },
    })),
  };
}

describe("surveyTruth", () => {
  it("separates coverage, missed detections, repeats and false positives", () => {
    const trace = traceWith([
      { inFrame: ["c1", "c2"], seen: ["c1"] },
      { inFrame: ["c1", "other"], seen: ["c1", "other", null] },
    ]);
    expect(surveyTruth(trace, "caiman", "B")).toEqual({
      total: 3, // c3 was never photographed
      photographed: 2, // c2 was in the frame, but not detected
      detected: 1,
      repeated: 1,
      falsePositives: 1,
    });
    expect(surveyTruth(trace, "jaguar", "B").falsePositives).toBe(0);
  });

  it("gives the same result from a trace saved to a file", () => {
    const sim = createSim(DEFAULT_SCENARIO, 42);
    const commands = new Commands(sim);
    commands.takeOff(100);
    sim.runUntilIdle(120);
    commands.goTo({ x: 1500, y: 700 });
    sim.runUntilIdle(300);
    commands.takePhoto();
    commands.takePhoto();
    const truth = surveyTruth(sim.trace(), "caiman", "B");
    expect(truth.photographed).toBeGreaterThan(0);
    expect(surveyTruth(parseTrace(traceToJsonl(sim.trace())), "caiman", "B")).toEqual(truth);
  });
});

it("is not part of the main entry point", () => {
  expect(Object.keys(publicApi)).not.toContain("trueCount");
  expect(Object.keys(publicApi)).not.toContain("surveyTruth");
});
