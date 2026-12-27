import { z } from "zod";
import { SPECIES } from "./animals.js";
import { isInsideMap, noFlyZonesAt, SECTOR_IDS, type WorldMap } from "./map.js";
import { PANTANAL_MAP } from "./pantanal-map.js";
import { PANTANAL_WIND } from "./wind.js";

/**
 * A scenario is plain data that describes a world: map, drone, wind and population. With a
 * seed it defines a simulation completely. Scenarios come from files, so they are validated
 * at the boundary; the rest of the engine trusts the types.
 */

const MAPS = { pantanal: PANTANAL_MAP } as const;

const point = z.strictObject({ x: z.number(), y: z.number() });

export const scenarioSchema = z
  .strictObject({
    version: z.literal(1),
    id: z.string().min(1),
    map: z.enum(["pantanal"]),
    /** Fixed simulation step, ms. */
    stepMs: z.int().min(10).max(1000),
    drone: z.strictObject({
      /** Where the drone starts, and where it returns to. */
      home: point,
      /** Energy at start, Wh. Default: full battery. */
      initialEnergyWh: z.number().positive().max(100).optional(),
    }),
    wind: z.strictObject({
      meanSpeed: z.number().nonnegative(),
      fromDegrees: z.number(),
      gusts: z.strictObject({
        minGapS: z.number().positive(),
        maxGapS: z.number().positive(),
        minDurationS: z.number().positive(),
        maxDurationS: z.number().positive(),
        maxExtraSpeed: z.number().nonnegative(),
        maxDeviationDeg: z.number().nonnegative(),
      }),
    }),
    population: z.array(
      z.strictObject({
        sector: z.enum(SECTOR_IDS),
        species: z.enum(SPECIES),
        count: z.int().nonnegative().max(200),
      }),
    ),
  })
  .superRefine((scenario, ctx) => {
    const map = MAPS[scenario.map];
    const { home } = scenario.drone;
    if (!isInsideMap(map, home)) {
      ctx.addIssue({ code: "custom", path: ["drone", "home"], message: "home is outside the map" });
    } else if (noFlyZonesAt(map, home).length > 0) {
      ctx.addIssue({
        code: "custom",
        path: ["drone", "home"],
        message: "home is in a no-fly zone",
      });
    }
  });

export type Scenario = z.infer<typeof scenarioSchema>;

/** Validate unknown data as a scenario. Throws a ZodError that names every invalid field. */
export function parseScenario(data: unknown): Scenario {
  return scenarioSchema.parse(data);
}

export function scenarioMap(scenario: Scenario): WorldMap {
  return MAPS[scenario.map];
}

/** Default survey: every sector populated, base on the river's south bank between A and B. */
export const DEFAULT_SCENARIO: Scenario = {
  version: 1,
  id: "pantanal-survey",
  map: "pantanal",
  stepMs: 50,
  drone: { home: { x: 1000, y: 150 } },
  wind: PANTANAL_WIND,
  population: [
    { sector: "A", species: "capybara", count: 14 },
    { sector: "A", species: "caiman", count: 6 },
    { sector: "B", species: "caiman", count: 9 },
    { sector: "B", species: "capybara", count: 8 },
    { sector: "B", species: "jabiru", count: 5 },
    { sector: "C", species: "caiman", count: 7 },
    { sector: "C", species: "capybara", count: 10 },
    { sector: "D", species: "jabiru", count: 7 },
    { sector: "D", species: "jaguar", count: 1 },
    { sector: "E", species: "jabiru", count: 11 },
    { sector: "F", species: "jaguar", count: 2 },
    { sector: "F", species: "jabiru", count: 4 },
  ],
};

/**
 * The same place with the animals badly spread: crowds in two sectors, few or none in the
 * others. The nesting colony in E is empty, so what the map suggests is not what is there.
 */
export const UNEVEN_SCENARIO: Scenario = {
  ...DEFAULT_SCENARIO,
  id: "pantanal-uneven",
  population: [
    { sector: "A", species: "capybara", count: 40 },
    { sector: "A", species: "caiman", count: 3 },
    { sector: "B", species: "caiman", count: 2 },
    { sector: "C", species: "caiman", count: 25 },
    { sector: "C", species: "capybara", count: 5 },
    { sector: "D", species: "jabiru", count: 3 },
    { sector: "E", species: "jaguar", count: 1 },
    { sector: "F", species: "jaguar", count: 1 },
  ],
};

/** Every built-in world, the default one first. */
export const SCENARIOS: readonly Scenario[] = [DEFAULT_SCENARIO, UNEVEN_SCENARIO];
