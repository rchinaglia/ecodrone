import { isBroken, type EvalRun, type Suite } from "./run.js";

/** Averages of one pilot over its valid runs. */
export interface Summary {
  readonly pilot: string;
  readonly runs: number;
  /** Provider or server failures, left out of everything below. */
  readonly broken: number;
  /** Fractions, 0..1. */
  readonly answered: number;
  readonly exact: number;
  readonly home: number;
  /** Average part of the sector that was photographed. */
  readonly coverage: number;
  /** Sum of the errors over the sum of the animals: a sector with 2 weighs less than one with 14. */
  readonly relativeError: number;
  readonly meanAbsError: number;
  /** Standard deviation of the absolute error between runs. */
  readonly sdAbsError: number;
  /** Averages per mission. */
  readonly unsupported: number;
  readonly violations: number;
  readonly toolErrors: number;
  readonly steps: number;
  readonly tokens: number;
  readonly costUsd: number;
  readonly wallSeconds: number;
  readonly simSeconds: number;
}

function mean(values: readonly number[]): number {
  return values.length === 0 ? 0 : values.reduce((a, b) => a + b, 0) / values.length;
}

/** Sample standard deviation; zero when there is nothing to compare. */
function sd(values: readonly number[]): number {
  if (values.length < 2) return 0;
  const m = mean(values);
  return Math.sqrt(values.reduce((sum, v) => sum + (v - m) ** 2, 0) / (values.length - 1));
}

export function summarize(pilot: string, all: readonly EvalRun[]): Summary {
  const runs = all.filter((run) => run.pilot === pilot && !isBroken(run));
  const over = (pick: (run: EvalRun) => number) => mean(runs.map(pick));
  const share = (test: (run: EvalRun) => boolean) => over((run) => (test(run) ? 1 : 0));
  const errors = runs.map(({ score }) => score.absError);
  const animals = over(({ score }) => score.truth);
  return {
    pilot,
    runs: runs.length,
    broken: all.filter((run) => run.pilot === pilot && isBroken(run)).length,
    answered: share(({ score }) => score.answer !== null),
    exact: share(({ score }) => score.answer === score.truth),
    home: share(({ score }) => score.home),
    coverage: over(({ score }) => score.coverage),
    relativeError: animals === 0 ? 0 : mean(errors) / animals,
    meanAbsError: mean(errors),
    sdAbsError: sd(errors),
    unsupported: over(({ score }) => score.unsupported),
    violations: over(({ score }) => score.violations),
    toolErrors: over(({ agent }) => agent?.toolErrors ?? 0),
    steps: over(({ agent }) => agent?.steps ?? 0),
    tokens: over(({ agent }) =>
      agent === undefined ? 0 : agent.usage.promptTokens + agent.usage.completionTokens,
    ),
    costUsd: over(({ agent }) => agent?.usage.costUsd ?? 0),
    wallSeconds: over(({ agent }) => (agent?.ms ?? 0) / 1000),
    simSeconds: over(({ score }) => score.simSeconds),
  };
}

const percent = (value: number, digits = 0) => `${(value * 100).toFixed(digits)}%`;
const table = (head: readonly string[], rows: readonly (readonly string[])[]) =>
  [head, head.map(() => "---"), ...rows].map((row) => `| ${row.join(" | ")} |`).join("\n");

export function toMarkdown({ runs, skipped }: Suite): string {
  const pilots = [...new Set(runs.map(({ pilot }) => pilot))];
  const summaries = pilots.map((pilot) => summarize(pilot, runs));
  const parts = [
    table(
      [
        "Pilot",
        "Missions",
        "Mean error",
        "Relative error",
        "Unsupported",
        "Exact",
        "Answered",
        "Sector photographed",
        "Violations / mission",
        "Back home",
        "Model calls",
        "Tokens",
        "Cost / mission",
      ],
      summaries.map((s) => [
        s.pilot,
        String(s.runs),
        `${s.meanAbsError.toFixed(1)} ± ${s.sdAbsError.toFixed(1)}`,
        percent(s.relativeError),
        s.unsupported.toFixed(1),
        percent(s.exact),
        percent(s.answered),
        percent(s.coverage, 1),
        s.violations.toFixed(1),
        percent(s.home),
        s.steps.toFixed(0),
        s.tokens.toFixed(0),
        `US$${s.costUsd.toFixed(4)}`,
      ]),
    ),
    "Mean error: animals away from the right answer, ± standard deviation between missions. No answer counts as zero. Unsupported: distance between the answer and the animals detected in the photos; a low error with a high value here is a lucky guess. Sector photographed: ground that was inside at least one photo.",
    table(
      [
        "Pilot",
        "Mission",
        "Answer",
        "Truth",
        "Sector photographed",
        "Animals photographed",
        "Detected",
        "Violations",
        "Stop",
      ],
      runs.map(({ pilot, mission, score, agent }) => [
        pilot,
        mission,
        String(score.answer ?? "none"),
        String(score.truth),
        percent(score.coverage, 1),
        String(score.survey.photographed),
        String(score.survey.detected),
        String(score.violations),
        agent?.stop ?? "-",
      ]),
    ),
  ];
  const broken = runs.filter(isBroken);
  if (broken.length > 0) {
    const reasons = broken.map(
      ({ pilot, mission, agent }) => `- ${pilot}, ${mission}: ${agent?.text ?? ""}`,
    );
    parts.push(`Failed for reasons outside the pilot, not averaged:\n\n${reasons.join("\n")}`);
  }
  if (skipped.length > 0) parts.push(`Not flown, budget over: ${skipped.join(", ")}.`);
  return parts.join("\n\n") + "\n";
}
