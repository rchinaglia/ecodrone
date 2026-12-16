import { describe, expect, it } from "vitest";
import { FixedClock } from "../src/clock.js";

describe("FixedClock", () => {
  it("starts at zero", () => {
    const clock = new FixedClock(100);
    expect(clock.ticks).toBe(0);
    expect(clock.nowMs).toBe(0);
  });

  it("advances by whole steps", () => {
    const clock = new FixedClock(100);
    clock.advance();
    clock.advance(4);
    expect(clock.ticks).toBe(5);
    expect(clock.nowMs).toBe(500);
    expect(clock.nowSeconds).toBe(0.5);
    expect(clock.dtSeconds).toBe(0.1);
  });

  it("has no floating-point drift over a long run", () => {
    const clock = new FixedClock(100);
    let floatSum = 0;
    for (let i = 0; i < 36_000; i++) {
      clock.advance();
      floatSum += 0.1;
    }
    expect(clock.nowSeconds).toBe(3600); // one simulated hour, exact
    expect(floatSum).not.toBe(3600); // what naive float accumulation would give
  });

  it.each([0, -100, 0.5, Number.NaN])("rejects invalid step %s", (step) => {
    expect(() => new FixedClock(step)).toThrow(RangeError);
  });

  it.each([-1, 1.5])("rejects invalid advance %s", (steps) => {
    expect(() => {
      new FixedClock(100).advance(steps);
    }).toThrow(RangeError);
  });
});
