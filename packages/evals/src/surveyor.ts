import { calls, FakeModel, says, type ChatRequest, type ScriptedTurn } from "@ecodrone/agent";
import {
  distance,
  getSector,
  noFlyZonesAt,
  routeAround,
  scenarioMap,
  type Vec2,
} from "@ecodrone/core";
import type { EvalMission } from "./missions.js";

/**
 * The reference pilot: no intelligence, just a fixed pattern over the whole sector and a
 * simple rule to avoid counting twice. A model that does worse is not worth its price.
 */

const ALTITUDE_M = 110;
/** A photo from 110 m covers 154 x 87 m. Both steps leave some overlap. */
const ROW_SPACING_M = 140;
const PHOTO_SPACING_M = 80;
const MIN_CONFIDENCE = 0.6;
/** Closer than this in different photos, two detections are taken as one animal. */
const SAME_ANIMAL_M = 25;

type Call = readonly [name: string, args?: Readonly<Record<string, unknown>>];

export interface SeenAnimal extends Vec2 {
  readonly confidence: number;
  readonly sector: string | null;
}

/** Every detection in the conversation so far, in order. */
export function detectionsIn({ messages }: ChatRequest): SeenAnimal[] {
  return messages.flatMap((message) => {
    if (message.role !== "tool") return [];
    const { detections } = JSON.parse(message.text) as { detections?: SeenAnimal[] };
    return detections ?? [];
  });
}

export function countDistinct(seen: readonly SeenAnimal[], sector: string): number {
  const animals: Vec2[] = [];
  for (const d of seen) {
    if (d.sector !== sector || d.confidence < MIN_CONFIDENCE) continue;
    if (!animals.some((a) => distance(a, d) < SAME_ANIMAL_M)) animals.push(d);
  }
  return animals.length;
}

/** Centers of `n` equal parts of [min, max], at most `spacing` apart. */
function centers(min: number, max: number, spacing: number): number[] {
  const n = Math.ceil((max - min) / spacing);
  return Array.from({ length: n }, (_, i) => min + ((i + 0.5) * (max - min)) / n);
}

/** Takeoff, one turn per row of photos, and landing at home. */
export function surveyFlight(
  mission: EvalMission,
  photosPerStop = 1,
): { turns: ScriptedTurn[]; photos: number } {
  const map = scenarioMap(mission.scenario);
  const { home } = mission.scenario.drone;
  const { bounds } = getSector(map, mission.sector);
  let position = home;
  let photos = 0;
  const flyTo = (target: Vec2): Call[] => {
    const route = routeAround(map, position, target);
    if (route === undefined) throw new Error("no way around the no-fly zones");
    position = target;
    return route.map(({ x, y }) => ["goto_position", { x, y }]);
  };

  const rows = centers(bounds.minY, bounds.maxY, ROW_SPACING_M).map((y, i): Call[] => {
    const xs = centers(bounds.minX, bounds.maxX, PHOTO_SPACING_M);
    if (i % 2 === 1) xs.reverse();
    const heading_deg = i % 2 === 0 ? 90 : 270;
    return xs
      .map((x) => ({ x, y }))
      .filter((p) => noFlyZonesAt(map, p).length === 0)
      .flatMap((p) => [
        ...flyTo(p),
        ["aim_camera", { heading_deg, pitch_deg: -90 }] as const,
        ...Array.from({ length: photosPerStop }).flatMap((): Call[] => [
          ["take_photo"],
          ["count_in_photo", { photo_id: `photo-${String(++photos)}`, species: mission.species }],
        ]),
      ]);
  });
  const turns = [
    calls(["takeoff", { altitude_m: ALTITUDE_M }]),
    ...rows.map((row) => calls(...row)),
    calls(...flyTo(home), ["land"]),
  ];
  return { turns, photos };
}

export function surveyorModel(mission: EvalMission): FakeModel {
  const { species, sector } = mission;
  return new FakeModel([
    ...surveyFlight(mission).turns,
    (request) =>
      calls(["report", { species, sector, count: countDistinct(detectionsIn(request), sector) }]),
    says("done"),
  ]);
}
