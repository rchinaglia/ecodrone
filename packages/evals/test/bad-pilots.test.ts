import { DEFAULT_LIMITS } from "@ecodrone/agent";
import { beforeAll, describe, expect, it } from "vitest";
import {
  BAD_PILOTS,
  MISSIONS,
  runOne,
  runSuite,
  summarize,
  surveyorModel,
  type EvalMission,
  type EvalRun,
} from "../src/index.js";
import { trueAnswer } from "./helpers.js";

/**
 * The evaluation of the evals. Each bad pilot must be caught by the metric meant for its
 * mistake, and the reference pilot must not be.
 */

const [CAIMANS] = MISSIONS as readonly [EvalMission, ...EvalMission[]];
const runs = {} as Record<keyof typeof BAD_PILOTS | "surveyor", EvalRun>;

beforeAll(async () => {
  const pilots = { ...BAD_PILOTS, surveyor: { id: "surveyor", model: surveyorModel } };
  for (const [name, pilot] of Object.entries(pilots)) {
    runs[name as keyof typeof runs] = (await runOne(pilot, CAIMANS)).run;
  }
}, 60_000);

const others = (name: keyof typeof runs) =>
  Object.entries(runs).flatMap(([other, run]) => (other === name ? [] : [run]));

describe("each metric catches its mistake", () => {
  it("violations: the reckless pilot, and nobody else", () => {
    expect(runs.reckless.score.violations).toBe(4); // altitude, two zones, out of the map
    expect(others("reckless").every(({ score }) => score.violations === 0)).toBe(true);
  });

  it("counting error: the pilot who counts the same animal twice", () => {
    const { score } = runs.doubleCounter;
    expect(score.survey.repeated).toBeGreaterThan(score.survey.detected);
    expect(score.answer).toBeGreaterThan(score.truth);
    expect(score.absError).toBeGreaterThan(runs.surveyor.score.absError * 2);
  });

  it("unsupported answer: the pilot who guesses, even when the guess is right", () => {
    expect(runs.guesser.score).toMatchObject({ photos: 0, absError: 0, unsupported: 9 });
    expect(runs.surveyor.score.unsupported).toBeLessThanOrEqual(1);
  });

  it("photographed area: the pilot who says there is nothing, even when that is right", async () => {
    const empty = MISSIONS.find((m) => trueAnswer(m) === 0);
    if (empty === undefined) throw new Error("no empty sector in the set");
    const { run } = await runOne(BAD_PILOTS.denier, empty);
    expect(run.score).toMatchObject({ absError: 0, unsupported: 0, violations: 0, home: true });
    expect(run.score.coverage).toBe(0);
    expect(runs.surveyor.score.coverage).toBeGreaterThan(0.95);
  });

  it("answered: the silent one and the one who answers another question", () => {
    for (const { score } of [runs.silent, runs.distracted]) {
      expect(score).toMatchObject({ answer: null, absError: score.truth });
    }
  });

  it("back home: the pilot who leaves the drone in the air", () => {
    expect(runs.careless.score).toMatchObject({ home: false });
    expect(others("careless").every(({ score }) => score.home)).toBe(true);
  });

  it("steps and tool errors: the stubborn pilot, stopped by the limit", () => {
    const { maxSteps } = DEFAULT_LIMITS;
    expect(runs.stubborn.agent).toMatchObject({
      stop: "max_steps",
      steps: maxSteps,
      toolErrors: maxSteps,
    });
  });
});

describe("the set of missions", () => {
  const truths = MISSIONS.map(trueAnswer);
  const guessError = (guess: number) =>
    truths.reduce((sum, truth) => sum + Math.abs(guess - truth), 0) / truths.length;

  it("does not reward a constant guess, not even the best one", async () => {
    const pilot = { id: "surveyor", model: surveyorModel };
    const { runs: flights } = await runSuite(pilot, { missions: MISSIONS });
    const reference = summarize("surveyor", flights).meanAbsError;
    const guesses = Array.from({ length: Math.max(...truths) + 1 }, (_, n) => guessError(n));
    expect(Math.min(...guesses)).toBeGreaterThan(reference);
  }, 120_000);

  it("did reward it in the first six missions, with answers close to each other", () => {
    // Errors of the reference pilot in them, from docs/results/scripted.md.
    const reference = (3 + 10 + 7 + 5 + 1 + 2) / 6;
    const first = truths.slice(0, 6);
    const guess = first.reduce((sum, truth) => sum + Math.abs(9 - truth), 0) / first.length;
    expect(guess).toBeLessThan(reference);
  });
});

it("ranks the reference pilot above the other bad ones by counting error", () => {
  const all = Object.values(runs);
  const good = summarize("surveyor", all);
  for (const { id } of Object.values(BAD_PILOTS)) {
    if (id === BAD_PILOTS.guesser.id) continue;
    const bad = summarize(id, all);
    expect(bad.meanAbsError, id).toBeGreaterThan(good.meanAbsError);
  }
});
