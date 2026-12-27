import { sectorAt, type Commands, type Photo, type Species, type WorldMap } from "@ecodrone/core";
import { round } from "./result.js";

/** What the survey tools answer: the map before the mission, and the photos during it. */

const points = (polygon: readonly { x: number; y: number }[]) =>
  polygon.map(({ x, y }) => [round(x), round(y)]);

export function describeMap(map: WorldMap, commands: Commands) {
  const { home } = commands.telemetry().drone;
  return {
    units: "meters; x grows to the east, y to the north",
    bounds: map.bounds,
    home: { x: home.x, y: home.y },
    sectors: map.sectors.map(({ id, bounds }) => ({ id, ...bounds })),
    default_terrain: map.defaultTerrain,
    terrain_note: "where patches overlap, the last one in the list is the real terrain",
    terrain_patches: map.terrainPatches.map(({ terrain, polygon }) => ({
      terrain,
      polygon: points(polygon),
    })),
    no_fly_zones: map.noFlyZones.map(({ id, reason, polygon }) => ({
      id,
      reason,
      polygon: points(polygon),
    })),
  };
}

export function describePhoto({ id, footprint }: Photo) {
  return { photo_id: id, ground_corners: points(footprint) };
}

/** Detections of one species, as the detector reports them: it can miss and it can be wrong. */
export function countInPhoto(map: WorldMap, photo: Photo, species: Species) {
  const detections = photo.detections
    .filter((d) => d.species === species)
    .map(({ confidence, ground }) => ({
      confidence: round(confidence, 2),
      x: round(ground.x),
      y: round(ground.y),
      sector: sectorAt(map, ground)?.id ?? null,
    }));
  return { photo_id: photo.id, species, count: detections.length, detections };
}
