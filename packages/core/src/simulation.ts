import { createAnimals, type Animal, type AnimalSnapshot } from "./animals.js";
import {
  DEFAULT_CAMERA_SPEC,
  findViewpoint,
  footprint,
  senseAnimals,
  type CameraPose,
  type CameraSpec,
  type Photo,
  type PhotoTruth,
  type Viewpoint,
} from "./camera.js";
import { FixedClock } from "./clock.js";
import {
  DEFAULT_DRONE_SPEC,
  Drone,
  type CommandErrorCode,
  type CommandResult,
  type DroneEvent,
  type DroneState,
} from "./drone.js";
import type { Vec2 } from "./geometry.js";
import { noFlyZonesAt, sectorAt, type WorldMap } from "./map.js";
import { Rng } from "./rng.js";
import { returnRouteAvoidingZones } from "./route.js";
import { parseScenario, scenarioMap, type Scenario } from "./scenario.js";
import { round3, TRACE_FORMAT, type Trace, type TraceEntry, type TraceHeader } from "./trace.js";
import { Wind } from "./wind.js";

/** Sampling intervals of the trace, in simulation milliseconds. */
const FRAME_INTERVAL_MS = 200;
const ANIMALS_INTERVAL_MS = 2000;

export type PhotoResult =
  { readonly ok: true; readonly photo: Photo } | Extract<CommandResult, { ok: false }>;

/**
 * Things the simulation notices, on top of the drone's own events. Entering a no-fly zone
 * should be impossible through the command layer; wind stronger than the drone can do it.
 */
export type SimEvent = DroneEvent | { readonly type: "no_fly_zone_entered"; readonly zone: string };

/**
 * One running world: the only place that owns the clock and decides the order of a step.
 *
 * Order: sample the wind at the start of the step, move the drone, move the animals,
 * advance the clock, record. Everything recorded in a step carries the time at its end.
 */
export class Simulation {
  readonly seed: number;
  readonly scenario: Scenario;
  readonly map: WorldMap;
  /** Direct access skips the safety rules: agents and people must go through Commands. */
  readonly drone: Drone;
  readonly cameraSpec: CameraSpec = DEFAULT_CAMERA_SPEC;
  readonly #clock: FixedClock;
  readonly #wind: Wind;
  readonly #animals: readonly Animal[];
  readonly #header: TraceHeader;
  readonly #entries: TraceEntry[] = [];
  readonly #cameraRng: Rng;
  readonly #photos: { readonly photo: Photo; readonly truth: PhotoTruth }[] = [];
  readonly #viewpoints: Viewpoint[] = [];
  #lastState: DroneState | undefined;
  #zonesInside: readonly string[] = [];

