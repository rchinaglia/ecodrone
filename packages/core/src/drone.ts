import { distance, type Vec2 } from "./geometry.js";

/**
 * Drone kinematics as an explicit state machine.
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
  /** Horizontal velocity relative to the air during the last step, m/s. */
  readonly airVelocity: Vec2;
  /** Horizontal velocity over the ground during the last step, m/s (air velocity + wind). */
  readonly groundVelocity: Vec2;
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

const ZERO: Vec2 = { x: 0, y: 0 };

function sub2(a: Vec2, b: Vec2): Vec2 {
  return { x: a.x - b.x, y: a.y - b.y };
}

function scale(v: Vec2, k: number): Vec2 {
  return { x: v.x * k, y: v.y * k };
}

function dot(a: Vec2, b: Vec2): number {
  return a.x * b.x + a.y * b.y;
}

/**
 * Highest ground speed along unit direction u reachable with airspeed at most A in wind w,
 * or undefined if the wind makes progress along u impossible.
 *
 * Ground velocity g = s*u must equal air velocity a + w with |a| <= A, so |s*u - w| <= A:
 *   s = u.w + sqrt(A^2 - |w_perp|^2), where |w_perp|^2 = |w|^2 - (u.w)^2 is the crosswind.
 */
function maxTrackSpeed(u: Vec2, w: Vec2, airspeed: number): number | undefined {
  const along = dot(u, w);
  const crossSq = dot(w, w) - along * along;
  const room = airspeed * airspeed - crossSq;
  if (room < 0) return undefined; // crosswind stronger than the drone
  const s = along + Math.sqrt(room);
  return s > 0 ? s : undefined; // headwind stronger than the drone
}

/** Best effort when the track cannot be held: nose into the wind at full airspeed. */
function pushedByWind(w: Vec2, airspeed: number): { air: Vec2; ground: Vec2 } {
  const windSpeed = Math.hypot(w.x, w.y);
  const air = scale(w, -airspeed / windSpeed);
  return { air, ground: { x: w.x + air.x, y: w.y + air.y } };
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
  #airVelocity: Vec2 = ZERO;
  #groundVelocity: Vec2 = ZERO;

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
      airVelocity: this.#airVelocity,
      groundVelocity: this.#groundVelocity,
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

  /**
   * Advance by dt seconds (the clock's fixed step) under a horizontal wind (m/s, map
   * frame). By convention the caller samples the wind at the START of the step:
   * `drone.step(clock.dtSeconds, wind.velocityAt(clock.nowMs))`, then `clock.advance()`.
   */
  step(dt: number, wind: Vec2 = ZERO): void {
    if (!(Number.isFinite(dt) && dt > 0)) {
      throw new RangeError(`dt must be a positive finite number, got ${String(dt)}`);
    }
    if (!isFinitePoint(wind)) {
      throw new RangeError("wind must have finite components");
    }
    if (this.#state === "landed") {
      this.#airVelocity = ZERO;
      this.#groundVelocity = ZERO;
      return;
    }

    const vStep = this.spec.verticalSpeed * dt;
    this.#altitude = approach(this.#altitude, this.#targetAltitude, vStep);

    this.#moveHorizontally(dt, wind);

    if (this.#state === "taking_off" && this.#altitude === this.#targetAltitude) {
      this.#state = "flying";
    } else if (this.#state === "landing" && this.#altitude === 0) {
      this.#state = "landed";
      this.#airVelocity = ZERO;
      this.#groundVelocity = ZERO;
    }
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
    } else if (Math.hypot(wind.x, wind.y) <= airspeed) {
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
