import {
  DEFAULT_SCENARIO,
  UNEVEN_SCENARIO,
  type Scenario,
  type SectorId,
  type Species,
} from "@ecodrone/core";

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

/** The same question in the world where the animals are badly spread. */
function uneven(mission: EvalMission): EvalMission {
  return { ...mission, id: `${mission.id}-uneven`, scenario: UNEVEN_SCENARIO };
}

/**
 * The fixed set. Each mission is hard for a different reason, and the answers go from none to
 * 40 animals, so no constant guess does well. All of them use built-in scenarios, so a person
 * can fly the same ones in the piloted mode.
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
  // None, in a sector full of other animals. A single false positive is already an error.
  count("Quantas onças há no setor B?", "jaguar", "B", 48),
  // None, far from home: the flight leaves little battery to spare.
  count("How many caimans live in sector D?", "caiman", "D", 49),
  // A single animal in a whole sector.
  count("Conte as onças do setor D.", "jaguar", "D", 50),
  // A crowd: telling neighbors apart matters more than finding them.
  uneven(count("Conte as capivaras do setor A.", "capybara", "A", 51)),
  // A crowd around the water, next to a no-fly zone.
  uneven(count("Quantos jacarés há no setor C?", "caiman", "C", 52)),
  // None, in the sector of the nesting colony: the map suggests many.
  uneven(count("Conte os tuiuiús do setor E.", "jabiru", "E", 53)),
];

/** The cheap subset for scheduled runs with a real model: some, many and none. */
export const SMOKE_MISSIONS: readonly EvalMission[] = MISSIONS.filter(({ id }) =>
  ["caiman-B", "capybara-A-uneven", "jabiru-E-uneven"].includes(id),
);
