import { SPECIES } from "./animals.js";
import { Commands } from "./commands.js";
import { SECTOR_IDS } from "./map.js";
import { createSim, type Simulation } from "./simulation.js";
import type { Trace, TraceCommand } from "./trace.js";

/**
 * Fly a recorded mission again from its scenario, seed and commands. The result must have
 * exactly the same trace, so a trace is also a proof of what was done: one with edited
 * photos or positions does not match its own commands.
 */
export function recreate(trace: Trace): Simulation {
  const { scenario, seed } = trace.header;
  const sim = createSim(scenario, seed);
  const commands = new Commands(sim);
  const log = trace.entries.filter((e) => e.type === "command");
  const endMs = trace.entries.at(-1)?.t ?? 0;
  let next = 0;
  for (;;) {
    for (let entry = log[next]; entry !== undefined && entry.t <= sim.nowMs; entry = log[++next]) {
      issue(commands, entry);
    }
    if (sim.nowMs >= endMs) return sim;
    commands.step();
  }
}

function issue(commands: Commands, { name, args }: TraceCommand): void {
  const num = (key: string): number => {
    const value = args[key];
    // JSON has no NaN: an invalid number was stored as null and never reaches this point.
    if (typeof value !== "number") throw new Error(`command ${name}: ${key} must be a number`);
    return value;
  };
  const oneOf = <T extends string>(key: string, options: readonly T[]): T => {
    const found = options.find((option) => option === args[key]);
    if (found === undefined) throw new Error(`command ${name}: unknown ${key}`);
    return found;
  };
  switch (name) {
    case "takeOff":
      commands.takeOff(num("altitude"));
      return;
    case "goTo":
      commands.goTo({ x: num("x"), y: num("y") });
      return;
    case "goToSector":
      commands.goToSector(oneOf("sector", SECTOR_IDS));
      return;
    case "setAltitude":
      commands.setAltitude(num("altitude"));
      return;
    case "setHeading":
      commands.setHeading(num("degrees"));
      return;
    case "setGimbal":
      commands.setGimbal(num("pitch"));
      return;
    case "land":
      commands.land();
      return;
    case "takePhoto":
      commands.takePhoto();
      return;
    case "sticks":
      commands.setSticks({
        forward: num("forward"),
        right: num("right"),
        climb: num("climb"),
        yaw: num("yaw"),
        gimbal: num("gimbal"),
      });
      return;
    case "report":
      commands.submitReport({
        species: oneOf("species", SPECIES),
        sector: oneOf("sector", SECTOR_IDS),
        count: num("count"),
      });
      return;
    case "manualLimit":
      return; // a consequence of the sticks, not an input
    default:
      throw new Error(`unknown command in trace: ${name}`);
  }
}
