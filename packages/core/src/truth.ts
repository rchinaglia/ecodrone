import type { Species } from "./animals.js";
import type { SectorId } from "./map.js";
import type { Trace, TraceHeader } from "./trace.js";

/**
 * Truth API: the answer key of a mission. For the evals and the pilot's result screen,
 * never for whoever is flying.
 *
 * It has its own entry point (`@ecodrone/core/truth`), and lint forbids importing it from
 * the MCP server and the agent. It reads only the trace, so any mission can be scored after
 * the fact, whoever flew it: an agent, a person, or a test.
 */

/**
 * The correct answer to "how many <species> are in sector <sector>?": the individuals living
 * there. Animals never leave their sector, so the answer is the same during the whole mission.
 */
export function trueCount(
  { animals }: Pick<TraceHeader, "animals">,
  species: Species,
  sector: SectorId,
): number {
  return animals.filter((a) => a.species === species && a.sector === sector).length;
}

/**
 * Where a count was won or lost. An error has different causes, and each one points to a
 * different fix: `total - photographed` is bad coverage, `photographed - detected` is the
 * sensor missing animals, `repeated` is the risk of counting the same animal twice, and
 * `falsePositives` is the risk of counting something that is not there.
 */
export interface SurveyTruth {
  /** The correct answer. */
  readonly total: number;
  /** Individuals that were inside the frame of at least one photo. */
  readonly photographed: number;
  /** Individuals detected at least once: the best count the photos allow. */
  readonly detected: number;
  /** Detections of an individual that had already been detected. */
  readonly repeated: number;
  /** Detections of this species with no animal behind them, anywhere on the map. */
  readonly falsePositives: number;
}

export function surveyTruth(trace: Trace, species: Species, sector: SectorId): SurveyTruth {
  const targets = new Set(
    trace.header.animals
      .filter((a) => a.species === species && a.sector === sector)
      .map((a) => a.id),
  );
  const photographed = new Set<string>();
  const detected = new Set<string>();
  let detections = 0;
  let falsePositives = 0;
  for (const entry of trace.entries) {
    if (entry.type !== "photo") continue;
    for (const id of entry.truth.inFrame) if (targets.has(id)) photographed.add(id);
    entry.photo.detections.forEach((detection, i) => {
      const source = entry.truth.sources[i];
      if (source === null && detection.species === species) falsePositives++;
      if (typeof source === "string" && targets.has(source)) {
        detections++;
        detected.add(source);
      }
    });
  }
  return {
    total: targets.size,
    photographed: photographed.size,
    detected: detected.size,
    repeated: detections - detected.size,
    falsePositives,
  };
}
