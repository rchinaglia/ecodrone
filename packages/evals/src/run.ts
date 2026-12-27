import {
  mcpToolbox,
  runMission,
  type AgentLogEntry,
  type ChatModel,
  type MissionLimits,
  type StopReason,
  type Usage,
} from "@ecodrone/agent";
import { Commands, createSim, recreate, traceToJsonl, type Trace } from "@ecodrone/core";
import { createDroneServer } from "@ecodrone/mcp-server";
import { Client, InMemoryTransport } from "@modelcontextprotocol/client";
import type { EvalMission } from "./missions.js";
import { scoreTrace, type Score } from "./score.js";

/** Whoever takes the exam. Real models and scripted ones go through the same agent loop. */
export interface Pilot {
  readonly id: string;
  /** A model for one mission. Scripts depend on the mission; real models do not. */
  readonly model: (mission: EvalMission) => ChatModel;
  readonly limits?: Partial<MissionLimits>;
}

export interface EvalRun {
  readonly pilot: string;
  readonly mission: string;
  readonly repeat: number;
  /** Missing when a person flew. */
  readonly agent?: {
    readonly stop: StopReason;
    /** The reason, when the provider or the server failed. */
    readonly text: string;
    readonly steps: number;
    readonly toolErrors: number;
    readonly usage: Usage;
    readonly ms: number;
  };
  readonly score: Score;
}

/** A provider or server failure says nothing about the pilot, so it is kept out of averages. */
export function isBroken({ agent }: EvalRun): boolean {
  return agent?.stop === "model_error" || agent?.stop === "server_error";
}

export interface RunFiles {
  readonly trace: Trace;
  readonly log: readonly AgentLogEntry[];
}

export async function runOne(
  pilot: Pilot,
  mission: EvalMission,
  repeat = 1,
  limits: Partial<MissionLimits> = {},
  now?: () => number,
): Promise<{ run: EvalRun; files: RunFiles }> {
  const sim = createSim(mission.scenario, mission.seed);
  const server = createDroneServer(new Commands(sim));
  const client = new Client({ name: "ecodrone-evals", version: "0.0.0" });
  const [a, b] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(a), client.connect(b)]);
  const log: AgentLogEntry[] = [];
  try {
    const { stop, text, steps, toolErrors, usage, ms } = await runMission({
      mission: mission.prompt,
      model: pilot.model(mission),
      toolbox: await mcpToolbox(client),
      limits: { ...pilot.limits, ...limits },
      log: (entry) => log.push(entry),
      ...(now === undefined ? {} : { now }),
    });
    const trace = sim.trace();
    const run: EvalRun = {
      pilot: pilot.id,
      mission: mission.id,
      repeat,
      agent: { stop, text, steps, toolErrors, usage, ms },
      score: scoreTrace(trace, mission),
    };
    return { run, files: { trace, log } };
  } finally {
    await client.close();
  }
}

/** Dollars are not exact in binary: three times 0.10 must fit in 0.30. */
const ROUNDING_USD = 1e-9;

export interface Suite {
  readonly runs: readonly EvalRun[];
  /** Missions not flown because the money for them was over. */
  readonly skipped: readonly string[];
}

export interface SuiteOptions {
  readonly missions: readonly EvalMission[];
  readonly repeats?: number;
  /** For the whole suite. Undefined: no spending limit, for pilots that cost nothing. */
  readonly budgetUsd?: number;
  /** For each mission. */
  readonly missionBudgetUsd?: number;
  readonly now?: () => number;
  readonly onRun?: (run: EvalRun, files: RunFiles) => void;
}

/**
 * Fly every mission, one after the other. A mission only starts if its whole budget is still
 * available: a mission cut short by the leftovers of the others would get an unfair score.
 */
export async function runSuite(pilot: Pilot, options: SuiteOptions): Promise<Suite> {
  const { missions, repeats = 1, budgetUsd = Infinity, missionBudgetUsd = 0.1 } = options;
  const runs: EvalRun[] = [];
  const skipped: string[] = [];
  let spentUsd = 0;
  // Every mission once before any is repeated, so a short budget still covers the whole set.
  for (let repeat = 1; repeat <= repeats; repeat++) {
    for (const mission of missions) {
      if (spentUsd + missionBudgetUsd > budgetUsd + ROUNDING_USD) {
        skipped.push(`${mission.id} #${String(repeat)}`);
        continue;
      }
      const limits = { maxCostUsd: missionBudgetUsd };
      const { run, files } = await runOne(pilot, mission, repeat, limits, options.now);
      spentUsd += run.agent?.usage.costUsd ?? 0;
      runs.push(run);
      options.onRun?.(run, files);
    }
  }
  return { runs, skipped };
}

/**
 * Score a mission flown by a person in the piloted mode. The trace must match one of the
 * missions, and its own commands: it is flown again and must come out identical.
 */
export function scoreHuman(trace: Trace, missions: readonly EvalMission[]): EvalRun {
  const report = trace.entries.findLast(
    (e) => e.type === "command" && e.name === "report" && e.rejected === undefined,
  );
  if (report?.type !== "command") throw new Error("this flight has no report");
  const { species, sector } = report.args;
  const { seed, scenario } = trace.header;
  const mission = missions.find(
    (m) =>
      m.seed === seed &&
      m.species === species &&
      m.sector === sector &&
      m.scenario.id === scenario.id,
  );
  if (mission === undefined) {
    const known = missions.map(
      (m) => `${m.species} in ${m.sector}, seed ${String(m.seed)}, world ${m.scenario.id}`,
    );
    throw new Error(`this flight is not one of the missions:\n  ${known.join("\n  ")}`);
  }
  if (traceToJsonl(recreate(trace).trace()) !== traceToJsonl(trace)) {
    throw new Error("this trace does not match its own commands");
  }
  if (JSON.stringify(scenario) !== JSON.stringify(createSim(mission.scenario, seed).scenario)) {
    throw new Error("this flight used a modified scenario");
  }
  return { pilot: "human", mission: mission.id, repeat: 1, score: scoreTrace(trace, mission) };
}
