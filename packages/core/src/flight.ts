import type { Vec2 } from "./geometry.js";

/** Small vector helpers and the wind-compensation math shared by the drone and the energy model. */

export const ZERO: Vec2 = { x: 0, y: 0 };

export function sub2(a: Vec2, b: Vec2): Vec2 {
  return { x: a.x - b.x, y: a.y - b.y };
}

export function scale(v: Vec2, k: number): Vec2 {
  return { x: v.x * k, y: v.y * k };
}

export function dot(a: Vec2, b: Vec2): number {
  return a.x * b.x + a.y * b.y;
}

export function norm(v: Vec2): number {
  return Math.hypot(v.x, v.y);
}

/**
 * Highest ground speed along unit direction u reachable with airspeed at most A in wind w,
 * or undefined if the wind makes progress along u impossible.
 *
 * Ground velocity g = s*u must equal air velocity a + w with |a| <= A, so |s*u - w| <= A:
 *   s = u.w + sqrt(A^2 - |w_perp|^2), where |w_perp|^2 = |w|^2 - (u.w)^2 is the crosswind.
 */
export function maxTrackSpeed(u: Vec2, w: Vec2, airspeed: number): number | undefined {
  const along = dot(u, w);
  const crossSq = dot(w, w) - along * along;
  const room = airspeed * airspeed - crossSq;
  if (room < 0) return undefined; // crosswind stronger than the drone
  const s = along + Math.sqrt(room);
  return s > 0 ? s : undefined; // headwind stronger than the drone
}

/** Best effort when the track cannot be held: nose into the wind at full airspeed. */
export function pushedByWind(w: Vec2, airspeed: number): { air: Vec2; ground: Vec2 } {
  const air = scale(w, -airspeed / norm(w));
  return { air, ground: { x: w.x + air.x, y: w.y + air.y } };
}
