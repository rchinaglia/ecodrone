import { SPECIES, SPECIES_SPECS, type AnimalSnapshot, type Species } from "./animals.js";
import { distance, type Vec2 } from "./geometry.js";
import { terrainAt, type SectorId, type Terrain, type WorldMap } from "./map.js";
import type { Rng } from "./rng.js";

/**
 * The drone's camera: one definition (pose and optics) shared by the sensor model here, by
 * the first-person view in the viewer, and by the synthetic photos of Phase 3.
 *
 * Conventions: heading in degrees clockwise from north; pitch 0 looks at the horizon and
 * -90 straight down. Image coordinates u (right) and v (down) go from 0 to 1.
 */

export interface CameraSpec {
  readonly horizontalFovDeg: number;
  readonly imageWidthPx: number;
  readonly imageHeightPx: number;
  /** Nothing beyond this distance is analyzed, m. */
  readonly maxRange: number;
}

export const DEFAULT_CAMERA_SPEC: CameraSpec = {
  horizontalFovDeg: 70,
  imageWidthPx: 1920,
  imageHeightPx: 1080,
  maxRange: 300,
};

export interface CameraPose {
  readonly position: Vec2;
  readonly altitude: number;
  readonly heading: number;
  readonly pitch: number;
}

export interface ImagePoint {
  readonly u: number;
  readonly v: number;
}

const RAD = Math.PI / 180;

