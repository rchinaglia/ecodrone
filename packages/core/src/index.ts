/** Version of the simulation engine. Bumped when simulation behavior changes. */
export const CORE_VERSION = "0.0.0";

export { Rng } from "./rng.js";
export { FixedClock } from "./clock.js";
export * from "./geometry.js";
export * from "./map.js";
export { PANTANAL_MAP } from "./pantanal-map.js";
export * from "./drone.js";
export * from "./wind.js";
export * from "./energy.js";
export { maxTrackSpeed } from "./flight.js";
export * from "./animals.js";
export {
  DEFAULT_SCENARIO,
  parseScenario,
  scenarioMap,
  SCENARIOS,
  scenarioSchema,
  UNEVEN_SCENARIO,
  type Scenario,
} from "./scenario.js";
export * from "./trace.js";
export { createSim, Simulation, type PhotoResult, type SimEvent } from "./simulation.js";
export * from "./camera.js";
export * from "./route.js";
export * from "./commands.js";
export { MANUAL, NEUTRAL_STICKS, type Sticks } from "./manual.js";
export { recreate } from "./recreate.js";
