import { describe, expect, it } from "vitest";
import {
  isPointInPolygon,
  rectArea,
  rectContains,
  rectsOverlap,
  signedArea,
  type Vec2,
} from "../src/geometry.js";
import {
  getSector,
  isInsideMap,
  noFlyZonesAt,
  noFlyZonesOnPath,
  SECTOR_IDS,
  sectorAt,
  sectorCenter,
  terrainAt,
  TERRAINS,
  type WorldMap,
} from "../src/map.js";
import { PANTANAL_MAP } from "../src/pantanal-map.js";

const v = (x: number, y: number): Vec2 => ({ x, y });
const map = PANTANAL_MAP;

describe("PANTANAL_MAP consistency", () => {
  it("has sectors A-F with unique ids", () => {
    expect(map.sectors.map((s) => s.id)).toEqual([...SECTOR_IDS]);
  });

  it("sectors tile the map exactly: inside, no overlap, areas add up", () => {
    const corners = (s: (typeof map.sectors)[number]) => [
      v(s.bounds.minX, s.bounds.minY),
      v(s.bounds.maxX, s.bounds.maxY),
    ];
    for (const s of map.sectors) {
      for (const c of corners(s)) expect(rectContains(map.bounds, c)).toBe(true);
    }
    map.sectors.forEach((a, i) => {
      for (const b of map.sectors.slice(i + 1)) {
        expect(rectsOverlap(a.bounds, b.bounds)).toBe(false);
      }
    });
    const total = map.sectors.reduce((sum, s) => sum + rectArea(s.bounds), 0);
    expect(total).toBe(rectArea(map.bounds));
  });

  it("has valid polygons (at least 3 vertices, non-zero area, inside the map)", () => {
    const polygons = [
      ...map.terrainPatches.map((p) => p.polygon),
      ...map.noFlyZones.map((z) => z.polygon),
    ];
    for (const polygon of polygons) {
      expect(polygon.length).toBeGreaterThanOrEqual(3);
      expect(Math.abs(signedArea(polygon))).toBeGreaterThan(0);
      for (const vertex of polygon) expect(isInsideMap(map, vertex)).toBe(true);
    }
  });

  it("has unique no-fly zone ids", () => {
    const ids = map.noFlyZones.map((z) => z.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("has every terrain type somewhere, so every species has a habitat", () => {
    const seen = new Set<string>();
    for (let x = 25; x < 3000; x += 50) {
      for (let y = 25; y < 2000; y += 50) seen.add(terrainAt(map, v(x, y)));
    }
    expect([...seen].sort()).toEqual([...TERRAINS].sort());
  });

  it("keeps every sector center flyable, so goto_sector always has a valid target", () => {
    for (const id of SECTOR_IDS) {
      expect(noFlyZonesAt(map, sectorCenter(map, id))).toEqual([]);
    }
  });
});

describe("sectorAt", () => {
  it("finds the sector of interior points", () => {
    expect(sectorAt(map, v(500, 500))?.id).toBe("A");
    expect(sectorAt(map, v(1500, 500))?.id).toBe("B");
    expect(sectorAt(map, v(2500, 1500))?.id).toBe("F");
  });

  it("assigns shared edges to exactly one sector (west and south edges are owned)", () => {
    expect(sectorAt(map, v(1000, 500))?.id).toBe("B");
    expect(sectorAt(map, v(500, 1000))?.id).toBe("D");
    expect(sectorAt(map, v(1000, 1000))?.id).toBe("E");
  });

  it("includes the map's outer edges and corners", () => {
    expect(sectorAt(map, v(0, 0))?.id).toBe("A");
    expect(sectorAt(map, v(3000, 2000))?.id).toBe("F");
    expect(sectorAt(map, v(3000, 500))?.id).toBe("C");
  });

  it("returns undefined outside the map", () => {
    expect(sectorAt(map, v(-1, 500))).toBeUndefined();
    expect(sectorAt(map, v(500, 2000.5))).toBeUndefined();
  });
});

describe("getSector / sectorCenter", () => {
  it("returns sector geometry by id", () => {
    expect(sectorCenter(map, "B")).toEqual({ x: 1500, y: 500 });
    expect(sectorCenter(map, "D")).toEqual({ x: 500, y: 1500 });
  });

  it("throws for a sector missing from the map", () => {
    const small: WorldMap = { ...map, sectors: map.sectors.slice(0, 2) };
    expect(() => getSector(small, "F")).toThrow(RangeError);
  });
});

describe("terrainAt", () => {
  it("returns the default terrain outside every patch", () => {
    expect(terrainAt(map, v(1500, 1900))).toBe("grassland");
  });

  it("returns the patch terrain inside a patch", () => {
    expect(terrainAt(map, v(500, 1500))).toBe("forest"); // capão in D
    expect(terrainAt(map, v(1500, 700))).toBe("water"); // bay in B
  });

  it("lets later patches override earlier ones", () => {
    // The river (water) is drawn over the gallery forest.
    expect(terrainAt(map, v(1500, 450))).toBe("water");
    expect(terrainAt(map, v(500, 320))).toBe("forest");
  });
});

describe("no-fly zones", () => {
  const ninhal = map.noFlyZones.find((z) => z.id === "ninhal-e");
  if (ninhal === undefined) throw new Error("test map must have the ninhal-e zone");

  it("detects a point inside, on the edge and outside a zone", () => {
    expect(noFlyZonesAt(map, v(1750, 1550)).map((z) => z.id)).toEqual(["ninhal-e"]);
    expect(noFlyZonesAt(map, v(1650, 1500)).map((z) => z.id)).toEqual(["ninhal-e"]);
    expect(noFlyZonesAt(map, v(1600, 1500))).toEqual([]);
  });

  it("detects a straight path between two flyable points that crosses a zone", () => {
    // From sector D center to sector F center: straight through the ninhal in E.
    const crossing = noFlyZonesOnPath(map, sectorCenter(map, "D"), sectorCenter(map, "F"));
    expect(crossing.map((z) => z.id)).toEqual(["ninhal-e"]);
  });

  it("allows a path that goes around", () => {
    expect(noFlyZonesOnPath(map, v(500, 1500), v(1500, 1200))).toEqual([]);
    expect(noFlyZonesOnPath(map, v(1500, 1200), v(2500, 1500))).toEqual([]);
  });

  it("flags a path that only grazes a zone corner", () => {
    expect(isPointInPolygon(v(1650, 1400), ninhal.polygon)).toBe(true);
    expect(noFlyZonesOnPath(map, v(1550, 1300), v(1750, 1500)).map((z) => z.id)).toEqual([
      "ninhal-e",
    ]);
  });
});
