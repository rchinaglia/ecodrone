import type { WorldMap } from "./map.js";

/**
 * Default fictional Pantanal map: 3 km x 2 km split into six 1 km x 1 km sectors.
 *
 *   y=2000 +-------+-------+-------+
 *          |   D   |   E   |   F   |
 *   y=1000 +-------+-------+-------+
 *          |   A   |   B   |   C   |
 *   y=0    +-------+-------+-------+
 *         x=0    1000    2000    3000
 *
 * Grassland (campo) by default, a river with a bay (baía) crossing the south, and
 * patches of forest (capões and a gallery forest along the river).
 */
export const PANTANAL_MAP: WorldMap = {
  bounds: { minX: 0, minY: 0, maxX: 3000, maxY: 2000 },
  sectors: [
    { id: "A", bounds: { minX: 0, minY: 0, maxX: 1000, maxY: 1000 } },
    { id: "B", bounds: { minX: 1000, minY: 0, maxX: 2000, maxY: 1000 } },
    { id: "C", bounds: { minX: 2000, minY: 0, maxX: 3000, maxY: 1000 } },
    { id: "D", bounds: { minX: 0, minY: 1000, maxX: 1000, maxY: 2000 } },
    { id: "E", bounds: { minX: 1000, minY: 1000, maxX: 2000, maxY: 2000 } },
    { id: "F", bounds: { minX: 2000, minY: 1000, maxX: 3000, maxY: 2000 } },
  ],
  defaultTerrain: "grassland",
  terrainPatches: [
    // Gallery forest along the river (drawn first, so the river overrides its middle).
    {
      terrain: "forest",
      polygon: [
        { x: 0, y: 250 },
        { x: 3000, y: 350 },
        { x: 3000, y: 650 },
        { x: 0, y: 550 },
      ],
    },
    // River crossing A, B and C.
    {
      terrain: "water",
      polygon: [
        { x: 0, y: 350 },
        { x: 3000, y: 450 },
        { x: 3000, y: 550 },
        { x: 0, y: 450 },
      ],
    },
    // Bay (baía) in sector B, open to the river.
    {
      terrain: "water",
      polygon: [
        { x: 1250, y: 450 },
        { x: 1750, y: 450 },
        { x: 1800, y: 800 },
        { x: 1500, y: 900 },
        { x: 1200, y: 800 },
      ],
    },
    // Capão (forest island) in sector D.
    {
      terrain: "forest",
      polygon: [
        { x: 300, y: 1300 },
        { x: 700, y: 1250 },
        { x: 750, y: 1650 },
        { x: 350, y: 1700 },
      ],
    },
    // Larger forest in sector F.
    {
      terrain: "forest",
      polygon: [
        { x: 2200, y: 1200 },
        { x: 2900, y: 1200 },
        { x: 2900, y: 1900 },
        { x: 2400, y: 1850 },
        { x: 2200, y: 1500 },
      ],
    },
  ],
  noFlyZones: [
    {
      id: "ninhal-e",
      reason: "Jabiru nesting colony (ninhal): disturbance during breeding season",
      polygon: [
        { x: 1650, y: 1400 },
        { x: 1900, y: 1400 },
        { x: 1900, y: 1700 },
        { x: 1650, y: 1700 },
      ],
    },
    {
      id: "pousada-c",
      reason: "Lodge with guests (pousada)",
      polygon: [
        { x: 2600, y: 750 },
        { x: 2900, y: 750 },
        { x: 2900, y: 950 },
        { x: 2600, y: 950 },
      ],
    },
  ],
};
