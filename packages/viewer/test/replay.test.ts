import { describe, expect, it } from "vitest";
import { headingToRotationY, toScene } from "../src/coords.js";
import { demoTrace } from "../src/demo.js";
import { indexAt, lerpAngle, Replay } from "../src/replay.js";

describe("scene coordinates", () => {
  it("maps east to +x, north to -z and altitude to +y", () => {
    expect(toScene({ x: 10, y: 20 }, 5).toArray()).toEqual([10, 5, -20]);
  });

  it("turns clockwise headings into three.js rotations", () => {
    expect(headingToRotationY(90)).toBeCloseTo(-Math.PI / 2);
  });
});

describe("interpolation helpers", () => {
  it("finds the last item at or before t", () => {
    const items = [0, 100, 200].map((t) => ({ t }));
    expect([-5, 0, 99, 100, 250].map((t) => indexAt(items, t))).toEqual([0, 0, 0, 1, 2]);
  });

  it("interpolates angles the short way around", () => {
    expect(lerpAngle(350, 10, 0.5)).toBeCloseTo(0);
    expect(lerpAngle(10, 350, 0.25)).toBeCloseTo(5);
    expect(lerpAngle(90, 180, 0.5)).toBeCloseTo(135);
  });
});

describe("Replay", () => {
  const trace = demoTrace();
  const replay = new Replay(trace);

  it("returns the recorded frame at a recorded instant", () => {
    const frame = replay.frames[500];
    if (frame === undefined) throw new Error("demo too short");
    expect(replay.at(frame.t).frame).toEqual(frame);
  });

  it("interpolates between two frames", () => {
    const [a, b] = replay.frames.slice(25, 27);
    if (a === undefined || b === undefined) throw new Error("demo too short");
    const middle = replay.at((a.t + b.t) / 2).frame;
    expect(middle.altitude).toBeCloseTo((a.altitude + b.altitude) / 2);
  });

  it("clamps outside the recorded time and knows every animal", () => {
    expect(replay.at(-1000).frame.x).toBe(replay.frames[0]?.x);
    expect(replay.at(1e9).frame.x).toBe(replay.frames.at(-1)?.x);
    expect(replay.at(0).animals).toHaveLength(trace.header.animals.length);
  });

  it("the demo flight comes back home and lands", () => {
    expect(replay.frames.at(-1)).toMatchObject({ state: "landed", x: 1000, y: 150 });
  });
});
