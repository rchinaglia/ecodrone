import { describe, expect, it } from "vitest";
import {
  createSim,
  DEFAULT_CAMERA_SPEC as SPEC,
  DEFAULT_SCENARIO,
  detectionProbability,
  findViewpoint,
  footprint,
  imageToGround,
  PANTANAL_MAP,
  projectToImage,
  Rng,
  senseAnimals,
  sizeInPixels,
  verticalFovDeg,
  viewpointDistance,
  type AnimalSnapshot,
  type CameraPose,
} from "../src/index.js";

const pose = (over: Partial<CameraPose> = {}): CameraPose => ({
  position: { x: 1500, y: 700 },
  altitude: 50,
  heading: 0,
  pitch: -90,
  ...over,
});
/** Half of the ground width seen from 50 m looking straight down: 50 * tan(35°). */
const HALF_WIDTH = 50 * Math.tan((35 * Math.PI) / 180);
const HALF_HEIGHT = (HALF_WIDTH * 1080) / 1920;

describe("camera geometry", () => {
  it("looking down, the footprint is a rectangle centered under the drone, ahead is up", () => {
    const [topLeft, topRight, bottomRight] = footprint(SPEC, pose());
    expect(topLeft?.x).toBeCloseTo(1500 - HALF_WIDTH);
    expect(topLeft?.y).toBeCloseTo(700 + HALF_HEIGHT);
    expect(topRight?.x).toBeCloseTo(1500 + HALF_WIDTH);
    expect(bottomRight?.y).toBeCloseTo(700 - HALF_HEIGHT);
  });

  it("turning east puts the east at the top of the image", () => {
    const image = projectToImage(SPEC, pose({ heading: 90 }), { x: 1510, y: 700 });
    expect(image?.u).toBeCloseTo(0.5);
    expect(image?.v).toBeLessThan(0.5);
  });

  it("the center of a tilted image is where the optical axis hits the ground", () => {
    // 45° down from 50 m: the axis reaches the ground 50 m ahead.
    const image = projectToImage(SPEC, pose({ pitch: -45 }), { x: 1500, y: 750 });
    expect(image?.u).toBeCloseTo(0.5);
    expect(image?.v).toBeCloseTo(0.5);
  });

  it("projection and back-projection are inverses", () => {
    const tilted = pose({ heading: 217, pitch: -38 });
    for (const point of [
      { u: 0.1, v: 0.9 },
      { u: 0.8, v: 0.4 },
    ]) {
      const ground = imageToGround(SPEC, tilted, point);
      if (ground === undefined) throw new Error("expected ground");
      const back = projectToImage(SPEC, tilted, ground);
      expect(back?.u).toBeCloseTo(point.u);
      expect(back?.v).toBeCloseTo(point.v);
    }
  });

  it("does not see behind itself, and sees sky above the horizon", () => {
    const level = pose({ pitch: 0 });
    expect(projectToImage(SPEC, level, { x: 1500, y: 600 })).toBeUndefined();
    expect(imageToGround(SPEC, level, { u: 0.5, v: 0.2 })).toBeUndefined();
    // Every corner of the footprint stays finite and within range.
    for (const p of footprint(SPEC, level)) {
      expect(Math.hypot(p.x - 1500, p.y - 700)).toBeLessThanOrEqual(SPEC.maxRange + 1e-6);
    }
  });

  it("derives the vertical field of view from the aspect ratio", () => {
    expect(verticalFovDeg(SPEC)).toBeCloseTo(43, 0);
  });
});

describe("detection probability", () => {
  it("falls with distance and under vegetation, and is zero out of range", () => {
    const p = (slant: number, terrain: "grassland" | "forest" = "grassland") =>
      detectionProbability(SPEC, "capybara", slant, terrain);
    expect(p(40)).toBe(0.95);
    expect(p(100)).toBeLessThan(p(80));
    expect(p(80)).toBeLessThan(p(40));
    expect(p(40, "forest")).toBe(0.35);
    expect(p(301)).toBe(0);
  });

  it("uses the apparent size in pixels", () => {
    // focal length = 960 / tan(35°) = 1371 px; 2 m at 100 m.
    expect(sizeInPixels(SPEC, 2, 100)).toBeCloseTo(27.4, 1);
  });
});

describe("sensor", () => {
  const capybara: AnimalSnapshot = {
    id: "capybara-B-1",
    species: "capybara",
    sector: "B",
    position: { x: 1100, y: 900 }, // grassland
    heading: 0,
  };
  const above = pose({ position: { x: 1100, y: 900 }, altitude: 40 });
  const shoot = (count: number, animals = [capybara]) =>
    Array.from({ length: count }, (_, i) =>
      senseAnimals(SPEC, PANTANAL_MAP, above, animals, { pose: above, rng: new Rng(i) }),
    );

  it("detects at about the modeled rate over many photos", () => {
    const hits = shoot(4000).filter((r) => r.truth.sources.includes(capybara.id)).length;
    expect(hits / 4000).toBeGreaterThan(0.93);
    expect(hits / 4000).toBeLessThan(0.97);
  });

  it("sometimes reports an animal that does not exist", () => {
    const wrong = shoot(4000, []).filter((r) => r.detections.length > 0);
    expect(wrong.length / 4000).toBeGreaterThan(0.045);
    expect(wrong.length / 4000).toBeLessThan(0.075);
    expect(wrong.every((r) => r.truth.sources[0] === null)).toBe(true);
  });

  it("estimates the ground position with a small error", () => {
    for (const { detections, truth } of shoot(200)) {
      const i = truth.sources.indexOf(capybara.id);
      const ground = detections[i]?.ground;
      if (ground === undefined) continue;
      expect(Math.abs(ground.x - 1100)).toBeLessThanOrEqual(0.8);
      expect(Math.abs(ground.y - 900)).toBeLessThanOrEqual(0.8);
    }
  });

  it("ignores animals outside the frame", () => {
    const away = { ...capybara, position: { x: 1300, y: 900 } };
    expect(shoot(50, [away]).every((r) => r.truth.inFrame.length === 0)).toBe(true);
  });
});

