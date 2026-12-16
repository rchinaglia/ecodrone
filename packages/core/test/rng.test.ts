import { describe, expect, it } from "vitest";
import { Rng, Xoshiro128StarStar } from "../src/rng.js";

function draw(rng: Rng, n: number): number[] {
  return Array.from({ length: n }, () => rng.nextUint32());
}

describe("Xoshiro128StarStar", () => {
  it("matches the reference output for state [1, 2, 3, 4]", () => {
    const gen = new Xoshiro128StarStar(1, 2, 3, 4);
    const out = Array.from({ length: 5 }, () => gen.nextUint32());
    expect(out).toEqual([11520, 0, 5927040, 70819200, 2031721883]);
  });

  it("rejects the all-zero state", () => {
    expect(() => new Xoshiro128StarStar(0, 0, 0, 0)).toThrow(RangeError);
  });
});

describe("Rng", () => {
  it("same seed, same sequence", () => {
    expect(draw(new Rng(42), 1000)).toEqual(draw(new Rng(42), 1000));
  });

  it("different seeds, different sequences", () => {
    expect(draw(new Rng(42), 10)).not.toEqual(draw(new Rng(43), 10));
  });

  it("is locked to known values (changing them changes every recorded mission)", () => {
    expect(draw(new Rng(42), 5)).toEqual([660444221, 3652823732, 77672526, 910233633, 2297337756]);
    expect(draw(new Rng(42).derive("animals"), 3)).toEqual([920986634, 2031250001, 3434216704]);
  });

  it.each([-1, 1.5, 2 ** 32, Number.NaN, Infinity])("rejects invalid seed %s", (seed) => {
    expect(() => new Rng(seed)).toThrow(RangeError);
  });

  it("accepts the edges of the seed range", () => {
    expect(() => new Rng(0)).not.toThrow();
    expect(() => new Rng(2 ** 32 - 1)).not.toThrow();
  });

  describe("derive", () => {
    it("gives the same stream for the same label", () => {
      expect(draw(new Rng(7).derive("wind"), 20)).toEqual(draw(new Rng(7).derive("wind"), 20));
    });

    it("gives different streams for different labels", () => {
      const rng = new Rng(7);
      expect(draw(rng.derive("wind"), 10)).not.toEqual(draw(rng.derive("animals"), 10));
    });

    it("does not depend on how much the parent has already drawn", () => {
      const fresh = new Rng(7);
      const used = new Rng(7);
      draw(used, 500);
      expect(draw(used.derive("wind"), 20)).toEqual(draw(fresh.derive("wind"), 20));
    });

    it("differs from the parent stream", () => {
      expect(draw(new Rng(7).derive("wind"), 10)).not.toEqual(draw(new Rng(7), 10));
    });
  });

  describe("next", () => {
    it("stays in [0, 1)", () => {
      const rng = new Rng(1);
      for (let i = 0; i < 10_000; i++) {
        const x = rng.next();
        expect(x).toBeGreaterThanOrEqual(0);
        expect(x).toBeLessThan(1);
      }
    });
  });

  describe("int", () => {
    it("stays in [min, max] and hits every value about equally", () => {
      const rng = new Rng(3);
      const counts = new Map<number, number>();
      const n = 60_000;
      for (let i = 0; i < n; i++) {
        const v = rng.int(1, 6);
        counts.set(v, (counts.get(v) ?? 0) + 1);
      }
      expect([...counts.keys()].sort()).toEqual([1, 2, 3, 4, 5, 6]);
      for (const c of counts.values()) {
        // Expected 10 000 each; 3% tolerance is ~10 standard deviations.
        expect(Math.abs(c - n / 6)).toBeLessThan(0.03 * (n / 6));
      }
    });

    it("returns min when min === max", () => {
      expect(new Rng(3).int(5, 5)).toBe(5);
    });

    it("handles negative ranges", () => {
      const rng = new Rng(3);
      for (let i = 0; i < 1000; i++) {
        const v = rng.int(-3, -1);
        expect(v).toBeGreaterThanOrEqual(-3);
        expect(v).toBeLessThanOrEqual(-1);
      }
    });

    it.each([
      [2, 1],
      [0.5, 3],
      [0, 2 ** 32],
    ])("rejects invalid range [%s, %s]", (min, max) => {
      expect(() => new Rng(3).int(min, max)).toThrow(RangeError);
    });
  });

  describe("range", () => {
    it("stays in [min, max)", () => {
      const rng = new Rng(4);
      for (let i = 0; i < 1000; i++) {
        const v = rng.range(-2.5, 2.5);
        expect(v).toBeGreaterThanOrEqual(-2.5);
        expect(v).toBeLessThan(2.5);
      }
    });

    it("rejects min > max and non-finite bounds", () => {
      expect(() => new Rng(4).range(1, 0)).toThrow(RangeError);
      expect(() => new Rng(4).range(0, Infinity)).toThrow(RangeError);
    });
  });

  describe("chance", () => {
    it("is never true for 0 and always true for 1", () => {
      const rng = new Rng(5);
      for (let i = 0; i < 1000; i++) {
        expect(rng.chance(0)).toBe(false);
        expect(rng.chance(1)).toBe(true);
      }
    });

    it("rejects probabilities outside [0, 1]", () => {
      expect(() => new Rng(5).chance(1.1)).toThrow(RangeError);
      expect(() => new Rng(5).chance(Number.NaN)).toThrow(RangeError);
    });
  });

  describe("pick", () => {
    it("returns an element of the array", () => {
      const items = ["capivara", "jacare", "tuiuiu", "onca"] as const;
      const rng = new Rng(6);
      for (let i = 0; i < 100; i++) {
        expect(items).toContain(rng.pick(items));
      }
    });

    it("rejects an empty array", () => {
      expect(() => new Rng(6).pick([])).toThrow(RangeError);
    });
  });
});
