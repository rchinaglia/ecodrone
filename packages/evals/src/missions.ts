import { DEFAULT_SCENARIO, type Scenario, type SectorId, type Species } from "@ecodrone/core";

/** One exam question: what is asked, in which world, and what counts as an answer. */
export interface EvalMission {
  readonly id: string;
  /** Sent to the agent as it is. */
  readonly prompt: string;
  readonly species: Species;
  readonly sector: SectorId;
  readonly scenario: Scenario;
  readonly seed: number;
}

function count(prompt: string, species: Species, sector: SectorId, seed: number): EvalMission {
  return { id: `${species}-${sector}`, prompt, species, sector, seed, scenario: DEFAULT_SCENARIO };
}

/**
 * The fixed set. Each mission is hard for a different reason. All of them use the default
 * scenario, so a person can fly the same ones in the piloted mode.
 */
export const MISSIONS: readonly EvalMission[] = [
  // Animals in the water, partly submerged.
  count("Conte os jacarés do setor B.", "caiman", "B", 42),
  // Many small animals close to each other.
  count("Quantas capivaras há no setor A?", "capybara", "A", 43),
  // The nesting colony, a no-fly zone, is in the middle of the way.
  count("Conte os tuiuiús do setor E.", "jabiru", "E", 44),
  // Another no-fly zone, and a mission in English.
  count("How many capybaras are in sector C?", "capybara", "C", 45),
  // Two animals hidden by the forest.
  count("Conte as onças do setor F.", "jaguar", "F", 46),
  // Open field, spread over the whole sector.
  count("Quantos tuiuiús vivem no setor D?", "jabiru", "D", 47),
];

/** The cheap subset for scheduled runs with a real model. */
export const SMOKE_MISSIONS: readonly EvalMission[] = MISSIONS.filter(({ id }) =>
  ["caiman-B", "jabiru-E", "jaguar-F"].includes(id),
);
