import { existsSync } from "node:fs";
import { join } from "node:path";
import { loadEnvFile } from "node:process";
import { readConfig, UsageError } from "./config.js";
import { flyMission } from "./fly.js";
import type { AgentLogEntry } from "./mission.js";
import { OpenRouterModel } from "./openrouter.js";

/** `pnpm mission "..."`: one mission with a real model. Spends real credits. */

const short = (text: string) => (text.length > 160 ? `${text.slice(0, 157)}...` : text);
const usd = (value: number) => `US$${value.toFixed(4)}`;

function show(entry: AgentLogEntry): void {
  if (entry.type === "model") {
    console.log(`\n[${String(entry.step)}] ${usd(entry.usage.costUsd)} ${short(entry.text)}`);
  } else if (entry.type === "tool") {
    const { name, arguments: args } = entry.call;
    console.log(`  ${entry.isError ? "x" : ">"} ${name} ${args}`);
    if (entry.isError) console.log(`    ${short(entry.text)}`);
  }
}

try {
  if (existsSync(".env")) loadEnvFile(".env");
  const config = readConfig(process.argv.slice(2), process.env);
  const { mission, model, seed, scenario, budgetUsd } = config;
  const out = config.out ?? join("runs", new Date().toISOString().replace(/[:.]/g, "-"));
  console.log(`${model}, budget ${usd(budgetUsd)}, logs in ${out}`);

  const result = await flyMission({
    mission,
    model: new OpenRouterModel({
      apiKey: config.apiKey,
      model,
      onRetry: ({ ms, reason }) => {
        console.log(`  waiting ${(ms / 1000).toFixed(0)} s, ${short(reason)}`);
      },
    }),
    seed,
    scenario,
    limits: { maxCostUsd: budgetUsd },
    out,
    onEntry: show,
  });
  const { usage } = result;
  console.log(`\n${result.text}\n`);
  console.log(`stop: ${result.stop}, model calls: ${String(result.steps)}`);
  console.log(`tool calls: ${String(result.toolCalls)}, with errors: ${String(result.toolErrors)}`);
  console.log(
    `tokens: ${String(usage.promptTokens)} in, ${String(usage.completionTokens)} out, cost: ${usd(usage.costUsd)}`,
  );
  if (result.stop !== "finished") process.exitCode = 1;
} catch (error) {
  if (!(error instanceof UsageError)) throw error;
  console.error(error.message);
  process.exitCode = 2;
}
