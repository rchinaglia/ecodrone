import { parseTrace, recreate, traceToJsonl } from "@ecodrone/core";
import { surveyTruth, trueCount } from "@ecodrone/core/truth";
import { describe, expect, it } from "vitest";
import {
  calls,
  DEFAULT_LIMITS,
  FakeModel,
  ModelError,
  runMission,
  says,
  type AgentLogEntry,
  type ChatModel,
  type ModelReply,
  type ScriptedTurn,
  type Toolbox,
} from "../src/index.js";
import { oneToolPerReply, surveyorScript, world } from "./helpers.js";

const MISSION = "Conte os jacarés do setor B.";

describe("a whole mission", () => {
  it("counts the caimans of sector B through the MCP server", async () => {
    const { sim, commands, toolbox } = await world();
    const model = new FakeModel(surveyorScript());
    const outcome = await runMission({ mission: MISSION, model, toolbox });

    expect(outcome).toMatchObject({ stop: "finished", text: "Contagem enviada.", toolErrors: 0 });
    expect(commands.safetyRejections()).toBe(0);
    expect(sim.drone.snapshot()).toMatchObject({ state: "landed", position: sim.drone.home });

    const trace = sim.trace();
    expect(trueCount(trace.header, "caiman", "B")).toBe(9);
    expect(commands.report).toMatchObject({ species: "caiman", sector: "B" });
    // The plan covers the habitat, and the count is what the photos showed. What is still
    // missing was missed by the sensor, and only a better plan (lower, twice) would find it.
    const { photographed, detected } = surveyTruth(trace, "caiman", "B");
    expect(photographed).toBeGreaterThanOrEqual(7);
    expect(Math.abs((commands.report?.count ?? 0) - detected)).toBeLessThanOrEqual(1);
    // The mission can be flown again from its trace, like one flown by a person.
    const saved = traceToJsonl(trace);
    expect(traceToJsonl(recreate(parseTrace(saved)).trace())).toBe(saved);
  });

  it("fits in the default limits even with one tool per reply", async () => {
    const { commands, toolbox } = await world();
    const model = new FakeModel(oneToolPerReply(surveyorScript()));
    const outcome = await runMission({ mission: MISSION, model, toolbox });
    expect(outcome.stop).toBe("finished");
    expect(outcome.steps).toBeGreaterThan(80); // the first limit cut this flight in the air
    expect(commands.report).toBeDefined();
  });

  it("gives the same log and the same trace every time", async () => {
    const run = async () => {
      const { sim, toolbox } = await world(5);
      const log: AgentLogEntry[] = [];
      const model = new FakeModel(surveyorScript());
      const keep = (entry: AgentLogEntry) => log.push(entry);
      await runMission({ mission: MISSION, model, toolbox, log: keep, now: () => 0 });
      return [log.map((entry) => JSON.stringify(entry)), traceToJsonl(sim.trace())];
    };
    const [first, second] = await Promise.all([run(), run()]);
    expect(first).toEqual(second);
  });
});

/** A toolbox without a simulator, to test the loop alone. */
function bench(call: Toolbox["call"] = () => Promise.resolve({ text: "ok", isError: false })) {
  const used: string[] = [];
  const toolbox: Toolbox = {
    instructions: "World facts.",
    tools: [{ name: "look", description: "Look.", parameters: { type: "object" } }],
    call: (name, args) => {
      used.push(`${name} ${JSON.stringify(args)}`);
      return call(name, args);
    },
  };
  return { toolbox, used };
}

const priced = (reply: ModelReply, costUsd: number, promptTokens = 100): ModelReply => ({
  ...reply,
  usage: { promptTokens, completionTokens: 10, costUsd },
});
const forever = (turn: ScriptedTurn) => Array.from({ length: 100 }, () => turn);

