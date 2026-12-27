import { verticalFovDeg, type CameraPose, type CameraSpec } from "@ecodrone/core";
import { MathUtils, PerspectiveCamera } from "three";
import { headingToRotationY, toScene } from "./coords.js";

/**
 * The drone's camera as a Three.js camera. Optics and pose come from `core`, so the pilot's
 * first-person view, the photos and the sensor model all see exactly the same area. Phase 3
 * will render its synthetic photos through this same function.
 */
export function createDroneCamera(spec: CameraSpec): PerspectiveCamera {
  const aspect = spec.imageWidthPx / spec.imageHeightPx;
  const camera = new PerspectiveCamera(verticalFovDeg(spec), aspect, 0.2, 7000);
  camera.rotation.order = "YXZ"; // heading first, then tilt
  return camera;
}

export function poseDroneCamera(camera: PerspectiveCamera, pose: CameraPose): void {
  camera.position.copy(toScene(pose.position, pose.altitude));
  camera.rotation.set(MathUtils.degToRad(pose.pitch), headingToRotationY(pose.heading), 0);
  camera.updateMatrixWorld();
}
