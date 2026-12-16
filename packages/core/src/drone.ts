import { distance, type Vec2 } from "./geometry.js";

/**
 * Drone kinematics as an explicit state machine.
 *
 *   landed --takeOff--> taking_off --(reached altitude)--> flying
 *   flying --goTo / setAltitude--> flying
 *   taking_off | flying --land--> landing --(reached ground)--> landed
 *
 * Simple kinematics: constant horizontal and vertical speeds, straight lines, the two
 * axes move independently. No rigid-body physics: what is evaluated is the agent's
 * planning, not flight control. Wind (step 6) and battery (step 7) plug in later.
 *
 * Errors an agent can cause (a command in the wrong state, a bad argument) are returned
 * as values, so they can be reported back and counted. Programming errors (an invalid
 * dt, a bad spec) throw.
 */

export const DRONE_STATES = ["landed", "taking_off", "flying", "landing"] as const;
export type DroneState = (typeof DRONE_STATES)[number];

export interface DroneSpec {
  /** Maximum horizontal speed relative to the air, m/s. */
  readonly horizontalSpeed: number;
  /** Climb and descent speed, m/s. */
  readonly verticalSpeed: number;
}

export const DEFAULT_DRONE_SPEC: DroneSpec = { horizontalSpeed: 12, verticalSpeed: 3 };

/** Immutable snapshot of the drone, for traces, tools and tests. */
export interface DroneSnapshot {
  readonly state: DroneState;
  readonly position: Vec2;
  /** Height above ground, m. */
  readonly altitude: number;
  readonly target: Vec2;
  readonly targetAltitude: number;
}

export type CommandErrorCode = "INVALID_STATE" | "INVALID_ARGUMENT";

export type CommandResult =
  | { readonly ok: true }
  | { readonly ok: false; readonly code: CommandErrorCode; readonly message: string };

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

export class Drone {
  readonly spec: DroneSpec;
  #state: DroneState = "landed";
  #position: Vec2;
  #altitude = 0;
  #target: Vec2;
  #targetAltitude = 0;

  constructor(position: Vec2, spec: DroneSpec = DEFAULT_DRONE_SPEC) {
    if (!isFinitePoint(position)) {
      throw new RangeError("initial position must be finite");
    }
    if (!(spec.horizontalSpeed > 0 && spec.verticalSpeed > 0)) {
      throw new RangeError("drone speeds must be positive");
    }
    this.spec = spec;
    this.#position = { x: position.x, y: position.y };
    this.#target = this.#position;
  }

  get state(): DroneState {
    return this.#state;
  }

  snapshot(): DroneSnapshot {
    return {
      state: this.#state,
      position: this.#position,
      altitude: this.#altitude,
      target: this.#target,
      targetAltitude: this.#targetAltitude,
    };
  }

  /** True when the drone has nothing left to do: on the ground, or hovering at its target. */
  isIdle(): boolean {
    return (
      this.#state === "landed" ||
      (this.#state === "flying" &&
        samePoint(this.#position, this.#target) &&
        this.#altitude === this.#targetAltitude)
    );
  }

  takeOff(altitude: number): CommandResult {
    if (this.#state !== "landed") {
      return fail("INVALID_STATE", `cannot take off while ${this.#state}`);
    }
    if (!isValidFlightAltitude(altitude)) {
      return fail("INVALID_ARGUMENT", "takeoff altitude must be a positive number");
    }
    this.#state = "taking_off";
    this.#targetAltitude = altitude;
    return OK;
  }

  goTo(target: Vec2): CommandResult {
    if (this.#state !== "flying") {
      return fail("INVALID_STATE", `cannot move while ${this.#state}`);
    }
    if (!isFinitePoint(target)) {
      return fail("INVALID_ARGUMENT", "target must have finite coordinates");
    }
    this.#target = { x: target.x, y: target.y };
    return OK;
  }

  setAltitude(altitude: number): CommandResult {
    if (this.#state !== "flying") {
      return fail("INVALID_STATE", `cannot change altitude while ${this.#state}`);
    }
    if (!isValidFlightAltitude(altitude)) {
      return fail("INVALID_ARGUMENT", "altitude must be a positive number");
    }
    this.#targetAltitude = altitude;
    return OK;
  }

  /** Land where the drone is now. Also aborts a takeoff in progress. */
  land(): CommandResult {
    if (this.#state !== "flying" && this.#state !== "taking_off") {
      return fail("INVALID_STATE", `cannot land while ${this.#state}`);
    }
    this.#state = "landing";
    this.#target = this.#position;
    this.#targetAltitude = 0;
    return OK;
  }

  /** Advance the kinematics by dt seconds (the simulation clock's fixed step). */
  step(dt: number): void {
    if (!(Number.isFinite(dt) && dt > 0)) {
      throw new RangeError(`dt must be a positive finite number, got ${String(dt)}`);
    }
    if (this.#state === "landed") return;

    const vStep = this.spec.verticalSpeed * dt;
    this.#altitude = approach(this.#altitude, this.#targetAltitude, vStep);

    if (this.#state === "flying") {
      this.#position = moveToward(this.#position, this.#target, this.spec.horizontalSpeed * dt);
    }

    if (this.#state === "taking_off" && this.#altitude === this.#targetAltitude) {
      this.#state = "flying";
    } else if (this.#state === "landing" && this.#altitude === 0) {
      this.#state = "landed";
    }
  }
}
