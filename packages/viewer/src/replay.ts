import type { Trace, TraceAnimals, TraceEvent, TraceFrame, TracePhoto } from "@ecodrone/core";

/** Turns a sampled trace into a continuous motion: positions at any instant. */

export type Pose = readonly [x: number, y: number, heading: number];

export interface ReplaySample {
  readonly frame: TraceFrame;
  readonly animals: readonly Pose[];
  /** Latest event at or before this time. */
  readonly lastEvent: TraceEvent | undefined;
}

export function lerp(a: number, b: number, k: number): number {
  return a + (b - a) * k;
}

/** Interpolate angles in degrees along the shorter way around. */
export function lerpAngle(a: number, b: number, k: number): number {
  const delta = ((((b - a) % 360) + 540) % 360) - 180;
  return (((a + delta * k) % 360) + 360) % 360;
}

/** Index of the last item at or before t (binary search); 0 if t is before all of them. */
export function indexAt(items: readonly { readonly t: number }[], t: number): number {
  let lo = 0;
  let hi = items.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if ((items[mid]?.t ?? Infinity) <= t) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}

/** The two items around t and how far t is between them, 0..1. */
function around<T extends { readonly t: number }>(items: readonly T[], t: number): [T, T, number] {
  const i = indexAt(items, t);
  const a = items[i];
  if (a === undefined) throw new Error("the trace has no samples");
  const b = items[i + 1] ?? a;
  const k = b.t === a.t ? 0 : Math.min(1, Math.max(0, (t - a.t) / (b.t - a.t)));
  return [a, b, k];
}

export class Replay {
  readonly frames: readonly TraceFrame[];
  readonly photos: readonly TracePhoto[];
  readonly durationMs: number;
  readonly #animals: readonly TraceAnimals[];
  readonly #events: readonly TraceEvent[];

  constructor(readonly trace: Trace) {
    this.frames = trace.entries.filter((e) => e.type === "frame");
    this.#animals = trace.entries.filter((e) => e.type === "animals");
    this.#events = trace.entries.filter((e) => e.type === "event");
    this.photos = trace.entries.filter((e) => e.type === "photo");
    this.durationMs = this.frames.at(-1)?.t ?? 0;
  }

  at(t: number): ReplaySample {
    const [a, b, k] = around(this.frames, t);
    const [p, q, m] = around(this.#animals, t);
    const event = this.#events[indexAt(this.#events, t)];
    return {
      frame: {
        ...a,
        t,
        x: lerp(a.x, b.x, k),
        y: lerp(a.y, b.y, k),
        altitude: lerp(a.altitude, b.altitude, k),
        heading: lerpAngle(a.heading, b.heading, k),
        gimbal: lerp(a.gimbal, b.gimbal, k),
        energyWh: lerp(a.energyWh, b.energyWh, k),
      },
      animals: p.poses.map((from, i) => {
        const to = q.poses[i] ?? from;
        return [lerp(from[0], to[0], m), lerp(from[1], to[1], m), lerpAngle(from[2], to[2], m)];
      }),
      lastEvent: event !== undefined && event.t <= t ? event : undefined,
    };
  }
}
