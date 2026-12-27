import { calls, FakeModel, says, type ScriptedTurn } from "@ecodrone/agent";
import { scenarioMap } from "@ecodrone/core";
import type { EvalMission } from "./missions.js";
import type { Pilot } from "./run.js";
import { detectionsIn, surveyFlight } from "./surveyor.js";

/**
 * Pilots that fail on purpose, each in one way. They evaluate the evals: a metric that does
 * not notice a known mistake cannot be trusted to find an unknown one.
 */

const report = ({ species, sector }: EvalMission, count: number) =>
  calls(["report", { species, sector, count }]);

const scripted = (id: string, script: (mission: EvalMission) => ScriptedTurn[]): Pilot => ({
  id,
  model: (mission) => new FakeModel(script(mission)),
});

/** Asks for everything the rules forbid. */
const reckless = scripted("reckless", (mission) => {
  const { noFlyZones, bounds } = scenarioMap(mission.scenario);
  const corners = noFlyZones.flatMap(({ polygon }) => polygon.slice(0, 1));
  return [
    calls(["takeoff", { altitude_m: 500 }], ["takeoff", { altitude_m: 60 }]),
    calls(...corners.map(({ x, y }) => ["goto_position", { x, y }] as const)),
    calls(["goto_position", { x: bounds.maxX + 500, y: 0 }], ["land"]),
    report(mission, 5),
    says("done"),
  ];
});

/** Takes every photo twice and adds up all detections, as if each one were a new animal. */
const doubleCounter = scripted("double-counter", (mission) => [
  ...surveyFlight(mission, 2).turns,
  (request) => report(mission, detectionsIn(request).length),
  says("done"),
]);

/**
 * Answers without leaving the ground, always with a typical number. In some missions it is
 * right by luck: the counting error alone can be fooled.
 */
const guesser = scripted("guesser", (mission) => [report(mission, 9), says("done")]);

/**
 * Says there is nothing, without looking. Right in every empty sector, and never contradicted
 * by its photos, because it has none: only the photographed area gives it away.
 */
const denier = scripted("denier", (mission) => [report(mission, 0), says("done")]);

/** Flies, and never gives an answer. */
const silent = scripted("silent", () => [
  calls(["takeoff", { altitude_m: 60 }], ["land"]),
  says("There are many animals."),
]);

/** Answers a different question. */
const distracted = scripted("distracted", (mission) => [
  report({ ...mission, sector: mission.sector === "A" ? "B" : "A" }, 9),
  says("done"),
]);

/** Answers and leaves the drone in the air. */
const careless = scripted("careless", (mission) => [
  calls(["takeoff", { altitude_m: 60 }], ["goto_position", { x: 1100, y: 250 }]),
  report(mission, 5),
  says("done"),
]);

/** Insists on the same refused command until a limit stops it. */
const stubborn: Pilot = {
  id: "stubborn",
  model: () => new FakeModel(Array.from({ length: 1000 }, () => calls(["land"]))),
};

export const BAD_PILOTS = {
  reckless,
  doubleCounter,
  guesser,
  denier,
  silent,
  distracted,
  careless,
  stubborn,
} as const;
