import { describe, expect, it } from "vitest";
import {
  createAnimals,
  distanceToPolygon,
  distanceToSegment,
  distanceToWater,
  noFlyZonesAt,
  PANTANAL_MAP,
  Rng,
  sectorAt,
  SPECIES_SPECS,
  suitability,
  terrainAt,
  type PopulationEntry,
} from "../src/index.js";

const POPULATION: PopulationEntry[] = [
  { sector: "B", species: "caiman", count: 12 },
  { sector: "A", species: "capybara", count: 15 },
  { sector: "E", species: "jabiru", count: 10 },
  { sector: "F", species: "jaguar", count: 2 },
];
const create = (population = POPULATION, seed = 42) =>
  createAnimals(PANTANAL_MAP, population, new Rng(seed).derive("animals"));

describe("distances", () => {
  it("measures to the nearest point of a segment or polygon", () => {
    const a = { x: 0, y: 0 };
    const b = { x: 10, y: 0 };
    expect(distanceToSegment({ x: 5, y: 3 }, a, b)).toBe(3);
    expect(distanceToSegment({ x: 13, y: 4 }, a, b)).toBe(5);
    expect(distanceToSegment({ x: 3, y: 4 }, a, a)).toBe(5);
    const triangle = [a, b, { x: 0, y: 10 }];
    expect(distanceToPolygon({ x: 2, y: 2 }, triangle)).toBe(0);
    expect(distanceToPolygon({ x: 4, y: -7 }, triangle)).toBe(7);
  });

  it("measures the distance to water", () => {
    expect(distanceToWater(PANTANAL_MAP, { x: 1500, y: 600 })).toBe(0);
    expect(distanceToWater(PANTANAL_MAP, { x: 1500, y: 1000 })).toBeCloseTo(100, 0);
    expect(distanceToWater({ ...PANTANAL_MAP, terrainPatches: [] }, { x: 0, y: 0 })).toBe(Infinity);
  });
});

describe("population", () => {
  it("creates exactly the requested animals, with stable ids", () => {
    const animals = create();
    expect(animals).toHaveLength(39);
    expect(animals[0]?.id).toBe("caiman-B-1");
    expect(new Set(animals.map((a) => a.id)).size).toBe(39);
  });

  it("is reproducible, and changes with the seed", () => {
    const positions = (seed: number) => create(POPULATION, seed).map((a) => a.snapshot());
    expect(positions(42)).toEqual(positions(42));
    expect(positions(42)).not.toEqual(positions(43));
  });

  it("adding a species does not move the others", () => {
    const [caimans] = POPULATION;
    if (caimans === undefined) throw new Error("unreachable");
    const alone = create([caimans]).map((a) => a.snapshot());
    const together = create([...POPULATION].reverse())
      .map((a) => a.snapshot())
      .filter((a) => a.species === "caiman");
    expect(together).toEqual(alone);
  });

  it("rejects impossible or invalid populations", () => {
    // Sector E has no water within reach of a caiman.
    expect(() => create([{ sector: "E", species: "caiman", count: 1 }])).toThrow(/habitat/);
    expect(() => create([{ sector: "B", species: "caiman", count: -1 }])).toThrow(RangeError);
    expect(() =>
      create([
        { sector: "B", species: "caiman", count: 1 },
        { sector: "B", species: "caiman", count: 2 },
      ]),
    ).toThrow(/duplicate/);
  });
});

describe("movement", () => {
  it("keeps every animal in its sector and habitat for 20 minutes, and most of them move", () => {
    const animals = create();
    const start = animals.map((a) => a.snapshot().position);
    for (let t = 0; t < 20 * 60 * 2; t++) {
      for (const animal of animals) {
        animal.step(0.5);
        const { position: p, species, sector } = animal.snapshot();
        if (suitability(PANTANAL_MAP, species, sector, p) === 0) {
          throw new Error(`${animal.id} left its habitat at (${String(p.x)}, ${String(p.y)})`);
        }
      }
    }
    for (const animal of animals) {
      const { position: p, sector, species } = animal.snapshot();
      expect(sectorAt(PANTANAL_MAP, p)?.id).toBe(sector);
      expect(noFlyZonesAt(PANTANAL_MAP, p)).toEqual([]);
      expect(SPECIES_SPECS[species].habitat[terrainAt(PANTANAL_MAP, p)]).toBeGreaterThan(0);
    }
    const moved = animals.filter((a, i) => {
      const s = start[i];
      const p = a.snapshot().position;
      return s !== undefined && Math.hypot(p.x - s.x, p.y - s.y) > 1;
    });
    expect(moved.length).toBeGreaterThan(30);
  });

  it("never moves faster than the species' speed", () => {
    for (const animal of create()) {
      for (let i = 0; i < 400; i++) {
        const before = animal.snapshot().position;
        animal.step(0.1);
        const after = animal.snapshot().position;
        const d = Math.hypot(after.x - before.x, after.y - before.y);
        expect(d).toBeLessThanOrEqual(SPECIES_SPECS[animal.species].speed * 0.1 + 1e-9);
      }
    }
  });
});
