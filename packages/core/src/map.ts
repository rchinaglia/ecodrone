import {
  isPointInPolygon,
  rectCenter,
  rectContains,
  segmentIntersectsPolygon,
  type Polygon,
  type Rect,
  type Vec2,
} from "./geometry.js";

export const TERRAINS = ["water", "grassland", "forest"] as const;
export type Terrain = (typeof TERRAINS)[number];

export const SECTOR_IDS = ["A", "B", "C", "D", "E", "F"] as const;
export type SectorId = (typeof SECTOR_IDS)[number];

/** Rectangular survey area. Missions refer to sectors ("count the caimans in sector B"). */
export interface Sector {
  readonly id: SectorId;
  readonly bounds: Rect;
}

/** Area with a terrain different from the map's default. Later patches win on overlap. */
export interface TerrainPatch {
  readonly terrain: Terrain;
  readonly polygon: Polygon;
}

/** Area the drone must never enter, at any altitude. */
export interface NoFlyZone {
  readonly id: string;
  readonly reason: string;
  readonly polygon: Polygon;
}

export interface WorldMap {
  readonly bounds: Rect;
  readonly sectors: readonly Sector[];
  readonly defaultTerrain: Terrain;
  readonly terrainPatches: readonly TerrainPatch[];
  readonly noFlyZones: readonly NoFlyZone[];
}

export function isInsideMap(map: WorldMap, p: Vec2): boolean {
  return rectContains(map.bounds, p);
}

/**
 * Sector containing p, or undefined outside the map. Sectors share edges, so each sector
 * owns its west and south edges; the map's east and north edges belong to the sectors
 * touching them. Every point of the map therefore has exactly one sector.
 */
export function sectorAt(map: WorldMap, p: Vec2): Sector | undefined {
  if (!isInsideMap(map, p)) return undefined;
  return map.sectors.find(({ bounds: b }) => {
    const inX = p.x >= b.minX && (p.x < b.maxX || b.maxX === map.bounds.maxX);
    const inY = p.y >= b.minY && (p.y < b.maxY || b.maxY === map.bounds.maxY);
    return inX && inY;
  });
}

export function getSector(map: WorldMap, id: SectorId): Sector {
  const sector = map.sectors.find((s) => s.id === id);
  if (sector === undefined) {
    throw new RangeError(`sector ${id} does not exist in this map`);
  }
  return sector;
}

export function sectorCenter(map: WorldMap, id: SectorId): Vec2 {
  return rectCenter(getSector(map, id).bounds);
}

/** Terrain at p: the last patch containing p, or the map's default terrain. */
export function terrainAt(map: WorldMap, p: Vec2): Terrain {
  for (let i = map.terrainPatches.length - 1; i >= 0; i--) {
    const patch = map.terrainPatches[i];
    if (patch !== undefined && isPointInPolygon(p, patch.polygon)) return patch.terrain;
  }
  return map.defaultTerrain;
}

/** No-fly zones containing p (edges count as inside). */
export function noFlyZonesAt(map: WorldMap, p: Vec2): NoFlyZone[] {
  return map.noFlyZones.filter((zone) => isPointInPolygon(p, zone.polygon));
}

/** No-fly zones touched by the straight path from a to b, endpoints included. */
export function noFlyZonesOnPath(map: WorldMap, a: Vec2, b: Vec2): NoFlyZone[] {
  return map.noFlyZones.filter((zone) => segmentIntersectsPolygon(a, b, zone.polygon));
}
