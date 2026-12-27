import { Rng, SPECIES_SPECS, terrainAt, type Species, type WorldMap } from "@ecodrone/core";
import {
  BoxGeometry,
  CircleGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  Group,
  IcosahedronGeometry,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshLambertMaterial,
  Quaternion,
  SphereGeometry,
  Vector3,
  type BufferGeometry,
} from "three";
import { toScene } from "./coords.js";
import { SPECIES_COLORS } from "./world.js";

/**
 * Life-size scenery for the piloted mode: trees, tufts of grass and water plants give a
 * sense of speed and height, and tree canopies hide animals. Only decoration: nothing here
 * affects the simulation. Simple shapes on purpose (Phase 1).
 */

const COUNTS = { trees: 7000, tufts: 14000, lilies: 2500 } as const;

interface Placement {
  readonly position: Vector3;
  readonly size: number;
}

/** Random spots on one kind of terrain, always the same ones for a map. */
function scatter(map: WorldMap, terrain: string, count: number, sizes: [number, number]) {
  const rng = new Rng(2027).derive(terrain);
  const placements: Placement[] = [];
  for (let tries = 0; placements.length < count && tries < count * 12; tries++) {
    const p = {
      x: rng.range(map.bounds.minX, map.bounds.maxX),
      y: rng.range(map.bounds.minY, map.bounds.maxY),
    };
    if (terrainAt(map, p) === terrain) {
      placements.push({ position: toScene(p), size: rng.range(...sizes) });
    }
  }
  return placements;
}

function instances(
  geometry: BufferGeometry,
  color: string,
  placements: readonly Placement[],
  flatShading = true,
): InstancedMesh {
  const mesh = new InstancedMesh(
    geometry,
    new MeshLambertMaterial({ color: "#ffffff", flatShading }),
    placements.length,
  );
  const upright = new Quaternion();
  const base = new Color(color);
  placements.forEach(({ position, size }, i) => {
    mesh.setMatrixAt(i, new Matrix4().compose(position, upright, new Vector3(size, size, size)));
    // Small differences in brightness, from the size, so it does not look painted.
    mesh.setColorAt(i, base.clone().multiplyScalar(0.75 + 0.5 * (size % 0.5) * 2));
  });
  return mesh;
}

export function buildScenery(map: WorldMap): Group {
  const scenery = new Group();
  const trees = scatter(map, "forest", COUNTS.trees, [0.7, 1.4]);
  const tufts = scatter(map, "grassland", COUNTS.tufts, [0.5, 1.4]);
  const lilies = scatter(map, "water", COUNTS.lilies, [0.4, 1.3]);
  scenery.add(
    instances(new CylinderGeometry(0.2, 0.35, 6, 5, 1, true).translate(0, 3, 0), "#5b4632", trees),
    instances(
      new IcosahedronGeometry(3.6, 0).scale(1, 0.75, 1).translate(0, 7.5, 0),
      "#38602f",
      trees,
    ),
    instances(new ConeGeometry(0.5, 0.9, 4).translate(0, 0.45, 0), "#717f3a", tufts),
    instances(
      new CircleGeometry(1, 7).rotateX(-Math.PI / 2).translate(0, 0.05, 0),
      "#5f8a4a",
      lilies,
    ),
  );
  for (const { polygon, id } of map.noFlyZones) {
    if (!id.startsWith("pousada")) continue;
    const x = polygon.reduce((sum, p) => sum + p.x, 0) / polygon.length;
    const y = polygon.reduce((sum, p) => sum + p.y, 0) / polygon.length;
    const lodge = part(new BoxGeometry(30, 6, 14), "#d9c7a3", [0, 3, 0]);
    const roof = part(new ConeGeometry(18, 7, 4).rotateY(Math.PI / 4), "#9a4a32", [0, 9.5, 0]);
    lodge.add(roof);
    lodge.position.copy(toScene({ x, y }, 3));
    roof.position.set(0, 6.5, 0);
    scenery.add(lodge);
  }
  return scenery;
}

type Triple = [number, number, number];

function part(geometry: BufferGeometry, color: string, at: Triple, scale: Triple = [1, 1, 1]) {
  const mesh = new Mesh(geometry, new MeshLambertMaterial({ color, flatShading: true }));
  mesh.position.set(...at);
  mesh.scale.set(...scale);
  return mesh;
}

/** Life-size animal, built from a few ellipsoids. It faces -z, like everything else. */
export function buildAnimalModel(species: Species): Group {
  const animal = new Group();
  const length = SPECIES_SPECS[species].bodyLength;
  const color = SPECIES_COLORS[species];
  const ball = new SphereGeometry(0.5, 8, 6);
  switch (species) {
    case "capybara":
      animal.add(
        part(ball, color, [0, 0.42, 0.1], [0.5, 0.55, length * 0.8]),
        part(ball, color, [0, 0.62, -length * 0.42], [0.32, 0.34, 0.5]),
      );
      break;
    case "caiman":
      animal.add(
        part(ball, color, [0, 0.15, -0.1], [0.45, 0.3, length * 0.5]),
        part(ball, color, [0, 0.14, -length * 0.4], [0.24, 0.18, length * 0.32]),
        part(ball, color, [0, 0.1, length * 0.34], [0.16, 0.16, length * 0.5]),
      );
      break;
    case "jabiru":
      animal.add(
        part(ball, color, [0, 1, 0.1], [0.5, 0.45, length * 0.75]),
        part(ball, "#1d1d1d", [0, 1.35, -0.4], [0.16, 0.55, 0.18]),
        part(ball, "#b3261e", [0, 1.1, -0.38], [0.2, 0.18, 0.22]),
        part(ball, "#1d1d1d", [0, 0.4, 0.1], [0.08, 0.8, 0.08]),
      );
      break;
    case "jaguar":
      animal.add(
        part(ball, color, [0, 0.55, 0], [0.42, 0.45, length * 0.7]),
        part(ball, color, [0, 0.72, -length * 0.42], [0.34, 0.34, 0.4]),
        part(ball, "#5a3a12", [0, 0.6, length * 0.48], [0.1, 0.1, 0.7]),
      );
      break;
  }
  return animal;
}

export interface DroneModel {
  readonly model: Group;
  readonly rotors: readonly Mesh[];
}

/** Quadcopter, a little bigger than life so it reads well in the chase view. */
export function buildDroneModel(): DroneModel {
  const model = new Group();
  model.add(
    part(new BoxGeometry(0.7, 0.3, 1.1), "#e9ecef", [0, 0, 0]),
    part(new BoxGeometry(0.3, 0.12, 0.2), "#e0452f", [0, 0.05, -0.6]),
    part(new SphereGeometry(0.16, 10, 8), "#222222", [0, -0.24, -0.45]),
  );
  const rotors = [-1, 1].flatMap((x) =>
    [-1, 1].map((z) => {
      const arm = part(new BoxGeometry(0.1, 0.08, 1.1), "#555b60", [x * 0.55, 0.05, z * 0.6]);
      arm.rotation.y = (x * z * Math.PI) / 4;
      const rotor = part(new BoxGeometry(1, 0.03, 0.09), "#1b1b1b", [x * 0.95, 0.17, z]);
      model.add(arm, rotor);
      return rotor;
    }),
  );
  return { model, rotors };
}
