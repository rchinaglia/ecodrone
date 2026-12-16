import type { Vec2 } from "./geometry.js";
import type { Rng } from "./rng.js";

/**
 * Wind: a constant mean wind plus gusts drawn from the seed.
 *
 * The wind is a pure function of simulation time: velocityAt(t) depends only on the seed,
 * the spec and t, never on how many times or in which order it was queried. To get that,
 * the gust schedule is always generated in chronological order from t = 0, lazily, as far
 * as the latest time asked for, and kept.
 *
 * Directions follow the meteorological convention: `fromDegrees` is where the wind comes
 * FROM, clockwise from north (0 = from the north, so it blows toward the south; 90 = from
 * the east). Map frame: x east, y north.
 */

export interface GustSpec {
  /** Calm time between the end of one gust and the start of the next, seconds. */
  readonly minGapS: number;
  readonly maxGapS: number;
  /** Duration of a gust, seconds. */
  readonly minDurationS: number;
  readonly maxDurationS: number;
  /** Peak extra speed of a gust on top of the mean wind, m/s (drawn in [0, max]). */
  readonly maxExtraSpeed: number;
  /** Gust direction deviates from the mean direction by up to this many degrees. */
  readonly maxDeviationDeg: number;
}

export interface WindSpec {
  /** Mean wind speed, m/s. */
  readonly meanSpeed: number;
  /** Direction the wind comes from, degrees clockwise from north. */
  readonly fromDegrees: number;
  readonly gusts: GustSpec;
}

/**
 * Default wind for the Pantanal map: a moderate breeze of 4 m/s from the north-east, with
 * gusts of up to +4.5 m/s every 5–25 s. The strongest possible wind (8.5 m/s) stays well
 * below the drone's 12 m/s airspeed. Stronger winds belong to specific test scenarios.
 */
export const PANTANAL_WIND: WindSpec = {
  meanSpeed: 4,
  fromDegrees: 45,
  gusts: {
    minGapS: 5,
    maxGapS: 25,
    minDurationS: 2,
    maxDurationS: 6,
    maxExtraSpeed: 4.5,
    maxDeviationDeg: 20,
  },
};

/** One gust in the schedule. Times are integer simulation milliseconds; end is exclusive. */
export interface Gust {
  readonly startMs: number;
  readonly endMs: number;
  readonly extraSpeed: number;
  readonly deviationDeg: number;
}

const DEG = Math.PI / 180;

/** Unit vector the wind blows TOWARD, given the direction it comes FROM. */
function towardVector(fromDegrees: number): Vec2 {
  const toward = (fromDegrees + 180) * DEG;
  return { x: Math.sin(toward), y: Math.cos(toward) };
}

function assertSpec(spec: WindSpec): void {
  const g = spec.gusts;
  const finite = [
    spec.meanSpeed,
    spec.fromDegrees,
    g.minGapS,
    g.maxGapS,
    g.minDurationS,
    g.maxDurationS,
    g.maxExtraSpeed,
    g.maxDeviationDeg,
  ].every(Number.isFinite);
  if (!finite) throw new RangeError("wind spec values must be finite");
  if (spec.meanSpeed < 0 || g.maxExtraSpeed < 0 || g.maxDeviationDeg < 0) {
    throw new RangeError("wind speeds and deviation must be non-negative");
  }
  // A positive minimum gap and duration guarantee that schedule generation always advances.
  if (g.minGapS <= 0 || g.minDurationS <= 0) {
    throw new RangeError("gust gap and duration must be positive");
  }
  if (g.maxGapS < g.minGapS || g.maxDurationS < g.minDurationS) {
    throw new RangeError("gust maximums must not be below their minimums");
  }
}

export class Wind {
  readonly spec: WindSpec;
  readonly #rng: Rng;
  readonly #schedule: Gust[] = [];
  /** End of the last generated gust: the schedule is complete up to this time. */
  #generatedUntilMs = 0;

  /** `rng` should be the wind's own derived stream: `rng.derive("wind")`. */
  constructor(spec: WindSpec, rng: Rng) {
    assertSpec(spec);
    this.spec = spec;
    this.#rng = rng;
  }

  /** Wind velocity (m/s, map frame) at simulation time tMs. */
  velocityAt(tMs: number): Vec2 {
    if (!Number.isSafeInteger(tMs) || tMs < 0) {
      throw new RangeError(`time must be a non-negative integer of ms, got ${String(tMs)}`);
    }
    const mean = towardVector(this.spec.fromDegrees);
    let x = mean.x * this.spec.meanSpeed;
    let y = mean.y * this.spec.meanSpeed;

    const gust = this.#gustAt(tMs);
    if (gust !== undefined) {
      // Smooth half-sine envelope: 0 at the start, peak in the middle, 0 at the end.
      const phase = (tMs - gust.startMs) / (gust.endMs - gust.startMs);
      const strength = gust.extraSpeed * Math.sin(Math.PI * phase);
      const dir = towardVector(this.spec.fromDegrees + gust.deviationDeg);
      x += dir.x * strength;
      y += dir.y * strength;
    }
    return { x, y };
  }

  /** Gusts that start before tMs, in chronological order (generated as needed). */
  gustsUntil(tMs: number): readonly Gust[] {
    this.#generateUntil(tMs);
    return this.#schedule.filter((g) => g.startMs < tMs);
  }

  #generateUntil(tMs: number): void {
    const g = this.spec.gusts;
    while (this.#generatedUntilMs <= tMs) {
      const startMs =
        this.#generatedUntilMs + Math.round(this.#rng.range(g.minGapS, g.maxGapS) * 1000);
      const durationMs = Math.max(
        1,
        Math.round(this.#rng.range(g.minDurationS, g.maxDurationS) * 1000),
      );
      const extraSpeed = this.#rng.range(0, g.maxExtraSpeed);
      const deviationDeg = this.#rng.range(-g.maxDeviationDeg, g.maxDeviationDeg);
      this.#schedule.push({ startMs, endMs: startMs + durationMs, extraSpeed, deviationDeg });
      this.#generatedUntilMs = startMs + durationMs;
    }
  }

  #gustAt(tMs: number): Gust | undefined {
    this.#generateUntil(tMs);
    // Binary search for the last gust starting at or before tMs.
    let lo = 0;
    let hi = this.#schedule.length - 1;
    let found: Gust | undefined;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      const gust = this.#schedule[mid];
      if (gust === undefined) break;
      if (gust.startMs <= tMs) {
        found = gust;
        lo = mid + 1;
      } else {
        hi = mid - 1;
      }
    }
    return found !== undefined && tMs < found.endMs ? found : undefined;
  }
}
