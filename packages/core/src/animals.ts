import { distanceToPolygon, type Vec2 } from "./geometry.js";
import {
  getSector,
  noFlyZonesAt,
  sectorAt,
  terrainAt,
  type SectorId,
  type Terrain,
  type WorldMap,
} from "./map.js";
import type { Rng } from "./rng.js";

/**
 * Animals: the ground truth that missions count.
 *
 * Each animal belongs to one sector and never leaves it, so "how many caimans are in
 * sector B" has one correct answer for the whole mission. Animals also stay out of no-fly
 * zones: every one of them can be photographed without breaking a rule.
 *
 * Movement is a habitat-bound random walk: rest for a while, then walk in a straight line
 * for a while. A step that would leave the habitat is not taken; the animal turns instead.
 */

export const SPECIES = ["capybara", "caiman", "jabiru", "jaguar"] as const;
export type Species = (typeof SPECIES)[number];

export interface SpeciesSpec {
  /** Relative preference for each terrain, 0..1. Zero means the species never goes there. */
  readonly habitat: Readonly<Record<Terrain, number>>;
  /** Maximum distance from water, m. Undefined: no restriction. */
  readonly maxWaterDistance?: number;
  /** Walking speed, m/s. */
  readonly speed: number;
  /** Approximate body length, m. Used by the camera model and by the viewer. */
  readonly bodyLength: number;
}

/** Plausible, simplified values: a behavior model for missions, not a biology reference. */
export const SPECIES_SPECS: Readonly<Record<Species, SpeciesSpec>> = {
  capybara: {
    habitat: { water: 0.2, grassland: 1, forest: 0.4 },
    maxWaterDistance: 200,
    speed: 0.6,
    bodyLength: 1.2,
  },
  caiman: {
    habitat: { water: 1, grassland: 0.6, forest: 0.6 },
    maxWaterDistance: 15,
    speed: 0.3,
    bodyLength: 2,
  },
  jabiru: {
    habitat: { water: 0.5, grassland: 1, forest: 0 },
    speed: 0.5,
    bodyLength: 1.3,
  },
  jaguar: {
    habitat: { water: 0, grassland: 0.15, forest: 1 },
    speed: 0.9,
    bodyLength: 1.7,
  },
};

/** How many individuals of a species live in a sector. */
export interface PopulationEntry {
  readonly sector: SectorId;
  readonly species: Species;
  readonly count: number;
}

export interface AnimalSnapshot {
  readonly id: string;
  readonly species: Species;
  readonly sector: SectorId;
  readonly position: Vec2;
  /** Direction the animal faces, degrees clockwise from north. */
  readonly heading: number;
}

const REST_S = { min: 10, max: 60 } as const;
const WALK_S = { min: 5, max: 30 } as const;
const REST_PROBABILITY = 0.6;
const MAX_PLACEMENT_TRIES = 20_000;

/** Distance from p to the nearest water, 0 if p is in water, Infinity if there is none. */
export function distanceToWater(map: WorldMap, p: Vec2): number {
  if (terrainAt(map, p) === "water") return 0;
  let best = Infinity;
  for (const patch of map.terrainPatches) {
    if (patch.terrain === "water") best = Math.min(best, distanceToPolygon(p, patch.polygon));
  }
  return best;
}

/** Suitability of p for an animal of this species living in this sector, 0..1. */
export function suitability(map: WorldMap, species: Species, sector: SectorId, p: Vec2): number {
  const spec = SPECIES_SPECS[species];
  if (sectorAt(map, p)?.id !== sector) return 0;
  const preference = spec.habitat[terrainAt(map, p)];
  if (preference === 0 || noFlyZonesAt(map, p).length > 0) return 0;
  if (spec.maxWaterDistance !== undefined && distanceToWater(map, p) > spec.maxWaterDistance) {
    return 0;
  }
  return preference;
}

export class Animal {
  readonly id: string;
  readonly species: Species;
  readonly sector: SectorId;
  readonly #map: WorldMap;
  readonly #rng: Rng;
  #position: Vec2;
  #heading: number;
  #walking = false;
  /** Seconds left in the current activity (rest or walk). */
  #remainingS = 0;

  /** `rng` should be this animal's own derived stream. */
  constructor(map: WorldMap, id: string, species: Species, sector: SectorId, rng: Rng) {
    this.#map = map;
    this.#rng = rng;
    this.id = id;
    this.species = species;
    this.sector = sector;
    this.#position = this.#place();
    this.#heading = rng.range(0, 360);
  }

  snapshot(): AnimalSnapshot {
    return {
      id: this.id,
      species: this.species,
      sector: this.sector,
      position: this.#position,
      heading: this.#heading,
    };
  }

  step(dt: number): void {
    if (this.#remainingS <= 0) this.#chooseActivity();
    this.#remainingS -= dt;
    if (!this.#walking) return;

    const d = SPECIES_SPECS[this.species].speed * dt;
    const angle = (this.#heading * Math.PI) / 180;
    const next = {
      x: this.#position.x + Math.sin(angle) * d,
      y: this.#position.y + Math.cos(angle) * d,
    };
    if (suitability(this.#map, this.species, this.sector, next) > 0) {
      this.#position = next;
    } else {
      // Edge of the habitat: turn roughly back and keep walking on the next step.
      this.#heading = (this.#heading + this.#rng.range(120, 240)) % 360;
    }
  }

  #chooseActivity(): void {
    this.#walking = !this.#rng.chance(REST_PROBABILITY);
    if (this.#walking) {
      this.#heading = this.#rng.range(0, 360);
      this.#remainingS = this.#rng.range(WALK_S.min, WALK_S.max);
    } else {
      this.#remainingS = this.#rng.range(REST_S.min, REST_S.max);
    }
  }

  /** Rejection sampling: uniform points in the sector, accepted by habitat suitability. */
  #place(): Vec2 {
    const { bounds } = getSector(this.#map, this.sector);
    for (let i = 0; i < MAX_PLACEMENT_TRIES; i++) {
      const p = {
        x: this.#rng.range(bounds.minX, bounds.maxX),
        y: this.#rng.range(bounds.minY, bounds.maxY),
      };
      if (this.#rng.next() < suitability(this.#map, this.species, this.sector, p)) return p;
    }
    throw new RangeError(`no suitable habitat for ${this.species} in sector ${this.sector}`);
  }
}

/**
 * Create the population. Each animal gets a stream derived from its own id
 * ("caiman-B-1"), so adding a jaguar to sector F does not move the caimans of sector B.
 */
export function createAnimals(
  map: WorldMap,
  population: readonly PopulationEntry[],
  rng: Rng,
): Animal[] {
  const seen = new Set<string>();
  return population.flatMap(({ species, sector, count }) => {
    if (!Number.isSafeInteger(count) || count < 0) {
      throw new RangeError(`population count must be a non-negative integer, got ${String(count)}`);
    }
    const group = `${species}-${sector}`;
    if (seen.has(group)) throw new RangeError(`duplicate population entry for ${group}`);
    seen.add(group);
    return Array.from({ length: count }, (_, i) => {
      const id = `${group}-${String(i + 1)}`;
      return new Animal(map, id, species, sector, rng.derive(id));
    });
  });
}
