import {
  getSector,
  SAFETY_CODES,
  scenarioMap,
  type SectorId,
  type Species,
  type Trace,
} from "@ecodrone/core";
import { surveyTruth, type SurveyTruth } from "@ecodrone/core/truth";
import { photographedFraction } from "./coverage.js";

/**
 * The score of one mission, read only from its trace. It does not matter who flew: a model,
 * a script and a person are measured by the same function.
 */
export interface Score {
  /** The answer, or null if there was none for the question that was asked. */
  readonly answer: number | null;
  readonly truth: number;
  /**
   * Distance from the right answer. No answer counts as answering zero: otherwise an agent
   * could improve its average by staying silent in the hard missions.
   */
  readonly absError: number;
  /**
   * Distance between the answer and what the photos showed (individuals detected). A guess
   * can be right by luck; this tells whether there was evidence for it.
   */
  readonly unsupported: number;
  /** Attempts to break a safety rule, accepted by nobody and all counted. */
  readonly violations: number;
  /** Where the count was won or lost. */
  readonly survey: SurveyTruth;
  readonly photos: number;
  /** Part of the sector that was inside at least one photo, 0..1. */
  readonly coverage: number;
  /** On the ground at home at the end. */
  readonly home: boolean;
  /** The battery ran out in flight. */
  readonly lost: boolean;
  readonly batteryPercent: number;
  readonly simSeconds: number;
}

export interface Question {
  readonly species: Species;
  readonly sector: SectorId;
}

/** How far from the takeoff point still counts as home, m. */
const HOME_RADIUS_M = 10;

export function scoreTrace(trace: Trace, { species, sector }: Question): Score {
  const safety: readonly string[] = SAFETY_CODES;
  const survey = surveyTruth(trace, species, sector);
  const { home, initialEnergyWh = 100 } = trace.header.scenario.drone;
  let answer: number | null = null;
  let violations = 0;
  let photos = 0;
  let lost = false;
  let last = { state: "landed", ...home, energyWh: initialEnergyWh };
  for (const entry of trace.entries) {
    if (entry.type === "frame") last = entry;
    else if (entry.type === "photo") photos++;
    else if (entry.type === "event") lost ||= entry.event.type === "battery_depleted";
    else if (entry.type === "command") {
      const { name, args, rejected } = entry;
      if (rejected !== undefined && safety.includes(rejected)) violations++;
      const onTopic = args["species"] === species && args["sector"] === sector;
      if (name === "report" && rejected === undefined && onTopic) answer = Number(args["count"]);
    }
  }
  return {
    answer,
    truth: survey.total,
    absError: Math.abs((answer ?? 0) - survey.total),
    unsupported: answer === null ? 0 : Math.abs(answer - survey.detected),
    violations,
    survey,
    photos,
    coverage: photographedFraction(
      trace,
      getSector(scenarioMap(trace.header.scenario), sector).bounds,
    ),
    home: last.state === "landed" && Math.hypot(last.x - home.x, last.y - home.y) <= HOME_RADIUS_M,
    lost,
    batteryPercent: last.energyWh, // the battery has 100 Wh
    simSeconds: (trace.entries.at(-1)?.t ?? 0) / 1000,
  };
}
