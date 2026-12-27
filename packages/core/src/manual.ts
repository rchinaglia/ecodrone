import { norm, scale, sub2, ZERO } from "./flight.js";
import type { Vec2 } from "./geometry.js";
import { isInsideMap, noFlyZonesOnPath, type WorldMap } from "./map.js";

/**
 * Manual flight: stick positions to a ground velocity that is always safe to stop from.
 *
 * Sticks ask for a velocity over the ground in the drone's own frame, like a GPS-assisted
 * camera drone: centered sticks mean "stay there", and the autopilot fights the wind.
 *
 * Geofence: with an autopilot a whole path can be checked before it starts, but a person
 * decides as they go. So the invariant is kept at every step: from the current velocity, the
 * drone can brake to a stop inside the allowed area. A change of velocity that would break
 * it is replaced by sliding along the limit, or by braking.
 */

/** Stick positions, each from -1 to 1. */
export interface Sticks {
  readonly forward: number;
  readonly right: number;
  readonly climb: number;
  /** Positive turns clockwise (to the right). */
  readonly yaw: number;
  /** Positive tilts the camera up, toward the horizon. */
  readonly gimbal: number;
}

export const NEUTRAL_STICKS: Sticks = { forward: 0, right: 0, climb: 0, yaw: 0, gimbal: 0 };

export const MANUAL = {
  /** Top ground speed at full stick, m/s. */
  speed: 12,
  /** Acceleration and braking, m/s². */
  acceleration: 6,
  yawRate: 60,
  gimbalRate: 45,
  /** Below this height the pilot has to use `land`, m. */
  minAltitude: 3,
  /** Distance kept from a limit after braking, m. */
  fenceMargin: 5,
} as const;

/** Sticks are rounded to steps of 0.05, so noise in a gamepad axis does not fill the trace. */
const STICK_STEP = 20;

export function quantizeSticks(sticks: Sticks): Sticks {
  const q = (value: number): number => {
    if (!Number.isFinite(value)) return 0;
    return Math.round(Math.min(1, Math.max(-1, value)) * STICK_STEP) / STICK_STEP + 0;
  };
  return {
    forward: q(sticks.forward),
    right: q(sticks.right),
    climb: q(sticks.climb),
    yaw: q(sticks.yaw),
    gimbal: q(sticks.gimbal),
  };
}

export function sameSticks(a: Sticks, b: Sticks): boolean {
  return (
    a.forward === b.forward &&
    a.right === b.right &&
    a.climb === b.climb &&
    a.yaw === b.yaw &&
    a.gimbal === b.gimbal
  );
}

/** Ground velocity the sticks ask for, in the map frame. Diagonals are not faster. */
export function stickVelocity({ forward, right }: Sticks, headingDeg: number): Vec2 {
  const a = (headingDeg * Math.PI) / 180;
  const v = {
    x: forward * Math.sin(a) + right * Math.cos(a),
    y: forward * Math.cos(a) - right * Math.sin(a),
  };
  return scale(v, MANUAL.speed / Math.max(1, norm(v)));
}

/** Change a velocity toward another one, limited by the acceleration. */
export function accelerate(from: Vec2, to: Vec2, dt: number): Vec2 {
  const delta = sub2(to, from);
  const maxChange = MANUAL.acceleration * dt;
  const size = norm(delta);
  if (size <= maxChange) return to;
  const change = scale(delta, maxChange / size);
  return { x: from.x + change.x, y: from.y + change.y };
}

export type FenceCode = "NO_FLY_ZONE" | "OUT_OF_BOUNDS";

/** What the drone would hit if it moved at v for one step and then braked, if anything. */
export function fenceAhead(
  map: WorldMap,
  position: Vec2,
  v: Vec2,
  dt: number,
): FenceCode | undefined {
  const speed = norm(v);
  if (speed === 0) return undefined;
  const reach = speed * dt + (speed * speed) / (2 * MANUAL.acceleration) + MANUAL.fenceMargin;
  const end = {
    x: position.x + (v.x / speed) * reach,
    y: position.y + (v.y / speed) * reach,
  };
  if (!isInsideMap(map, end)) return "OUT_OF_BOUNDS";
  return noFlyZonesOnPath(map, position, end).length > 0 ? "NO_FLY_ZONE" : undefined;
}

export interface FencedVelocity {
  readonly velocity: Vec2;
  /** Set when the geofence changed what the pilot asked for. */
  readonly blocked: FenceCode | undefined;
}

/** Next velocity: what the pilot asks for, or the closest thing the geofence allows. */
export function fencedVelocity(
  map: WorldMap,
  position: Vec2,
  current: Vec2,
  desired: Vec2,
  dt: number,
): FencedVelocity {
  const direct = accelerate(current, desired, dt);
  const blocked = fenceAhead(map, position, direct, dt);
  if (blocked === undefined) return { velocity: direct, blocked };
  // Slide along the limit if one of the components is free.
  for (const partial of [
    { x: desired.x, y: 0 },
    { x: 0, y: desired.y },
  ]) {
    const slide = accelerate(current, partial, dt);
    if (norm(partial) > 0 && fenceAhead(map, position, slide, dt) === undefined) {
      return { velocity: slide, blocked };
    }
  }
  // Braking keeps the direction, and that path was already checked.
  return { velocity: accelerate(current, ZERO, dt), blocked };
}