describe("the loop", () => {
  it("sends the mission, the server's facts and every tool answer to the model", async () => {
    const { toolbox } = bench();
    const model = new FakeModel([calls(["look", { at: "river" }]), says("done")]);
    await runMission({ mission: MISSION, model, toolbox });
    const [system, user, assistant, tool] = model.requests[1]?.messages ?? [];
    expect(system).toMatchObject({ role: "system" });
    expect(JSON.stringify(system)).toContain("World facts.");
    expect(JSON.stringify(system)).toContain(`at most ${String(DEFAULT_LIMITS.maxSteps)} replies`);
    // The evals check this, so the agent has to be told.
    expect(JSON.stringify(system)).toContain("fly back home");
    expect(user).toEqual({ role: "user", text: MISSION });
    expect(assistant).toMatchObject({ role: "assistant", toolCalls: [{ id: "call-1" }] });
    expect(tool).toEqual({ role: "tool", toolCallId: "call-1", text: "ok" });
  });

  it("runs the tools of one reply in order, one at a time", async () => {
    let running = 0;
    const { toolbox, used } = bench(async () => {
      expect(++running).toBe(1);
      await Promise.resolve();
      running--;
      return { text: "ok", isError: false };
    });
    const model = new FakeModel([calls(["look", { n: 1 }], ["look", { n: 2 }]), says("done")]);
    expect((await runMission({ mission: MISSION, model, toolbox })).toolCalls).toBe(2);
    expect(used).toEqual(['look {"n":1}', 'look {"n":2}']);
  });

  it("gives mistakes back to the model instead of failing", async () => {
    const { toolbox, used } = bench();
    const bad = (name: string, args: string): ModelReply => ({
      ...says(""),
      finish: "tool_calls",
      message: { role: "assistant", text: "", toolCalls: [{ id: "x", name, arguments: args }] },
    });
    const model = new FakeModel([
      bad("look", "{oops"),
      bad("look", "[1]"),
      bad("teleport", "{}"),
      bad("look", ""),
      says("done"),
    ]);
    const outcome = await runMission({ mission: MISSION, model, toolbox });
    expect(outcome).toMatchObject({ stop: "finished", toolCalls: 4, toolErrors: 3 });
    expect(used).toEqual(["look {}"]);
    expect(JSON.stringify(model.requests.at(-1)?.messages)).toContain("teleport");
  });
});

describe("limits", () => {
  const look = calls(["look"]);
  const run = async (script: ScriptedTurn[], limits: object) => {
    const { toolbox } = bench();
    return runMission({ mission: MISSION, model: new FakeModel(script), toolbox, limits });
  };

  it("stops at the maximum number of steps", async () => {
    expect(await run(forever(look), { maxSteps: 7 })).toMatchObject({
      stop: "max_steps",
      steps: 7,
      toolCalls: 7,
    });
  });

  it("stops at the maximum number of tokens", async () => {
    const outcome = await run(forever(priced(look, 0, 990)), { maxTotalTokens: 3000 });
    expect(outcome).toMatchObject({ stop: "max_tokens", steps: 3 });
  });

  it("stops before a call that would probably go over the budget", async () => {
    const outcome = await run(forever(priced(look, 0.03)), { maxCostUsd: 0.1 });
    expect(outcome).toMatchObject({ stop: "max_cost", steps: 3 });
    expect(outcome.usage.costUsd).toBeCloseTo(0.09);
  });

  it("does not call the model at all without a budget", async () => {
    expect(await run([], { maxCostUsd: 0 })).toMatchObject({ stop: "max_cost", steps: 0 });
  });
});

describe("failures", () => {
  it("ends with what was spent so far when the model fails", async () => {
    const { toolbox } = bench();
    const model = new FakeModel([
      priced(calls(["look"]), 0.01),
      () => {
        throw new ModelError("rate limited", { status: 429 });
      },
    ]);
    expect(await runMission({ mission: MISSION, model, toolbox })).toMatchObject({
      stop: "model_error",
      text: "rate limited",
      usage: { costUsd: 0.01 },
    });
  });

  it("ends when the server is gone, and when a reply was cut", async () => {
    const { toolbox } = bench(() => Promise.reject(new Error("connection closed")));
    const model = new FakeModel(forever(calls(["look"])));
    expect(await runMission({ mission: MISSION, model, toolbox })).toMatchObject({
      stop: "server_error",
      steps: 1,
    });
    const cut = new FakeModel([{ ...says("There are"), finish: "length" }]);
    expect((await runMission({ mission: MISSION, model: cut, toolbox })).stop).toBe("no_reply");
  });

  it("does not hide a bug", async () => {
    const { toolbox } = bench();
    const broken: ChatModel = {
      id: "broken",
      complete: () => Promise.reject(new TypeError("a bug")),
    };
    await expect(runMission({ mission: MISSION, model: broken, toolbox })).rejects.toThrow("a bug");
  });
});
