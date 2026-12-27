import type { EvalMission } from "../src/index.js";

/** How many animals the scenario puts there; a species that is not listed has none. */
export function trueAnswer({ scenario, species, sector }: EvalMission): number {
  const entry = scenario.population.find((p) => p.species === species && p.sector === sector);
  return entry?.count ?? 0;
}