  constructor(scenario: Scenario, seed: number) {
    const rng = new Rng(seed);
    this.seed = seed;
    this.scenario = scenario;
    this.map = scenarioMap(scenario);
    this.#clock = new FixedClock(scenario.stepMs);
    this.#wind = new Wind(scenario.wind, rng.derive("wind"));
    this.#cameraRng = rng.derive("camera");
    this.#animals = createAnimals(this.map, scenario.population, rng.derive("animals"));
    const { home, initialEnergyWh } = scenario.drone;
    this.drone = new Drone(home, DEFAULT_DRONE_SPEC, {
      returnRoute: returnRouteAvoidingZones(this.map),
      ...(initialEnergyWh === undefined ? {} : { initialEnergyWh }),
    });
    this.#header = {
      type: "header",
      format: TRACE_FORMAT,
      seed,
      scenario,
      animals: this.#animals.map(({ id, species, sector }) => ({ id, species, sector })),
    };
    this.#recordSamples();
  }

  get nowMs(): number {
    return this.#clock.nowMs;
  }

  /** Wind right now, m/s in the map frame. */
  get wind(): Vec2 {
    return this.#wind.velocityAt(this.#clock.nowMs);
  }

  /** Ground truth. For the viewer and the evals, never for the agent. */
  animals(): AnimalSnapshot[] {
    return this.#animals.map((animal) => animal.snapshot());
  }

  cameraPose(): CameraPose {
    const { position, altitude, heading, gimbalPitch } = this.drone.snapshot();
    return { position, altitude, heading, pitch: gimbalPitch };
  }

  /** Photos taken so far, without the truth about them. */
  photos(): readonly Photo[] {
    return this.#photos.map(({ photo }) => photo);
  }

  /**
   * Photograph what the camera sees now. Takes no simulation time, but a second photo from
   * the same viewpoint brings no new luck: seeing better costs a flight to another place.
   */
  takePhoto(): PhotoResult {
    const { state } = this.drone;
    if (state !== "flying") {
      return {
        ok: false,
        code: "INVALID_STATE",
        message: `cannot take a photo while ${state}`,
      };
    }
    const id = `photo-${String(this.#photos.length + 1)}`;
    const pose = this.cameraPose();
    const { detections, truth } = senseAnimals(
      this.cameraSpec,
      this.map,
      pose,
      this.animals(),
      this.#viewpointOf(pose),
    );
    const sector = sectorAt(this.map, pose.position)?.id;
    // Rounded like the trace, so the caller and the trace hold exactly the same photo.
    const photo = roundDeep({
      id,
      t: this.nowMs,
      ...(sector === undefined ? {} : { sector }),
      pose,
      footprint: footprint(this.cameraSpec, pose),
      detections,
    }) as Photo;
    this.#photos.push({ photo, truth });
    this.#entries.push({
      type: "photo",
      t: this.nowMs,
      photo: { ...photo, footprint: [...photo.footprint], detections: [...photo.detections] },
      truth: { inFrame: [...truth.inFrame], sources: [...truth.sources] },
    });
    return { ok: true, photo };
  }

  /** The viewpoint of a photo: a known one, or a new one with luck of its own. */
  #viewpointOf(pose: CameraPose): Viewpoint {
    const known = findViewpoint(this.#viewpoints, pose);
    if (known !== undefined) return known;
    const label = `viewpoint-${String(this.#viewpoints.length + 1)}`;
    const created = { pose, rng: this.#cameraRng.derive(label) };
    this.#viewpoints.push(created);
    return created;
  }

  /** Used by the command layer to log every attempt. */
  recordCommand(
    name: string,
    args: Readonly<Record<string, number | string>>,
    rejected?: CommandErrorCode,
  ): void {
    this.#entries.push({
      type: "command",
      t: this.nowMs,
      name,
      args: { ...args },
      ...(rejected === undefined ? {} : { rejected }),
    });
  }

  /** Advance one fixed step. Returns what happened in it. */
  step(): readonly SimEvent[] {
    const dt = this.#clock.dtSeconds;
    const events: SimEvent[] = [...this.drone.step(dt, this.wind)];
    const zones = noFlyZonesAt(this.map, this.drone.snapshot().position).map((zone) => zone.id);
    for (const zone of zones) {
      if (!this.#zonesInside.includes(zone)) events.push({ type: "no_fly_zone_entered", zone });
    }
    this.#zonesInside = zones;
    for (const animal of this.#animals) animal.step(dt);
    this.#clock.advance();
    for (const event of events) this.#recordEvent(event);
    this.#recordSamples();
    return events;
  }

  /** Step until the drone has nothing left to do. Returns false if maxSeconds ran out first. */
  runUntilIdle(maxSeconds: number): boolean {
    const deadline = this.nowMs + maxSeconds * 1000;
    while (!this.drone.isIdle()) {
      if (this.nowMs >= deadline) return false;
      this.step();
    }
    return true;
  }

  trace(): Trace {
    return { header: this.#header, entries: [...this.#entries] };
  }

  #recordEvent(event: SimEvent): void {
    const rounded = Object.fromEntries(
      Object.entries(event).map(([key, value]) => [key, roundDeep(value)]),
    );
    this.#entries.push({
      type: "event",
      t: this.nowMs,
      event: { ...rounded, type: event.type },
    });
  }

  #recordSamples(): void {
    const t = this.nowMs;
    const s = this.drone.snapshot();
    // A state change is always recorded, so the trace never misses, say, the touchdown.
    if (t % FRAME_INTERVAL_MS < this.scenario.stepMs || s.state !== this.#lastState) {
      this.#lastState = s.state;
      const wind = this.wind;
      this.#entries.push({
        type: "frame",
        t,
        state: s.state,
        x: round3(s.position.x),
        y: round3(s.position.y),
        altitude: round3(s.altitude),
        vx: round3(s.groundVelocity.x),
        vy: round3(s.groundVelocity.y),
        heading: round3(s.heading),
        gimbal: round3(s.gimbalPitch),
        energyWh: round3(s.energyWh),
        emergency: s.emergency,
        windX: round3(wind.x),
        windY: round3(wind.y),
      });
    }
    if (t % ANIMALS_INTERVAL_MS < this.scenario.stepMs) {
      this.#entries.push({
        type: "animals",
        t,
        poses: this.animals().map((a) => [
          round3(a.position.x),
          round3(a.position.y),
          Math.round(a.heading),
        ]),
      });
    }
  }
}

/** Round every number inside plain data. Infinity (an impossible estimate) becomes null. */
function roundDeep(value: unknown): unknown {
  if (typeof value === "number") return Number.isFinite(value) ? round3(value) : null;
  if (Array.isArray(value)) return value.map(roundDeep);
  if (typeof value === "object" && value !== null) {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, roundDeep(v)]));
  }
  return value;
}

/** Validate a scenario and create its simulation. Same scenario and seed, same mission. */
export function createSim(scenario: unknown, seed: number): Simulation {
  return new Simulation(parseScenario(scenario), seed);
}
