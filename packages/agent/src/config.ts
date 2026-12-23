import { parseArgs } from "node:util";
import { DEFAULT_LIMITS } from "./mission.js";

/** Settings of `pnpm mission`, from the command line and the environment. */
export interface MissionConfig {
  readonly mission: string;
  readonly seed: string;
  readonly scenario: string | undefined;
  readonly model: string;
  readonly apiKey: string;
  readonly budgetUsd: number;
  /** Folder for the logs. Undefined: a new one under runs/. */
  readonly out: string | undefined;
}

/** A mistake of the person at the keyboard: shown as a message, without a stack. */
export class UsageError extends Error {
  override readonly name = "UsageError";
}

export const USAGE = `Usage: pnpm mission "count the caimans in sector B" [options]

  --seed <n>          world to fly in (default 42)
  --scenario <file>   scenario in JSON (default: the built-in survey)
  --model <id>        model on OpenRouter (default: OPENROUTER_MODEL)
  --budget <usd>      stop before spending more than this (default: EVAL_BUDGET_USD, or ${String(DEFAULT_LIMITS.maxCostUsd)})
  --out <folder>      where to save the logs (default: runs/<date>)

OPENROUTER_API_KEY must be set, usually in .env. This command spends real credits.`;

export function readConfig(
  argv: readonly string[],
  env: Readonly<Record<string, string | undefined>>,
): MissionConfig {
  const { values, positionals } = parse(argv);
  const [mission, ...extra] = positionals;
  if (mission === undefined || mission.trim() === "" || extra.length > 0) {
    throw new UsageError(`write the mission as one text, between quotes\n\n${USAGE}`);
  }
  return {
    mission,
    seed: values.seed,
    scenario: values.scenario,
    out: values.out,
    ...readModelConfig(values, env, DEFAULT_LIMITS.maxCostUsd),
  };
}

/** Model, key and budget: shared with the evals. An empty variable counts as missing. */
export function readModelConfig(
  options: { readonly model?: string | undefined; readonly budget?: string | undefined },
  env: Readonly<Record<string, string | undefined>>,
  defaultBudgetUsd?: number,
): Pick<MissionConfig, "model" | "apiKey" | "budgetUsd"> {
  const given = (value: string | undefined) => (value?.trim() ? value.trim() : undefined);
  const apiKey = given(env["OPENROUTER_API_KEY"]);
  if (apiKey === undefined) throw new UsageError("OPENROUTER_API_KEY is not set: add it to .env");
  const model = given(options.model) ?? given(env["OPENROUTER_MODEL"]);
  if (model === undefined) throw new UsageError("choose a model: --model or OPENROUTER_MODEL");
  const budget = given(options.budget) ?? given(env["EVAL_BUDGET_USD"]);
  const budgetUsd = budget === undefined ? defaultBudgetUsd : Number(budget);
  if (budgetUsd === undefined) {
    throw new UsageError("set a budget in dollars: --budget or EVAL_BUDGET_USD");
  }
  if (!Number.isFinite(budgetUsd) || budgetUsd <= 0) {
    throw new UsageError(`the budget must be a positive number of dollars, got "${budget ?? ""}"`);
  }
  return { model, apiKey, budgetUsd };
}

function parse(argv: readonly string[]) {
  try {
    return parseArgs({
      args: [...argv],
      allowPositionals: true,
      options: {
        seed: { type: "string", default: "42" },
        scenario: { type: "string" },
        model: { type: "string" },
        budget: { type: "string" },
        out: { type: "string" },
      },
    });
  } catch (error) {
    throw new UsageError(`${error instanceof Error ? error.message : String(error)}\n\n${USAGE}`);
  }
}
