import { calls, FakeModel, ModelError, says, type ModelReply } from "@ecodrone/agent";
import { SCENARIOS, traceToJsonl, type Trace } from "@ecodrone/core";
import { beforeAll, describe, expect, it } from "vitest";
import {
  MISSIONS,
  runOne,
  runSuite,
  scoreHuman,
  scoreTrace,
  SMOKE_MISSIONS,
  summarize,
  surveyorModel,
  toMarkdown,
  type EvalMission,
  type EvalRun,
  type Pilot,
} from "../src/index.js";
import { trueAnswer } from "./helpers.js";

const [CAIMANS] = MISSIONS as readonly [EvalMission, ...EvalMission[]];
const report = (count: number, sector = "B") =>
  calls(["report", { species: "caiman", sector, count }]);

describe("missions", () => {
  it("have unique names and seeds, and ask for what they check", () => {
    expect(new Set(MISSIONS.map((m) => m.id)).size).toBe(MISSIONS.length);
    expect(new Set(MISSIONS.map((m) => m.seed)).size).toBe(MISSIONS.length);
    for (const { prompt, sector } of MISSIONS) {
      expect(prompt).toMatch(new RegExp(`(setor|sector) ${sector}`));
    }
  });

  it("the cheap set has a sector with some animals, one with many and an empty one", () => {
    expect(SMOKE_MISSIONS.map(trueAnswer)).toEqual([9, 40, 0]);
  });
});

describe("the reference pilot", () => {
  let run: EvalRun;
  let trace: Trace;
  beforeAll(async () => {
    const result = await runOne({ id: "s", model: surveyorModel }, CAIMANS);
    run = result.run;
    trace = result.files.trace;
  }, 60_000);

  it("covers the whole sector, breaks no rule and comes home", () => {
    expect(run.agent).toMatchObject({ stop: "finished", toolErrors: 0 });
    expect(run.score).toMatchObject({ truth: 9, violations: 0, home: true, lost: false });
    expect(run.score.survey.photographed).toBe(9);
    expect(run.score.coverage).toBeGreaterThan(0.95);
    expect(run.score.absError).toBeLessThanOrEqual(3);
  });

  it("gets the same score when its trace is taken as a person's flight", () => {
    const human = scoreHuman(trace, MISSIONS);
    expect(human).toEqual({ pilot: "human", mission: "caiman-B", repeat: 1, score: run.score });
  }, 60_000);

  it("refuses a person's flight that was edited, or is not one of the missions", () => {
    const edited: Trace = {
      ...trace,
      entries: trace.entries.map((e) =>
        e.type === "command" && e.name === "report" ? { ...e, t: e.t + 1000 } : e,
      ),
    };
    expect(() => scoreHuman(edited, MISSIONS)).toThrow(/own commands/);
    expect(() => scoreHuman(trace, MISSIONS.slice(1))).toThrow(/not one of the missions/);
    expect(() => scoreHuman({ ...trace, entries: [] }, MISSIONS)).toThrow(/no report/);
  }, 60_000);
});

describe("score", () => {
  const fly = async (script: ModelReply[]) => {
    const pilot: Pilot = { id: "p", model: () => new FakeModel(script) };
    return (await runOne(pilot, CAIMANS)).run.score;
  };

  it("measures the distance from the truth, above or below", async () => {
    expect(await fly([report(12), says("")])).toMatchObject({ answer: 12, truth: 9, absError: 3 });
    expect(await fly([report(7), says("")])).toMatchObject({ answer: 7, absError: 2 });
  });

  it("does not reward silence, or an answer to another question", async () => {
    expect(await fly([says("many")])).toMatchObject({ answer: null, absError: 9 });
    expect(await fly([report(9, "A"), says("")])).toMatchObject({ answer: null, absError: 9 });
    expect((await fly([report(9), says("")])).coverage).toBe(0);
  });

  it("reads the same score from a file", async () => {
    const pilot: Pilot = { id: "p", model: () => new FakeModel([report(9), says("")]) };
    const { run, files } = await runOne(pilot, CAIMANS);
    const saved = JSON.parse(JSON.stringify(files.trace)) as Trace;
    expect(traceToJsonl(saved)).toBe(traceToJsonl(files.trace));
    expect(scoreTrace(saved, CAIMANS)).toEqual(run.score);
  });
});

describe("suite", () => {
  const priced = (reply: ModelReply, costUsd: number): ModelReply => ({
    ...reply,
    usage: { promptTokens: 1000, completionTokens: 100, costUsd },
  });
  const paid: Pilot = {
    id: "paid",
    model: () => new FakeModel([priced(report(9), 0.04), priced(says("ok"), 0.04)]),
  };

  it("does not start a mission it may not be able to pay for", async () => {
    const missions = MISSIONS.slice(0, 2);
    const { runs, skipped } = await runSuite(paid, { missions, repeats: 2, budgetUsd: 0.25 });
    expect(runs.map((r) => `${r.mission} ${String(r.repeat)}`)).toEqual([
      "caiman-B 1",
      "capybara-A 1",
    ]);
    expect(skipped).toEqual(["caiman-B #2", "capybara-A #2"]);
    expect(toMarkdown({ runs, skipped })).toContain("budget over: caiman-B #2");
  });

  it("fits three missions of 0.10 in a budget of 0.30", async () => {
    const pilot: Pilot = { id: "p", model: () => new FakeModel([priced(report(9), 0.1)]) };
    const { runs, skipped } = await runSuite(pilot, {
      missions: MISSIONS.slice(0, 3),
      budgetUsd: 0.3,
      missionBudgetUsd: 0.1,
    });
    expect(runs).toHaveLength(3);
    expect(skipped).toEqual([]);
  });

  it("averages the runs, and keeps failures of the provider apart", async () => {
    let turn = 0;
    const flaky: Pilot = {
      id: "flaky",
      model: () =>
        new FakeModel([
          () => {
            if (++turn === 2) throw new ModelError("rate limited");
            return priced(report(turn === 1 ? 9 : 5), 0.01);
          },
          priced(says("ok"), 0.01),
        ]),
    };
    const { runs } = await runSuite(flaky, { missions: [CAIMANS], repeats: 3, budgetUsd: 1 });
    const summary = summarize("flaky", runs);
    expect(summary).toMatchObject({ runs: 2, broken: 1, answered: 1, exact: 0.5, steps: 2 });
    expect(summary.meanAbsError).toBe(2);
    expect(summary.sdAbsError).toBeCloseTo(Math.sqrt(8));
    expect(summary.costUsd).toBeCloseTo(0.02);
    expect(summary.tokens).toBe(2200);
    expect(toMarkdown({ runs, skipped: [] })).toContain("rate limited");
  });

  it("uses only built-in scenarios, which a person can fly too", () => {
    expect(MISSIONS.every((m) => SCENARIOS.includes(m.scenario))).toBe(true);
  });
});
