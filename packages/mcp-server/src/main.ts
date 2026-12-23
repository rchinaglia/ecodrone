import { readFileSync, writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { Commands, createSim, DEFAULT_SCENARIO, traceToJsonl } from "@ecodrone/core";
import { serveStdio } from "@modelcontextprotocol/server/stdio";
import { createDroneServer } from "./server.js";

/**
 * Entry point over stdio: one process, one mission. This is the only file here that holds
 * the simulation, to create it and to save its trace.
 *
 * stdout belongs to the protocol. Anything for people goes to stderr.
 */

const { values } = parseArgs({
  options: {
    seed: { type: "string", default: "42" },
    /** JSON file with a scenario. Default: the built-in survey. */
    scenario: { type: "string" },
    /** Where to save the mission trace at the end. It contains the ground truth. */
    trace: { type: "string" },
  },
});

const seed = Number(values.seed);
if (!Number.isSafeInteger(seed) || seed < 0) {
  throw new Error(`--seed must be a non-negative integer, got "${values.seed}"`);
}
const scenario: unknown =
  values.scenario === undefined
    ? DEFAULT_SCENARIO
    : JSON.parse(readFileSync(values.scenario, "utf8"));

const sim = createSim(scenario, seed);
const commands = new Commands(sim);

const { trace } = values;
if (trace !== undefined) {
  // "exit" covers the client closing the pipe and the signals below.
  process.on("exit", () => {
    writeFileSync(trace, traceToJsonl(sim.trace()));
  });
}
for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => process.exit(0));
}

serveStdio(() => createDroneServer(commands));
console.error("EcoDrone MCP server ready on stdio");
