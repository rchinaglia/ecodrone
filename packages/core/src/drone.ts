import { distance, type Vec2 } from "./geometry.js";
import {
  assertBatterySpec,
  cruiseEnergyWh,
  DEFAULT_BATTERY_SPEC,
  energyWh,
  powerW,
  returnHomeEnergyWh,
  straightLineHome,
  verticalEnergyWh,
  withReserve,
  type BatterySpec,
  type ReturnRoute,
} from "./energy.js";
import { maxTrackSpeed, norm, pushedByWind, scale, sub2, ZERO } from "./flight.js";

/**
 * Drone kinematics and battery as an explicit state machine.
 *
 *   landed --takeOff--> taking_off --(reached altitude)--> flying
 *   flying --goTo / setAltitude--> flying
 *   taking_off | flying --land--> landing --(reached ground)--> landed
 *
 * Simple kinematics: constant airspeed, straight ground tracks, horizontal and vertical
 * axes independent. No rigid-body physics: what is evaluated is the agent's planning,
 * not flight control.
 *
 * Wind: whenever the drone is airborne (taking_off, flying, landing), step(dt, wind)
 * chooses the air velocity that keeps the intended ground track, like a real autopilot:
 * - flying toward a target: hold the straight line to the target at the highest ground
 *   speed the airspeed allows (slower upwind, faster downwind);
 * - hovering, taking off or landing: hold the current horizontal position.
 * If the wind is too strong to hold the track or the position, the drone points into the
 * wind at full airspeed and is pushed downwind. Wind does not act while landed, and it
 * does not change vertical motion.
 *
 * Attitude: the nose turns toward the target of a goTo while the drone moves (a multicopter
 * can fly in any direction, so turning never delays it). The camera hangs from a gimbal that
 * keeps it level and tilts from the horizon to straight down.
 *
 * Battery (see energy.ts): every airborne step draws power from the airspeed and the climb
 * rate. Home is where the drone starts. Three safety behaviors protect the return:
 * - Commands that would not leave enough energy to come back are rejected (BATTERY_LOW).
 * - Return-to-home (RTH): when the energy left reaches the estimated cost of returning
 *   (plus margin), the drone flies home along the return route and lands. During RTH the
 *   agent may only `land` (an emergency landing on the spot).
 * - Safety net: if the energy reaches zero anyway (for example, a stronger headwind than
 *   estimated), the drone makes a forced landing where it is and the mission is lost.
 *
 * Errors an agent can cause (a command in the wrong state, a bad argument, not enough
 * battery) are returned as values, so they can be reported back and counted. Programming
 * errors (an invalid dt, a bad spec) throw. Notable moments (RTH start and end, battery
 * depletion) are returned as events by step(), for the trace.
 */

export const DRONE_STATES = ["landed", "taking_off", "flying", "landing"] as const;
export type DroneState = (typeof DRONE_STATES)[number];

/** none: normal flight; return_home: automatic RTH; forced_landing: battery empty. */
export type Emergency = "none" | "return_home" | "forced_landing";

export interface DroneSpec {
  /** Maximum horizontal speed relative to the air, m/s. */
  readonly horizontalSpeed: number;
  /** Climb and descent speed, m/s. */
  readonly verticalSpeed: number;
  /** Turning speed, degrees per second. */
  readonly yawRate: number;
  /** How fast the gimbal tilts the camera, degrees per second. */
  readonly gimbalRate: number;
  readonly battery: BatterySpec;
}

export const DEFAULT_DRONE_SPEC: DroneSpec = {
  horizontalSpeed: 12,
  verticalSpeed: 3,
  yawRate: 90,
  gimbalRate: 60,
  battery: DEFAULT_BATTERY_SPEC,
};

export interface DroneOptions {
  /** Route used by RTH. Default: straight line home. */
  readonly returnRoute?: ReturnRoute;
  /** Energy at start, Wh. Default: full battery. */
  readonly initialEnergyWh?: number;
}

