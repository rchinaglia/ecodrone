import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { loadEnvFile } from "node:process";
import { parseArgs } from "node:util";
import { OpenRouterModel, readModelConfig, UsageError } from "@ecodrone/agent";
import { parseTrace, traceToJsonl } from "@ecodrone/core";
import { BAD_PILOTS } from "./bad-pilots.js";
import { MISSIONS, SMOKE_MISSIONS } from "./missions.js";
import { toMarkdown } from "./report.js";
import { isBroken, runSuite, scoreHuman, type EvalRun, type Pilot } from "./run.js";
import { surveyorModel } from "./surveyor.js";

/**
 * `pnpm evals`: free by default. A real model flies only with --real, never because a key
 * happens to be in the environment.
 */

const USAGE = `Usage: pnpm evals [options]

  --smoke             only the small set of missions
  --bad               also the pilots that fail on purpose, to see the metrics react
  --human <file>      add a trace saved in the piloted mode (can be repeated)
  --real              also fly with a real model. Spends credits: needs a key and a budget
  --model <id>        model on OpenRouter (default: OPENROUTER_MODEL)
  --budget <usd>      for the whole run (default: EVAL_BUDGET_USD)
  --mission-budget <usd>  for each mission (default: 0.10)
  --repeat <n>        times the real model flies each mission (default: 1)
  --out <folder>      where to save the report (default: runs/evals-<date>)`;

const SCRIPTED: readonly Pilot[] = [{ id: "surveyor (script)", model: surveyorModel }];

function readOptions() {
  try {
    return parseArgs({
      options: {
        smoke: { type: "boolean", default: false },
        bad: { type: "boolean", default: false },
        human: { type: "string", multiple: true, default: [] },
        real: { type: "boolean", default: false },
        model: { type: "string" },
        budget: { type: "string" },
        "mission-budget": { type: "string", default: "0.10" },
        repeat: { type: "string", default: "1" },
        out: { type: "string" },
      },
    }).values;
  } catch (error) {
    throw new UsageError(`${error instanceof Error ? error.message : String(error)}\n\n${USAGE}`);
  }
}

function positive(name: string, text: string): number {
  const value = Number(text);
  if (!Number.isFinite(value) || value <= 0) {
    throw new UsageError(`--${name} must be a positive number, got "${text}"`);
  }
  return value;
}

async function main(): Promise<void> {
  const options = readOptions();
  const missions = options.smoke ? SMOKE_MISSIONS : MISSIONS;
  const runs: EvalRun[] = [];
  const skipped: string[] = [];
  const out =
    options.out ?? join("runs", `evals-${new Date().toISOString().replace(/[:.]/g, "-")}`);

  // Everything that can be wrong in the command is checked before anything is spent.
  let real:
    { pilot: Pilot; budgetUsd: number; missionBudgetUsd: number; repeats: number } | undefined;
  if (options.real) {
    if (existsSync(".env")) loadEnvFile(".env");
    const { model: id, apiKey, budgetUsd } = readModelConfig(options, process.env);
    const model = new OpenRouterModel({
      apiKey,
      model: id,
      onRetry: ({ ms, reason }) => {
        console.log(`  waiting ${(ms / 1000).toFixed(0)} s, ${reason}`);
      },
    });
    const missionBudgetUsd = positive("mission-budget", options["mission-budget"]);
    const repeats = positive("repeat", options.repeat);
    if (missionBudgetUsd > budgetUsd) {
      throw new UsageError("the budget does not pay for a single mission");
    }
    real = { pilot: { id, model: () => model }, budgetUsd, missionBudgetUsd, repeats };
  }
  for (const file of options.human) {
    try {
      runs.push(scoreHuman(parseTrace(readFileSync(file, "utf8")), MISSIONS));
    } catch (error) {
      throw new UsageError(`${file}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  mkdirSync(out, { recursive: true });

  const show = ({ pilot, mission, score, agent }: EvalRun) => {
    const answer = String(score.answer ?? "none");
    console.log(
      `${pilot} | ${mission}: ${answer} of ${String(score.truth)} (${agent?.stop ?? "-"})`,
    );
  };
  runs.forEach(show);
  for (const pilot of [...SCRIPTED, ...(options.bad ? Object.values(BAD_PILOTS) : [])]) {
    // Scripts cost nothing and take no thinking time: a clock would only add noise.
    const suite = await runSuite(pilot, { missions, now: () => 0, onRun: show });
    runs.push(...suite.runs);
  }
  if (real !== undefined) {
    const { pilot, ...limits } = real;
    const suite = await runSuite(pilot, {
      missions,
      ...limits,
      // Saved as they happen: they cost money, and a crash must not lose them.
      onRun: (run, { trace, log }) => {
        show(run);
        const name = join(out, `${run.mission}-${String(run.repeat)}`);
        writeFileSync(`${name}.trace.jsonl`, traceToJsonl(trace));
        writeFileSync(`${name}.agent.jsonl`, log.map((e) => JSON.stringify(e) + "\n").join(""));
      },
    });
    runs.push(...suite.runs);
    skipped.push(...suite.skipped);
  }

  const markdown = toMarkdown({ runs, skipped });
  writeFileSync(join(out, "report.md"), markdown);
  writeFileSync(join(out, "report.json"), JSON.stringify({ runs, skipped }, null, 2) + "\n");
  console.log(`\n${markdown}\nSaved in ${out}`);
  if (runs.some(isBroken) || skipped.length > 0) process.exitCode = 1;
}

try {
  await main();
} catch (error) {
  if (!(error instanceof UsageError)) throw error;
  console.error(error.message);
  process.exitCode = 2;
}
