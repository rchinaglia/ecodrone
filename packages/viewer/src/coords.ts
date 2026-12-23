import type { Vec2 } from "@ecodrone/core";
import { Vector3 } from "three";

/**
 * Map frame (x east, y north, altitude up) to the Three.js frame (x right, y up, z toward
 * the viewer): east is +x, north is -z. The only place that knows about both frames.
 */
export function toScene(p: Vec2, altitude = 0): Vector3 {
  return new Vector3(p.x, altitude, -p.y);
}

/** Heading in degrees clockwise from north to a rotation about +y. A model faces -z at 0. */
export function headingToRotationY(degrees: number): number {
  return (-degrees * Math.PI) / 180;
}
