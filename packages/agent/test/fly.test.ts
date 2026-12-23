import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseTrace } from "@ecodrone/core";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { readConfig } from "../src/config.js";
import { calls, FakeModel, flyMission, says, UsageError } from "../src/index.js";

describe("settings", () => {
  const env = { OPENROUTER_API_KEY: "test-key", OPENROUTER_MODEL: "some/model" };

  it("reads the mission, with safe defaults", () => {
    expect(readConfig(["Conte os jacarés"], env)).toMatchObject({
      mission: "Conte os jacarés",
      seed: "42",
      model: "some/model",
      budgetUsd: 0.1,
    });
  });

  it("prefers the command line to the environment", () => {
    const args = ["m", "--model", "other/model", "--budget", "0.02", "--seed", "7"];
    expect(readConfig(args, { ...env, EVAL_BUDGET_USD: "3" })).toMatchObject({
      model: "other/model",
      budgetUsd: 0.02,
      seed: "7",
    });
    expect(readConfig(["m"], { ...env, EVAL_BUDGET_USD: "3" }).budgetUsd).toBe(3);
  });

  it.each([
    ["no mission", [], env],
    ["mission without quotes", ["count", "caimans"], env],
    ["unknown option", ["m", "--fast"], env],
    ["no key", ["m"], { ...env, OPENROUTER_API_KEY: "" }],
    ["no model", ["m"], { ...env, OPENROUTER_MODEL: " " }],
    ["a budget that is not a number", ["m", "--budget", "lots"], env],
    ["a negative budget", ["m", "--budget=-1"], env],
  ])("explains what is wrong: %s", (_, args, environment) => {
    expect(() => readConfig(args, environment)).toThrow(UsageError);
  });
});

describe("a flight against a server in another process", () => {
  let out = "";
  beforeEach(() => {
    out = mkdtempSync(join(tmpdir(), "ecodrone-"));
  });
  afterEach(() => {
    rmSync(out, { recursive: true, force: true });
  });

  it("saves the agent's log and the simulator's trace", async () => {
    const model = new FakeModel([
      calls(["takeoff", { altitude_m: 30 }]),
      calls(["land"], ["report", { species: "caiman", sector: "B", count: 3 }]),
      says("done"),
    ]);
    const outcome = await flyMission({ mission: "m", model, seed: "7", out });
    expect(outcome).toMatchObject({ stop: "finished", toolCalls: 3, toolErrors: 0 });

    const log = readFileSync(join(out, "agent.jsonl"), "utf8").trim().split("\n");
    const types = log.map((line) => (JSON.parse(line) as { type: string }).type);
    expect(types).toEqual(["start", "model", "tool", "model", "tool", "tool", "model", "end"]);
    const trace = parseTrace(readFileSync(join(out, "trace.jsonl"), "utf8"));
    expect(trace.header.seed).toBe(7);
    expect(trace.entries.some((e) => e.type === "command" && e.name === "report")).toBe(true);
  }, 30_000);
});
