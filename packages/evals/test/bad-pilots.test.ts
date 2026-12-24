import { DEFAULT_LIMITS } from "@ecodrone/agent";
import { beforeAll, describe, expect, it } from "vitest";
import {
  BAD_PILOTS,
  MISSIONS,
  runOne,
  summarize,
  surveyorModel,
  type EvalMission,
  type EvalRun,
} from "../src/index.js";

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

it("shows why the counting error is not enough: a constant guess beats the reference", () => {
  // Errors of the reference pilot in the six missions, from docs/results/scripted.md.
  const reference = (3 + 10 + 7 + 5 + 1 + 2) / 6;
  const truths = MISSIONS.map(
    (m) =>
      m.scenario.population.find((p) => p.species === m.species && p.sector === m.sector)?.count ??
      0,
  );
  const guess = truths.reduce((sum, truth) => sum + Math.abs(9 - truth), 0) / truths.length;
  expect(guess).toBeLessThan(reference);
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
