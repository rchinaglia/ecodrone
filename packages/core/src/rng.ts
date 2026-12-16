/**
 * Seeded pseudo-random number generator: the only source of randomness in the engine.
 *
 * Algorithm: xoshiro128** (Blackman & Vigna), 128-bit state, period 2^128 - 1, fast with
 * 32-bit integer math (Math.imul), so it gives identical results in Node and in browsers.
 * The 32-bit seed is expanded into the 4-word state with a SplitMix-style generator.
 */

const UINT32_RANGE = 2 ** 32;
const GOLDEN_GAMMA = 0x9e3779b9;

/** 32-bit avalanche mixer: every input bit affects every output bit. */
function mix32(value: number): number {
  let z = value >>> 0;
  z = Math.imul(z ^ (z >>> 16), 0x21f0aaad);
  z = Math.imul(z ^ (z >>> 15), 0x735a2d97);
  return (z ^ (z >>> 15)) >>> 0;
}

/** FNV-1a 32-bit hash of a string (UTF-16 code units). */
function fnv1a(text: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193);
  }
  return hash >>> 0;
}

function rotl(x: number, k: number): number {
  return ((x << k) | (x >>> (32 - k))) >>> 0;
}

function assertSeed(seed: number): void {
  if (!Number.isInteger(seed) || seed < 0 || seed >= UINT32_RANGE) {
    throw new RangeError(`seed must be an integer in [0, 2^32), got ${String(seed)}`);
  }
}

/** Raw xoshiro128** state machine. Exported for the reference-vector test. */
export class Xoshiro128StarStar {
  #s0: number;
  #s1: number;
  #s2: number;
  #s3: number;

  constructor(s0: number, s1: number, s2: number, s3: number) {
    if ((s0 | s1 | s2 | s3) === 0) {
      throw new RangeError("xoshiro128** state must not be all zeros");
    }
    this.#s0 = s0 >>> 0;
    this.#s1 = s1 >>> 0;
    this.#s2 = s2 >>> 0;
    this.#s3 = s3 >>> 0;
  }

  nextUint32(): number {
    const result = Math.imul(rotl(Math.imul(this.#s1, 5), 7), 9) >>> 0;
    const t = (this.#s1 << 9) >>> 0;
    this.#s2 = (this.#s2 ^ this.#s0) >>> 0;
    this.#s3 = (this.#s3 ^ this.#s1) >>> 0;
    this.#s1 = (this.#s1 ^ this.#s2) >>> 0;
    this.#s0 = (this.#s0 ^ this.#s3) >>> 0;
    this.#s2 = (this.#s2 ^ t) >>> 0;
    this.#s3 = rotl(this.#s3, 11);
    return result;
  }
}

/** Seeded random source handed to every engine subsystem. */
export class Rng {
  readonly seed: number;
  readonly #gen: Xoshiro128StarStar;

  constructor(seed: number) {
    assertSeed(seed);
    this.seed = seed;
    let counter = seed;
    const words: number[] = [];
    for (let i = 0; i < 4; i++) {
      counter = (counter + GOLDEN_GAMMA) >>> 0;
      words.push(mix32(counter));
    }
    const [s0 = 0, s1 = 0, s2 = 0, s3 = 0] = words;
    this.#gen = new Xoshiro128StarStar(s0, s1, s2, s3);
  }

  /**
   * Independent stream for a subsystem ("wind", "animals", ...). Depends only on this
   * generator's seed and the label, never on how many numbers were already drawn, so a
   * change in one subsystem does not shift the random numbers of the others.
   */
  derive(label: string): Rng {
    return new Rng(mix32(this.seed ^ mix32(fnv1a(label))));
  }

  /** Uniform integer in [0, 2^32). */
  nextUint32(): number {
    return this.#gen.nextUint32();
  }

  /** Uniform float in [0, 1), with 32 bits of resolution. */
  next(): number {
    return this.nextUint32() / UINT32_RANGE;
  }

  /** Uniform float in [min, max). */
  range(min: number, max: number): number {
    if (!(Number.isFinite(min) && Number.isFinite(max)) || min > max) {
      throw new RangeError(`invalid range [${String(min)}, ${String(max)})`);
    }
    return min + (max - min) * this.next();
  }

  /** Uniform integer in [min, max], both inclusive, without modulo bias. */
  int(min: number, max: number): number {
    if (!Number.isSafeInteger(min) || !Number.isSafeInteger(max) || min > max) {
      throw new RangeError(`invalid integer range [${String(min)}, ${String(max)}]`);
    }
    const span = max - min + 1;
    if (span > UINT32_RANGE) {
      throw new RangeError("integer range wider than 2^32 is not supported");
    }
    // Reject draws from the incomplete last block so every value is equally likely.
    const limit = UINT32_RANGE - (UINT32_RANGE % span);
    let x = this.nextUint32();
    while (x >= limit) {
      x = this.nextUint32();
    }
    return min + (x % span);
  }

  /** True with probability p (0 <= p <= 1). */
  chance(p: number): boolean {
    if (!(p >= 0 && p <= 1)) {
      throw new RangeError(`probability must be in [0, 1], got ${String(p)}`);
    }
    return this.next() < p;
  }

  /** Uniformly chosen element of a non-empty array. */
  pick<T>(items: readonly T[]): T {
    if (items.length === 0) {
      throw new RangeError("cannot pick from an empty array");
    }
    return items[this.int(0, items.length - 1)] as T;
  }
}