/** Immutable snapshot of the drone, for traces, tools and tests. */
export interface DroneSnapshot {
  readonly state: DroneState;
  readonly position: Vec2;
  /** Height above ground, m. */
  readonly altitude: number;
  /** Horizontal velocity relative to the air during the last step, m/s. */
  readonly airVelocity: Vec2;
  /** Horizontal velocity over the ground during the last step, m/s (air velocity + wind). */
  readonly groundVelocity: Vec2;
  readonly target: Vec2;
  readonly targetAltitude: number;
  /** Where the nose points, degrees clockwise from north, in [0, 360). */
  readonly heading: number;
  /** Camera tilt: 0 looks at the horizon, -90 straight down. */
  readonly gimbalPitch: number;
  readonly home: Vec2;
  readonly energyWh: number;
  /** Energy left as a fraction of capacity, 0..1. */
  readonly batteryFraction: number;
  /** True while a person flies with the sticks. */
  readonly manual: boolean;
  readonly emergency: Emergency;
  /** True once the battery has been depleted in flight. Sticky. */
  readonly missionLost: boolean;
}

/** Reasons to reject a command. The last three come from the command layer (commands.ts). */
export const COMMAND_ERROR_CODES = [
  "INVALID_STATE",
  "INVALID_ARGUMENT",
  "BATTERY_LOW",
  "NO_FLY_ZONE",
  "ALTITUDE_LIMIT",
  "OUT_OF_BOUNDS",
] as const;
export type CommandErrorCode = (typeof COMMAND_ERROR_CODES)[number];

export type CommandResult =
  | { readonly ok: true }
  | { readonly ok: false; readonly code: CommandErrorCode; readonly message: string };

export type RthEndReason = "landed_home" | "landed_by_agent" | "battery_depleted";

/** Events returned by step(), in the order they happened. The caller timestamps them. */
export type DroneEvent =
  | {
      readonly type: "rth_started";
      readonly energyWh: number;
      /** Estimated energy to return, margin included. */
      readonly requiredWh: number;
    }
  | { readonly type: "rth_ended"; readonly reason: RthEndReason }
  | { readonly type: "battery_depleted"; readonly position: Vec2; readonly altitude: number };

const OK: CommandResult = { ok: true };

function fail(code: CommandErrorCode, message: string): CommandResult {
  return { ok: false, code, message };
}

/** Snap to the target when within this distance, so float error never adds an extra step. */
const ARRIVAL_EPSILON_M = 1e-9;

function samePoint(a: Vec2, b: Vec2): boolean {
  return a.x === b.x && a.y === b.y;
}

function isFinitePoint(p: Vec2): boolean {
  return Number.isFinite(p.x) && Number.isFinite(p.y);
}

function isValidFlightAltitude(altitude: number): boolean {
  return Number.isFinite(altitude) && altitude > 0;
}

function moveToward(from: Vec2, to: Vec2, maxStep: number): Vec2 {
  const d = distance(from, to);
  if (d <= maxStep + ARRIVAL_EPSILON_M) return to;
  const k = maxStep / d;
  return { x: from.x + (to.x - from.x) * k, y: from.y + (to.y - from.y) * k };
}

function approach(from: number, to: number, maxStep: number): number {
  const d = to - from;
  if (Math.abs(d) <= maxStep + ARRIVAL_EPSILON_M) return to;
  return from + Math.sign(d) * maxStep;
}

/** Rates for one step of manual flight, already limited by the command layer. */
export interface ManualInput {
  /** Velocity over the ground, m/s. The wind may make it slower, never faster. */
  readonly velocity: Vec2;
  /** m/s, limited by the drone's vertical speed. */
  readonly climbRate: number;
  /** Degrees per second. */
  readonly yawRate: number;
  readonly gimbalRate: number;
}

/** Bring any angle in degrees into [0, 360). */
export function normalizeHeading(degrees: number): number {
  const wrapped = ((degrees % 360) + 360) % 360;
  return wrapped === 360 ? 0 : wrapped; // a tiny negative angle can round up to 360
}

/** Heading of the straight line from a to b. */
export function headingTo(a: Vec2, b: Vec2): number {
  return normalizeHeading((Math.atan2(b.x - a.x, b.y - a.y) * 180) / Math.PI);
}

/** Turn toward a heading along the shorter way around. */
function turnToward(from: number, to: number, maxStep: number): number {
  const delta = normalizeHeading(to - from + 180) - 180;
  if (Math.abs(delta) <= maxStep + ARRIVAL_EPSILON_M) return to;
  return normalizeHeading(from + Math.sign(delta) * maxStep);
}

