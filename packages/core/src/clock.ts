/**
 * Fixed-step simulation clock. Time exists only as a count of ticks of a fixed size,
 * advanced explicitly by the simulation loop. Nothing reads the wall clock.
 *
 * Time is kept as an integer number of milliseconds: adding 0.1 s ten times in floating
 * point is not exactly 1 s, while adding 100 ms ten times is exactly 1000 ms.
 */
export class FixedClock {
  readonly stepMs: number;
  #ticks = 0;

  constructor(stepMs: number) {
    if (!Number.isSafeInteger(stepMs) || stepMs <= 0) {
      throw new RangeError(`stepMs must be a positive integer, got ${String(stepMs)}`);
    }
    this.stepMs = stepMs;
  }

  /** Number of steps taken since the start. */
  get ticks(): number {
    return this.#ticks;
  }

  /** Simulation time in integer milliseconds. */
  get nowMs(): number {
    return this.#ticks * this.stepMs;
  }

  /** Simulation time in seconds (for physics formulas). */
  get nowSeconds(): number {
    return this.nowMs / 1000;
  }

  /** Fixed step size in seconds: the dt passed to step(dt). */
  get dtSeconds(): number {
    return this.stepMs / 1000;
  }

  /** Advance by a whole number of steps (default 1). */
  advance(steps = 1): void {
    if (!Number.isSafeInteger(steps) || steps < 0) {
      throw new RangeError(`steps must be a non-negative integer, got ${String(steps)}`);
    }
    this.#ticks += steps;
  }
}