describe("photos from the same viewpoint", () => {
  const hover = (seed: number) => {
    const sim = createSim(DEFAULT_SCENARIO, seed);
    const flyTo = (x: number, y: number) => {
      sim.drone.goTo({ x, y });
      sim.runUntilIdle(300);
    };
    /** Photograph `times` times, and return the ids of the animals detected so far. */
    const found = new Set<string>();
    const shoot = (times = 1) => {
      for (let i = 0; i < times; i++) sim.takePhoto();
      for (const entry of sim.trace().entries) {
        if (entry.type !== "photo") continue;
        for (const id of entry.truth.sources) if (id !== null) found.add(id);
      }
      return found.size;
    };
    sim.drone.takeOff(100);
    sim.runUntilIdle(60);
    flyTo(1500, 700);
    return { sim, flyTo, shoot };
  };
  const seeds = [1, 2, 3, 4, 5];

  it("repeat the same detections, right or wrong", () => {
    for (const seed of seeds) {
      const { sim, shoot } = hover(seed);
      shoot(20);
      const [first, ...rest] = sim.photos();
      for (const { detections } of rest) expect(detections).toEqual(first?.detections);
    }
  });

  it("find nothing new by insisting, unlike photos from another place", () => {
    let insisting = 0;
    let moving = 0;
    for (const seed of seeds) {
      const { flyTo, shoot } = hover(seed);
      const once = shoot();
      expect(shoot(20)).toBe(once);
      insisting += once;
      flyTo(1540, 700);
      moving += shoot();
    }
    expect(moving).toBeGreaterThan(insisting);
  });

  it("do not stretch one viewpoint forever with many short moves", () => {
    const at = (x: number) => ({ pose: pose({ position: { x, y: 700 } }), rng: new Rng(x) });
    const [first, second] = [at(1500), at(1540)];
    expect(findViewpoint([first], at(1520).pose)).toBe(first);
    expect(findViewpoint([first], second.pose)).toBeUndefined();
    expect(findViewpoint([first, second], at(1524).pose)).toBe(second); // the nearest one
  });

  it("depend on where the camera is, not on where it points", () => {
    const here = pose();
    expect(viewpointDistance(here, pose({ heading: 180, pitch: -20 }))).toBe(0);
    expect(viewpointDistance(here, pose({ altitude: 90 }))).toBe(40);
  });
});

describe("drone heading, gimbal and photos", () => {
  const flying = (seed = 1) => {
    const sim = createSim(DEFAULT_SCENARIO, seed);
    sim.drone.takeOff(40);
    sim.runUntilIdle(60);
    return sim;
  };

  it("turns the nose toward the target of a goTo", () => {
    const { drone } = flying();
    drone.goTo({ x: 1500, y: 150 });
    for (let i = 0; i < 25; i++) drone.step(0.05); // 90° at 90°/s takes 1 s
    expect(drone.snapshot().heading).toBe(90);
  });

  it("turns the short way across north", () => {
    const { drone } = flying();
    drone.setHeading(-20);
    drone.step(0.05);
    expect(drone.snapshot().heading).toBeCloseTo(355.5);
    for (let i = 0; i < 10; i++) drone.step(0.05);
    expect(drone.snapshot().heading).toBe(340);
  });

  it("tilts the gimbal within its limits only", () => {
    const { drone } = flying();
    expect(drone.setGimbal(-30)).toEqual({ ok: true });
    for (let i = 0; i < 20; i++) drone.step(0.05); // 60° at 60°/s takes 1 s
    expect(drone.snapshot().gimbalPitch).toBe(-30);
    expect(drone.setGimbal(10)).toMatchObject({ ok: false, code: "INVALID_ARGUMENT" });
    expect(drone.setGimbal(-91)).toMatchObject({ ok: false, code: "INVALID_ARGUMENT" });
    expect(drone.setHeading(Number.NaN)).toMatchObject({ ok: false, code: "INVALID_ARGUMENT" });
  });

  it("numbers photos, records them with their truth, and hides the truth from callers", () => {
    const sim = flying();
    const result = sim.takePhoto();
    sim.takePhoto();
    if (!result.ok) throw new Error(result.message);
    expect(result.photo).toMatchObject({ id: "photo-1", sector: "B" });
    expect(sim.photos().map((p) => p.id)).toEqual(["photo-1", "photo-2"]);
    expect(JSON.stringify(sim.photos())).not.toMatch(/truth|sources|inFrame|capybara-/);
    const entries = sim.trace().entries.filter((e) => e.type === "photo");
    expect(entries).toHaveLength(2);
    expect(entries[0]?.photo).toEqual(result.photo);
    expect(entries[0]?.truth.sources).toHaveLength(result.photo.detections.length);
  });

  it("cannot take photos on the ground", () => {
    expect(createSim(DEFAULT_SCENARIO, 1).takePhoto()).toMatchObject({ code: "INVALID_STATE" });
  });
});