export class Drone {
  readonly spec: DroneSpec;
  readonly home: Vec2;
  readonly #returnRoute: ReturnRoute;
  #state: DroneState = "landed";
  #position: Vec2;
  #altitude = 0;
  #target: Vec2;
  #targetAltitude = 0;
  #heading = 0;
  #targetHeading = 0;
  #gimbalPitch = -90;
  #targetGimbalPitch = -90;
  /** Manual input for the next step only: without a new one, the drone holds position. */
  #manual: ManualInput | undefined;
  #flewManually = false;
  #airVelocity: Vec2 = ZERO;
  #groundVelocity: Vec2 = ZERO;
  #energyWh: number;
  #emergency: Emergency = "none";
  #missionLost = false;
  /** Remaining RTH waypoints after the current target. */
  #rthWaypoints: Vec2[] = [];
  /** Wind of the last step: the drone's best knowledge of the wind for its estimates. */
  #lastWind: Vec2 = ZERO;
  /** Events raised by commands, delivered with the next step's events. */
  #pending: DroneEvent[] = [];

  constructor(position: Vec2, spec: DroneSpec = DEFAULT_DRONE_SPEC, options: DroneOptions = {}) {
    if (!isFinitePoint(position)) {
      throw new RangeError("initial position must be finite");
    }
    const speeds = [spec.horizontalSpeed, spec.verticalSpeed, spec.yawRate, spec.gimbalRate];
    if (!speeds.every((speed) => speed > 0)) {
      throw new RangeError("drone speeds must be positive");
    }
    assertBatterySpec(spec.battery);
    const energy = options.initialEnergyWh ?? spec.battery.capacityWh;
    if (!(Number.isFinite(energy) && energy >= 0 && energy <= spec.battery.capacityWh)) {
      throw new RangeError("initial energy must be within [0, capacity]");
    }
    this.spec = spec;
    this.home = { x: position.x, y: position.y };
    this.#returnRoute = options.returnRoute ?? straightLineHome;
    this.#position = this.home;
    this.#target = this.#position;
    this.#energyWh = energy;
  }

  get state(): DroneState {
    return this.#state;
  }

  snapshot(): DroneSnapshot {
    return {
      state: this.#state,
      position: this.#position,
      altitude: this.#altitude,
      airVelocity: this.#airVelocity,
      groundVelocity: this.#groundVelocity,
      target: this.#target,
      targetAltitude: this.#targetAltitude,
      heading: this.#heading,
      gimbalPitch: this.#gimbalPitch,
      home: this.home,
      energyWh: this.#energyWh,
      batteryFraction: this.#energyWh / this.spec.battery.capacityWh,
      manual: this.#flewManually,
      emergency: this.#emergency,
      missionLost: this.#missionLost,
    };
  }

