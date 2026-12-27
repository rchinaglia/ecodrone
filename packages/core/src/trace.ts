import { z } from "zod";
import { SPECIES } from "./animals.js";
import { COMMAND_ERROR_CODES, DRONE_STATES } from "./drone.js";
import { SECTOR_IDS } from "./map.js";
import { scenarioSchema } from "./scenario.js";

/**
 * Mission trace: everything that happened, in order, one JSON object per line (JSONL).
 *
 *   header   first line: format, seed and scenario, enough to recreate the simulation
 *   frame    drone and wind, sampled at a fixed simulation interval
 *   animals  position of every animal (same order as the header), sampled less often
 *   command  an attempt through the command layer, with the rejection code if refused
 *   photo    a photo: pose, detections and, separately, what really was in it
 *   event    something notable: return-to-home started, battery depleted, ...
 *
 * `t` is simulation time in integer milliseconds. The trace contains the ground truth
 * (animals): it is for the evals and the viewer, and must never be shown to the agent.
 */

export const TRACE_FORMAT = 1;

const time = z.int().nonnegative();

const headerSchema = z.object({
  type: z.literal("header"),
  format: z.literal(TRACE_FORMAT),
  seed: z.int().nonnegative(),
  scenario: scenarioSchema,
  animals: z.array(
    z.object({ id: z.string(), species: z.enum(SPECIES), sector: z.enum(SECTOR_IDS) }),
  ),
});

const frameSchema = z.object({
  type: z.literal("frame"),
  t: time,
  state: z.enum(DRONE_STATES),
  x: z.number(),
  y: z.number(),
  altitude: z.number(),
  /** Ground velocity, m/s. */
  vx: z.number(),
  vy: z.number(),
  heading: z.number(),
  gimbal: z.number(),
  energyWh: z.number(),
  emergency: z.enum(["none", "return_home", "forced_landing"]),
  /** Wind velocity, m/s. */
  windX: z.number(),
  windY: z.number(),
});

const animalsSchema = z.object({
  type: z.literal("animals"),
  t: time,
  /** [x, y, heading] per animal, in the header's order. */
  poses: z.array(z.tuple([z.number(), z.number(), z.number()])),
});

const eventSchema = z.object({
  type: z.literal("event"),
  t: time,
  event: z.looseObject({ type: z.string() }),
});

const commandSchema = z.object({
  type: z.literal("command"),
  t: time,
  name: z.string(),
  args: z.record(z.string(), z.union([z.number(), z.string()])),
  /** Present only when the command was rejected. */
  rejected: z.enum(COMMAND_ERROR_CODES).optional(),
});

const pointSchema = z.object({ x: z.number(), y: z.number() });

const photoSchema = z.object({
  type: z.literal("photo"),
  t: time,
  photo: z.object({
    id: z.string(),
    t: time,
    sector: z.enum(SECTOR_IDS).optional(),
    pose: z.object({
      position: pointSchema,
      altitude: z.number(),
      heading: z.number(),
      pitch: z.number(),
    }),
    footprint: z.array(pointSchema),
    detections: z.array(
      z.object({
        species: z.enum(SPECIES),
        confidence: z.number(),
        image: z.object({ u: z.number(), v: z.number() }),
        ground: pointSchema,
      }),
    ),
  }),
  truth: z.object({
    inFrame: z.array(z.string()),
    sources: z.array(z.string().nullable()),
  }),
});

const entrySchema = z.discriminatedUnion("type", [
  frameSchema,
  animalsSchema,
  eventSchema,
  photoSchema,
  commandSchema,
]);

export type TraceHeader = z.infer<typeof headerSchema>;
export type TraceFrame = z.infer<typeof frameSchema>;
export type TraceAnimals = z.infer<typeof animalsSchema>;
export type TraceEvent = z.infer<typeof eventSchema>;
export type TraceCommand = z.infer<typeof commandSchema>;
export type TracePhoto = z.infer<typeof photoSchema>;
export type TraceEntry = z.infer<typeof entrySchema>;

export interface Trace {
  readonly header: TraceHeader;
  readonly entries: readonly TraceEntry[];
}

/**
 * Round to millimeters / milli-units. Keeps files small, and keeps the trace identical
 * where engines differ in the last bit of Math.sin or Math.hypot.
 */
export function round3(value: number): number {
  // `+ 0` turns -0 into 0.
  return Math.round(value * 1000) / 1000 + 0;
}

export function traceToJsonl(trace: Trace): string {
  return [trace.header, ...trace.entries].map((line) => JSON.stringify(line) + "\n").join("");
}

/** Parse and validate a JSONL trace. Throws with the line number of the first problem. */
export function parseTrace(jsonl: string): Trace {
  const lines = jsonl.split("\n").filter((line) => line.trim() !== "");
  const read = <T>(schema: z.ZodType<T>, index: number): T => {
    try {
      return schema.parse(JSON.parse(lines[index] ?? "null"));
    } catch (cause) {
      throw new Error(`invalid trace at line ${String(index + 1)}`, { cause });
    }
  };
  const header = read(headerSchema, 0);
  return { header, entries: lines.slice(1).map((_, i) => read(entrySchema, i + 1)) };
}