interface Vec3 {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

function dot3(a: Vec3, b: Vec3): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

/** Camera axes in the map frame (z up). Looking straight down, "up" in the image is ahead. */
function axes({ heading, pitch }: CameraPose): { forward: Vec3; right: Vec3; up: Vec3 } {
  const [sh, ch] = [Math.sin(heading * RAD), Math.cos(heading * RAD)];
  const [sp, cp] = [Math.sin(pitch * RAD), Math.cos(pitch * RAD)];
  return {
    forward: { x: sh * cp, y: ch * cp, z: sp },
    right: { x: ch, y: -sh, z: 0 },
    up: { x: -sh * sp, y: -ch * sp, z: cp },
  };
}

/** Half-extents of the image plane at distance 1. */
function halfPlane(spec: CameraSpec): { w: number; h: number } {
  const w = Math.tan((spec.horizontalFovDeg * RAD) / 2);
  return { w, h: (w * spec.imageHeightPx) / spec.imageWidthPx };
}

export function verticalFovDeg(spec: CameraSpec): number {
  return (2 * Math.atan(halfPlane(spec).h)) / RAD;
}

/** Straight-line distance from the camera to a point on the ground. */
export function slantDistance(pose: CameraPose, ground: Vec2): number {
  return Math.hypot(distance(pose.position, ground), pose.altitude);
}

/** Where a ground point appears in the image, or undefined if it is outside the frame. */
export function projectToImage(
  spec: CameraSpec,
  pose: CameraPose,
  ground: Vec2,
): ImagePoint | undefined {
  const { forward, right, up } = axes(pose);
  const d = { x: ground.x - pose.position.x, y: ground.y - pose.position.y, z: -pose.altitude };
  const depth = dot3(d, forward);
  if (depth <= 0) return undefined; // behind the camera
  const { w, h } = halfPlane(spec);
  const u = (dot3(d, right) / (depth * w) + 1) / 2;
  const v = (1 - dot3(d, up) / (depth * h)) / 2;
  return u >= 0 && u <= 1 && v >= 0 && v <= 1 ? { u, v } : undefined;
}

/** Ground point seen at an image point, or undefined if that part of the image is sky. */
export function imageToGround(
  spec: CameraSpec,
  pose: CameraPose,
  { u, v }: ImagePoint,
): Vec2 | undefined {
  const ray = imageRay(spec, pose, { u, v });
  if (ray.z >= 0) return undefined;
  const k = pose.altitude / -ray.z;
  return { x: pose.position.x + ray.x * k, y: pose.position.y + ray.y * k };
}

function imageRay(spec: CameraSpec, pose: CameraPose, { u, v }: ImagePoint): Vec3 {
  const { forward, right, up } = axes(pose);
  const { w, h } = halfPlane(spec);
  const a = (2 * u - 1) * w;
  const b = (1 - 2 * v) * h;
  return {
    x: forward.x + a * right.x + b * up.x,
    y: forward.y + a * right.y + b * up.y,
    z: forward.z + a * right.z + b * up.z,
  };
}

/**
 * Ground area covered by the photo: its four corners, starting at the top left of the image.
 * Exact while every corner sees the ground within range. Corners that see the sky or farther
 * than maxRange are cut at maxRange.
 */
export function footprint(spec: CameraSpec, pose: CameraPose): Vec2[] {
  const corners = [
    { u: 0, v: 0 },
    { u: 1, v: 0 },
    { u: 1, v: 1 },
    { u: 0, v: 1 },
  ];
  return corners.map((corner) => {
    const hit = imageToGround(spec, pose, corner);
    if (hit !== undefined && distance(pose.position, hit) <= spec.maxRange) return hit;
    const ray = imageRay(spec, pose, corner);
    const k = spec.maxRange / Math.hypot(ray.x, ray.y);
    return { x: pose.position.x + ray.x * k, y: pose.position.y + ray.y * k };
  });
}

/** Apparent size in pixels of an object of `length` meters at a distance. */
export function sizeInPixels(spec: CameraSpec, length: number, slant: number): number {
  const focalPx = spec.imageWidthPx / 2 / halfPlane(spec).w;
  return (length * focalPx) / slant;
}

// --- sensor model: an imperfect detector ---

/** Chance that nothing hides the animal: canopy in the forest, partly submerged in water. */
export const TERRAIN_VISIBILITY: Readonly<Record<Terrain, number>> = {
  grassland: 0.95,
  water: 0.85,
  forest: 0.35,
};

/** Below MIN pixels nothing is recognized; from GOOD pixels on, size no longer matters. */
const MIN_SIZE_PX = 6;
const GOOD_SIZE_PX = 25;
const FALSE_POSITIVE_PROBABILITY = 0.06;
/** Error of the estimated ground position, as a fraction of the distance. */
const GROUND_ERROR = 0.02;

export function detectionProbability(
  spec: CameraSpec,
  species: Species,
  slant: number,
  terrain: Terrain,
): number {
  if (slant > spec.maxRange) return 0;
  const px = sizeInPixels(spec, SPECIES_SPECS[species].bodyLength, slant);
  const size = Math.min(1, Math.max(0, (px - MIN_SIZE_PX) / (GOOD_SIZE_PX - MIN_SIZE_PX)));
  return size * TERRAIN_VISIBILITY[terrain];
}

export interface Detection {
  readonly species: Species;
  /** 0..1. False positives tend to score lower, but the ranges overlap. */
  readonly confidence: number;
  readonly image: ImagePoint;
  /** Estimated position on the ground, with some error. */
  readonly ground: Vec2;
}

/** What the drone's software knows about a photo. Safe to show to the agent. */
export interface Photo {
  readonly id: string;
  /** Simulation time, ms. */
  readonly t: number;
  /** Sector under the drone. */
  readonly sector?: SectorId | undefined;
  readonly pose: CameraPose;
  readonly footprint: readonly Vec2[];
  readonly detections: readonly Detection[];
}

/** What really was in the photo. Ground truth: for the evals only. */
export interface PhotoTruth {
  /** Ids of the animals inside the frame and in range, detected or not. */
  readonly inFrame: readonly string[];
  /** For each detection, the animal behind it, or null for a false positive. */
  readonly sources: readonly (string | null)[];
}

export interface SensorReading {
  readonly detections: readonly Detection[];
  readonly truth: PhotoTruth;
}

/** Photos closer than this to an earlier one are taken from the same viewpoint, m. */
export const SAME_VIEWPOINT_M = 25;

/**
 * A place photos are taken from. What hides an animal, or looks like one, stays the same
 * while the camera does not move, so all the luck of the detector belongs to the viewpoint
 * and not to the photo: insisting from the same place repeats the same mistakes.
 */
export interface Viewpoint {
  /** Pose of the first photo taken from here. */
  readonly pose: CameraPose;
  /** Should be a stream of its own for the viewpoint. */
  readonly rng: Rng;
}

/** Distance between two camera positions, altitude included. Turning is not moving. */
export function viewpointDistance(a: CameraPose, b: CameraPose): number {
  return Math.hypot(distance(a.position, b.position), a.altitude - b.altitude);
}

/**
 * The nearest known viewpoint this pose belongs to, if any. Compared with the first photo of
 * each viewpoint and not with the last, so many short moves cannot stretch one forever.
 */
export function findViewpoint(
  known: readonly Viewpoint[],
  pose: CameraPose,
): Viewpoint | undefined {
  let nearest: Viewpoint | undefined;
  let best = SAME_VIEWPOINT_M;
  for (const viewpoint of known) {
    const d = viewpointDistance(viewpoint.pose, pose);
    if (d < best) [nearest, best] = [viewpoint, d];
  }
  return nearest;
}

/** Simulate the detector on one photo. */
export function senseAnimals(
  spec: CameraSpec,
  map: WorldMap,
  pose: CameraPose,
  animals: readonly AnimalSnapshot[],
  viewpoint: Viewpoint,
): SensorReading {
  const inFrame: string[] = [];
  const found: { source: string | null; detection: Detection }[] = [];

  const detect = (
    rng: Rng,
    species: Species,
    ground: Vec2,
    image: ImagePoint,
    confidence: number,
  ) => {
    const error = slantDistance(pose, ground) * GROUND_ERROR;
    return {
      species,
      confidence,
      image,
      ground: {
        x: ground.x + rng.range(-error, error),
        y: ground.y + rng.range(-error, error),
      },
    };
  };

  for (const { id, species, position } of animals) {
    const image = projectToImage(spec, pose, position);
    const slant = slantDistance(pose, position);
    if (image === undefined || slant > spec.maxRange) continue;
    inFrame.push(id);
    // One stream per animal: who else is in the frame does not change its luck.
    const rng = viewpoint.rng.derive(id);
    if (rng.chance(detectionProbability(spec, species, slant, terrainAt(map, position)))) {
      const detection = detect(rng, species, position, image, rng.range(0.6, 0.99));
      found.push({ source: id, detection });
    }
  }

  // A log, a rock or a shadow that looks like an animal. It lies on the ground, somewhere in
  // the first photo from this viewpoint, and is still there in the next ones.
  const rng = viewpoint.rng.derive("false-positive");
  if (rng.chance(FALSE_POSITIVE_PROBABILITY)) {
    const ground = imageToGround(spec, viewpoint.pose, { u: rng.next(), v: rng.next() });
    const species = rng.pick(SPECIES);
    const image = ground === undefined ? undefined : projectToImage(spec, pose, ground);
    if (
      ground !== undefined &&
      image !== undefined &&
      slantDistance(pose, ground) <= spec.maxRange
    ) {
      const detection = detect(rng, species, ground, image, rng.range(0.4, 0.8));
      found.push({ source: null, detection });
    }
  }

  // Left to right, so the order says nothing about which detection is real.
  found.sort((a, b) => a.detection.image.u - b.detection.image.u);
  return {
    detections: found.map((f) => f.detection),
    truth: { inFrame, sources: found.map((f) => f.source) },
  };
}