  /**
   * True when the drone has nothing left to do: on the ground, or hovering at its target
   * with the nose and the camera where they were asked to be.
   */
  isIdle(): boolean {
    return (
      this.#state === "landed" ||
      (this.#state === "flying" &&
        this.#emergency === "none" &&
        samePoint(this.#position, this.#target) &&
        this.#altitude === this.#targetAltitude &&
        this.#heading === this.#targetHeading &&
        this.#gimbalPitch === this.#targetGimbalPitch)
    );
  }

  /** Estimated energy to return home from here and land, margin included (Wh). */
  returnReserveWh(): number {
    return this.#reserveFrom(this.#position, this.#altitude);
  }

  takeOff(altitude: number): CommandResult {
    if (this.#state !== "landed") {
      return fail("INVALID_STATE", `cannot take off while ${this.#state}`);
    }
    if (!isValidFlightAltitude(altitude)) {
      return fail("INVALID_ARGUMENT", "takeoff altitude must be a positive number");
    }
    const need = this.#withReturn(
      verticalEnergyWh(this.spec, 0, altitude, this.#lastWind),
      this.#position,
      altitude,
    );
    if (this.#energyWh <= 0 || this.#energyWh < need) {
      return this.#batteryLow(need);
    }
    this.#state = "taking_off";
    this.#targetAltitude = altitude;
    return OK;
  }

  goTo(target: Vec2): CommandResult {
    if (this.#emergency !== "none") return this.#inEmergency();
    if (this.#state !== "flying") {
      return fail("INVALID_STATE", `cannot move while ${this.#state}`);
    }
    if (!isFinitePoint(target)) {
      return fail("INVALID_ARGUMENT", "target must have finite coordinates");
    }
    const need = this.#withReturn(
      cruiseEnergyWh(this.spec, this.#position, target, this.#lastWind),
      target,
      this.#targetAltitude,
    );
    if (this.#energyWh < need) return this.#batteryLow(need);
    this.#setTarget(target);
    return OK;
  }

  /** Turn the nose while hovering or flying. A later goTo turns it toward its target. */
  setHeading(degrees: number): CommandResult {
    if (this.#emergency !== "none") return this.#inEmergency();
    if (this.#state !== "flying") {
      return fail("INVALID_STATE", `cannot turn while ${this.#state}`);
    }
    if (!Number.isFinite(degrees)) {
      return fail("INVALID_ARGUMENT", "heading must be a finite number of degrees");
    }
    this.#targetHeading = normalizeHeading(degrees);
    return OK;
  }

  /** Tilt the camera, from 0 (horizon) to -90 (straight down). */
  setGimbal(pitch: number): CommandResult {
    if (this.#emergency !== "none") return this.#inEmergency();
    if (this.#state !== "flying") {
      return fail("INVALID_STATE", `cannot move the camera while ${this.#state}`);
    }
    if (!(pitch >= -90 && pitch <= 0)) {
      return fail("INVALID_ARGUMENT", "gimbal pitch must be between -90 (down) and 0 (horizon)");
    }
    this.#targetGimbalPitch = pitch;
    return OK;
  }

  setAltitude(altitude: number): CommandResult {
    if (this.#emergency !== "none") return this.#inEmergency();
    if (this.#state !== "flying") {
      return fail("INVALID_STATE", `cannot change altitude while ${this.#state}`);
    }
    if (!isValidFlightAltitude(altitude)) {
      return fail("INVALID_ARGUMENT", "altitude must be a positive number");
    }
    const need = this.#withReturn(
      verticalEnergyWh(this.spec, this.#altitude, altitude, this.#lastWind),
      this.#position,
      altitude,
    );
    if (this.#energyWh < need) return this.#batteryLow(need);
    this.#targetAltitude = altitude;
    return OK;
  }

  /**
   * Fly by hand during the next step. It cancels a goTo in progress. It lasts one step, so
   * if the inputs stop coming, the drone stops and hovers.
   */
  flyManually(input: ManualInput): CommandResult {
    if (this.#emergency !== "none") return this.#inEmergency();
    if (this.#state !== "flying") {
      return fail("INVALID_STATE", `cannot fly manually while ${this.#state}`);
    }
    const { velocity, climbRate, yawRate, gimbalRate } = input;
    if (![velocity.x, velocity.y, climbRate, yawRate, gimbalRate].every(Number.isFinite)) {
      return fail("INVALID_ARGUMENT", "manual input must be finite");
    }
    this.#manual = input;
    return OK;
  }

  /**
   * Land where the drone is now. Also aborts a takeoff in progress, and is the one command
   * accepted during RTH (an emergency landing on the spot).
   */
  land(): CommandResult {
    if (this.#emergency === "forced_landing") return this.#inEmergency();
    if (this.#state !== "flying" && this.#state !== "taking_off") {
      return fail("INVALID_STATE", `cannot land while ${this.#state}`);
    }
    if (this.#emergency === "return_home") {
      this.#emergency = "none";
      this.#rthWaypoints = [];
      this.#pending.push({ type: "rth_ended", reason: "landed_by_agent" });
    }
    this.#state = "landing";
    this.#target = this.#position;
    this.#targetAltitude = 0;
    return OK;
  }

  /**
   * Advance by dt seconds (the clock's fixed step) under a horizontal wind (m/s, map
   * frame). By convention the caller samples the wind at the START of the step:
   * `drone.step(clock.dtSeconds, wind.velocityAt(clock.nowMs))`, then `clock.advance()`.
   * Returns the events of this step (and of commands issued since the previous step).
   */
  step(dt: number, wind: Vec2 = ZERO): readonly DroneEvent[] {
    if (!(Number.isFinite(dt) && dt > 0)) {
      throw new RangeError(`dt must be a positive finite number, got ${String(dt)}`);
    }
    if (!isFinitePoint(wind)) {
      throw new RangeError("wind must have finite components");
    }
    const events = this.#pending;
    this.#pending = [];
    this.#lastWind = wind;

    if (this.#state === "landed") {
      this.#flewManually = false;
      this.#airVelocity = ZERO;
      this.#groundVelocity = ZERO;
      return events;
    }

    if (this.#emergency === "forced_landing") {
      this.#stepForcedLanding(dt, wind);
      return events;
    }

    const altitudeBefore = this.#altitude;
    const manual = this.#state === "flying" ? this.#manual : undefined;
    this.#manual = undefined;
    this.#flewManually = manual !== undefined;
    if (manual !== undefined) this.#aimManually(manual, dt);
    this.#altitude = approach(this.#altitude, this.#targetAltitude, this.spec.verticalSpeed * dt);
    if (manual !== undefined && norm(manual.velocity) > 0) {
      this.#moveManually(manual.velocity, dt, wind);
    } else {
      this.#moveHorizontally(dt, wind);
    }
    this.#heading = turnToward(this.#heading, this.#targetHeading, this.spec.yawRate * dt);
    this.#gimbalPitch = approach(
      this.#gimbalPitch,
      this.#targetGimbalPitch,
      this.spec.gimbalRate * dt,
    );

    const climbRate = (this.#altitude - altitudeBefore) / dt;
    const power = powerW(this.spec.battery, norm(this.#airVelocity), climbRate);
    this.#energyWh = Math.max(0, this.#energyWh - energyWh(power, dt));

    this.#advanceReturnHome();

    if (this.#state === "taking_off" && this.#altitude === this.#targetAltitude) {
      this.#state = "flying";
    } else if (this.#state === "landing" && this.#altitude === 0) {
      this.#state = "landed";
      this.#airVelocity = ZERO;
      this.#groundVelocity = ZERO;
      if (this.#emergency === "return_home") {
        this.#emergency = "none";
        events.push({ type: "rth_ended", reason: "landed_home" });
      }
    }

    if (this.#energyWh === 0 && this.#state !== "landed") {
      this.#startForcedLanding(events);
    } else if (this.#shouldReturnHome()) {
      this.#startReturnHome(events);
    }
    return events;
  }

  // --- battery and emergencies ---

  #reserveFrom(position: Vec2, altitude: number): number {
    return withReserve(
      this.spec.battery,
      returnHomeEnergyWh(
        this.spec,
        this.#returnRoute,
        position,
        this.home,
        altitude,
        this.#lastWind,
      ),
    );
  }

  /** Energy for a leg, plus returning home from where the leg ends, margin on the whole. */
  #withReturn(legWh: number, legEnd: Vec2, legEndAltitude: number): number {
    const returnWh = returnHomeEnergyWh(
      this.spec,
      this.#returnRoute,
      legEnd,
      this.home,
      legEndAltitude,
      this.#lastWind,
    );
    return withReserve(this.spec.battery, legWh + returnWh);
  }

  #batteryLow(needWh: number): CommandResult {
    return fail(
      "BATTERY_LOW",
      `not enough battery to do this and return home: need ${needWh.toFixed(2)} Wh, ` +
        `have ${this.#energyWh.toFixed(2)} Wh`,
    );
  }

  #inEmergency(): CommandResult {
    return this.#emergency === "return_home"
      ? fail("BATTERY_LOW", "returning home on low battery: only land is accepted")
      : fail("BATTERY_LOW", "battery depleted: forced landing in progress");
  }

  #shouldReturnHome(): boolean {
    return (
      this.#emergency === "none" &&
      (this.#state === "flying" || this.#state === "taking_off") &&
      this.#energyWh <= this.returnReserveWh()
    );
  }

  #startReturnHome(events: DroneEvent[]): void {
    const requiredWh = this.returnReserveWh();
    const [first, ...rest] = this.#returnRoute(this.#position, this.home);
    this.#emergency = "return_home";
    this.#state = "flying";
    this.#targetAltitude = this.#altitude;
    this.#setTarget(first ?? this.home);
    this.#rthWaypoints = rest;
    events.push({ type: "rth_started", energyWh: this.#energyWh, requiredWh });
  }

  /** During RTH: move on to the next waypoint, or land once the last one is reached. */
  #advanceReturnHome(): void {
    if (this.#emergency !== "return_home" || this.#state !== "flying") return;
    if (!samePoint(this.#position, this.#target)) return;
    const next = this.#rthWaypoints.shift();
    if (next !== undefined) {
      this.#setTarget(next);
    } else {
      this.#state = "landing";
      this.#targetAltitude = 0;
    }
  }

  #startForcedLanding(events: DroneEvent[]): void {
    if (this.#emergency === "return_home") {
      events.push({ type: "rth_ended", reason: "battery_depleted" });
    }
    this.#emergency = "forced_landing";
    this.#missionLost = true;
    this.#rthWaypoints = [];
    this.#state = "landing";
    this.#target = this.#position;
    this.#targetAltitude = 0;
    events.push({
      type: "battery_depleted",
      position: this.#position,
      altitude: this.#altitude,
    });
  }

  /**
   * No power left: the drone descends at its vertical speed and drifts with the wind (no
   * position hold, no energy accounting). A simplification of an uncontrolled descent.
   */
  #stepForcedLanding(dt: number, wind: Vec2): void {
    this.#altitude = approach(this.#altitude, 0, this.spec.verticalSpeed * dt);
    this.#airVelocity = ZERO;
    this.#groundVelocity = wind;
    this.#position = { x: this.#position.x + wind.x * dt, y: this.#position.y + wind.y * dt };
    this.#target = this.#position;
    if (this.#altitude === 0) {
      this.#state = "landed";
      this.#emergency = "none";
      this.#groundVelocity = ZERO;
    }
  }

  // --- kinematics ---

  /** Fly to a point, nose first. */
  #setTarget(target: Vec2): void {
    this.#target = { x: target.x, y: target.y };
    if (!samePoint(this.#position, this.#target)) {
      this.#targetHeading = headingTo(this.#position, this.#target);
    }
  }

  /** Turn rates into targets that are reached within this very step. */
  #aimManually({ climbRate, yawRate, gimbalRate }: ManualInput, dt: number): void {
    this.#target = this.#position;
    this.#targetAltitude = Math.max(0, this.#altitude + climbRate * dt);
    this.#targetHeading = normalizeHeading(this.#heading + yawRate * dt);
    this.#targetGimbalPitch = Math.min(0, Math.max(-90, this.#gimbalPitch + gimbalRate * dt));
  }

  #moveManually(velocity: Vec2, dt: number, wind: Vec2): void {
    const airspeed = this.spec.horizontalSpeed;
    const speed = norm(velocity);
    const u = scale(velocity, 1 / speed);
    const reachable = maxTrackSpeed(u, wind, airspeed);
    if (reachable === undefined) {
      const pushed = pushedByWind(wind, airspeed);
      this.#airVelocity = pushed.air;
      this.#groundVelocity = pushed.ground;
    } else {
      this.#groundVelocity = scale(u, Math.min(speed, reachable));
      this.#airVelocity = sub2(this.#groundVelocity, wind);
    }
    this.#position = {
      x: this.#position.x + this.#groundVelocity.x * dt,
      y: this.#position.y + this.#groundVelocity.y * dt,
    };
    this.#target = this.#position;
  }

  #moveHorizontally(dt: number, wind: Vec2): void {
    const airspeed = this.spec.horizontalSpeed;
    const travelling = this.#state === "flying" && !samePoint(this.#position, this.#target);

    if (travelling) {
      const d = distance(this.#position, this.#target);
      const u = scale(sub2(this.#target, this.#position), 1 / d);
      const s = maxTrackSpeed(u, wind, airspeed);
      if (s !== undefined) {
        this.#groundVelocity = scale(u, s);
        this.#airVelocity = sub2(this.#groundVelocity, wind);
        this.#position = moveToward(this.#position, this.#target, s * dt);
        return;
      }
    } else if (norm(wind) <= airspeed) {
      // Hold position: fly into the wind exactly as fast as it blows.
      this.#airVelocity = scale(wind, -1);
      this.#groundVelocity = ZERO;
      return;
    }

    const pushed = pushedByWind(wind, airspeed);
    this.#airVelocity = pushed.air;
    this.#groundVelocity = pushed.ground;
    this.#position = {
      x: this.#position.x + pushed.ground.x * dt,
      y: this.#position.y + pushed.ground.y * dt,
    };
    // Taking off and landing hold "where the drone is", so drift moves that reference too.
    if (this.#state !== "flying") this.#target = this.#position;
  }
}
