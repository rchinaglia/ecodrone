import {
  DEFAULT_CAMERA_SPEC,
  NEUTRAL_STICKS,
  projectToImage,
  Rng,
  type CameraPose,
} from "@ecodrone/core";
import { describe, expect, it } from "vitest";
import {
  gamepadActions,
  gamepadSticks,
  keyboardSticks,
  mergeSticks,
  shapeAxis,
} from "../src/controls.js";
import { toScene } from "../src/coords.js";
import { createDroneCamera, poseDroneCamera } from "../src/drone-camera.js";

const pad = (axes: number[], down: Record<number, number> = {}) => ({
  axes,
  buttons: Array.from({ length: 17 }, (_, i) => ({
    pressed: (down[i] ?? 0) > 0.5,
    value: down[i] ?? 0,
  })),
});

describe("first-person camera", () => {
  it("sees every ground point exactly where the sensor model of core puts it", () => {
    const camera = createDroneCamera(DEFAULT_CAMERA_SPEC);
    const rng = new Rng(3);
    let compared = 0;
    for (let i = 0; i < 2000; i++) {
      const pose: CameraPose = {
        position: { x: rng.range(500, 2500), y: rng.range(500, 1500) },
        altitude: rng.range(3, 120),
        heading: rng.range(0, 360),
        pitch: rng.range(-90, 0),
      };
      const ground = {
        x: pose.position.x + rng.range(-150, 150),
        y: pose.position.y + rng.range(-150, 150),
      };
      const expected = projectToImage(DEFAULT_CAMERA_SPEC, pose, ground);
      if (expected === undefined) continue;
      poseDroneCamera(camera, pose);
      const seen = toScene(ground).project(camera);
      expect((seen.x + 1) / 2).toBeCloseTo(expected.u, 6);
      expect((1 - seen.y) / 2).toBeCloseTo(expected.v, 6);
      compared++;
    }
    expect(compared).toBeGreaterThan(200);
  });
});

describe("keyboard", () => {
  it("maps keys to sticks, and opposite keys cancel out", () => {
    expect(keyboardSticks(new Set(["KeyW", "ArrowLeft", "KeyF"]))).toEqual({
      ...NEUTRAL_STICKS,
      forward: 1,
      yaw: -1,
      gimbal: -1,
    });
    expect(keyboardSticks(new Set(["KeyA", "KeyD"]))).toEqual(NEUTRAL_STICKS);
  });
});

describe("gamepad", () => {
  it("ignores noise around the center and reaches full scale", () => {
    expect(shapeAxis(0.1)).toBe(0);
    expect(shapeAxis(1)).toBeCloseTo(1);
    expect(shapeAxis(-1)).toBeCloseTo(-1);
    expect(shapeAxis(0.5)).toBeLessThan(0.5); // softer near the center
  });

  it("follows mode 2: left stick climbs and turns, right stick moves", () => {
    expect(gamepadSticks(pad([1, -1, 0, -1], { 6: 1 }))).toEqual({
      forward: 1,
      right: 0,
      climb: 1,
      yaw: 1,
      gimbal: -1,
    });
    expect(gamepadSticks(pad([0, 0, 0, 0]))).toEqual(NEUTRAL_STICKS);
  });

  it("fires an action once per button press", () => {
    const held = new Set<number>();
    expect(gamepadActions(pad([], { 0: 1 }), held)).toEqual(["photo"]);
    expect(gamepadActions(pad([], { 0: 1 }), held)).toEqual([]);
    expect(gamepadActions(pad([]), held)).toEqual([]);
    expect(gamepadActions(pad([], { 0: 1, 1: 1 }), held)).toEqual(["photo", "land"]);
  });

  it("can be used together with the keyboard", () => {
    const keys = keyboardSticks(new Set(["KeyW"]));
    const analog = { ...NEUTRAL_STICKS, forward: 0.3, yaw: 0.4 };
    expect(mergeSticks(keys, analog)).toEqual({ ...NEUTRAL_STICKS, forward: 1, yaw: 0.4 });
  });
});
