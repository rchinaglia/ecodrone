import type { Polygon, Species, Terrain, WorldMap } from "@ecodrone/core";
import {
  AmbientLight,
  BoxGeometry,
  BufferGeometry,
  Color,
  DirectionalLight,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  Line,
  LineBasicMaterial,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  Shape,
  ShapeGeometry,
  SphereGeometry,
} from "three";
import { toScene } from "./coords.js";

/** The static world and the simple shapes of the actors. No simulation logic here. */

export const TERRAIN_COLORS: Readonly<Record<Terrain, string>> = {
  water: "#3d7391",
  grassland: "#8a9a52",
  forest: "#3f6238",
};

export const SPECIES_COLORS: Readonly<Record<Species, string>> = {
  capybara: "#8a5a35",
  caiman: "#26351f",
  jabiru: "#f7f7f2",
  jaguar: "#e6a032",
};

export const SKY_COLOR = "#b9d3dc";
const NO_FLY_COLOR = "#e0452f";
const NO_FLY_WALL_HEIGHT = 120;

function outline(polygon: Polygon): Polygon {
  const [first] = polygon;
  return first === undefined ? polygon : [...polygon, first];
}

/**
 * Flat areas on the ground. All of them lie at height 0 and are drawn in order before
 * anything else, without the depth buffer, so they never flicker against each other.
 */
function groundArea(polygon: Polygon, color: string, order: number, opacity = 1): Mesh {
  const shape = new Shape();
  polygon.forEach((p, i) => (i === 0 ? shape.moveTo(p.x, p.y) : shape.lineTo(p.x, p.y)));
  const mesh = new Mesh(
    new ShapeGeometry(shape),
    new MeshBasicMaterial({
      color,
      depthTest: false,
      depthWrite: false,
      // Transparent objects are drawn after opaque ones, so opt out unless needed.
      transparent: opacity < 1,
      opacity,
    }),
  );
  mesh.rotation.x = -Math.PI / 2;
  mesh.renderOrder = order;
  return mesh;
}

function wall(polygon: Polygon, height: number): Mesh {
  const points = outline(polygon);
  const vertices: number[] = [];
  for (let i = 0; i + 1 < points.length; i++) {
    const a = points[i];
    const b = points[i + 1];
    if (a === undefined || b === undefined) continue;
    const [p, q, r, s] = [toScene(a), toScene(b), toScene(b, height), toScene(a, height)];
    for (const v of [p, q, r, p, r, s]) vertices.push(v.x, v.y, v.z);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(vertices, 3));
  return new Mesh(
    geometry,
    new MeshBasicMaterial({
      color: NO_FLY_COLOR,
      transparent: true,
      opacity: 0.18,
      side: DoubleSide,
      depthWrite: false,
    }),
  );
}

export function buildWorld(map: WorldMap): Group {
  const world = new Group();
  const { bounds: b } = map;
  const pad = 3000;
  let order = -100;
  const add = (polygon: Polygon, color: string, opacity?: number) =>
    world.add(groundArea(polygon, color, order++, opacity));

  // Land around the map, darker, so the edge of the survey area is visible.
  add(
    [
      { x: b.minX - pad, y: b.minY - pad },
      { x: b.maxX + pad, y: b.minY - pad },
      { x: b.maxX + pad, y: b.maxY + pad },
      { x: b.minX - pad, y: b.maxY + pad },
    ],
    `#${new Color(TERRAIN_COLORS[map.defaultTerrain]).multiplyScalar(0.7).getHexString()}`,
  );
  add(
    [
      { x: b.minX, y: b.minY },
      { x: b.maxX, y: b.minY },
      { x: b.maxX, y: b.maxY },
      { x: b.minX, y: b.maxY },
    ],
    TERRAIN_COLORS[map.defaultTerrain],
  );
  for (const patch of map.terrainPatches) add(patch.polygon, TERRAIN_COLORS[patch.terrain]);

  for (const { bounds: s } of map.sectors) {
    const border = outline([
      { x: s.minX, y: s.minY },
      { x: s.maxX, y: s.minY },
      { x: s.maxX, y: s.maxY },
      { x: s.minX, y: s.maxY },
    ]);
    world.add(
      new Line(
        new BufferGeometry().setFromPoints(border.map((p) => toScene(p, 0.5))),
        new LineBasicMaterial({ color: "#f4f1d0", transparent: true, opacity: 0.6 }),
      ),
    );
  }
  for (const zone of map.noFlyZones) {
    world.add(
      groundArea(zone.polygon, NO_FLY_COLOR, 1, 0.3),
      wall(zone.polygon, NO_FLY_WALL_HEIGHT),
    );
  }

  const sun = new DirectionalLight("#fff3d6", 2.2);
  sun.position.set(-0.5, 1, 0.4);
  world.add(sun, new AmbientLight("#cfe0ea", 1.4));
  return world;
}

/** Drone as a box with a coloured nose. Bigger than life, so it is visible from afar. */
export function buildDrone(): Group {
  const drone = new Group();
  const body = new Mesh(new BoxGeometry(3, 1, 3), new MeshLambertMaterial({ color: "#f2f2f2" }));
  const nose = new Mesh(
    new BoxGeometry(1, 0.6, 1.2),
    new MeshLambertMaterial({ color: "#e0452f" }),
  );
  nose.position.z = -2;
  drone.add(body, nose);
  return drone;
}

export function buildAnimal(species: Species, radius: number): Mesh {
  return new Mesh(
    new SphereGeometry(radius, 12, 8),
    new MeshLambertMaterial({ color: SPECIES_COLORS[species] }),
  );
}
