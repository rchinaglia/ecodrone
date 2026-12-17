import { distance, type Vec2 } from "./geometry.js";
import { maxTrackSpeed, norm, scale, sub2 } from "./flight.js";

/**
 * Battery and energy model. Pure functions only: no state, no randomness.
 *
 * Electrical power (W) depends on the drone's speed RELATIVE TO THE AIR and its climb rate:
 *
 *   P = hoverPowerW + airspeedPowerCoeff * |airVelocity|^2 + climbPowerPerMps * max(0, climbRate)
 *
 * - Hovering costs hoverPowerW. Holding position against a wind also needs airspeed, so it
 *   costs more.
 * - A headwind does not change the power at a given airspeed, but it lowers the ground
 *   speed, so the same distance takes longer and costs more energy per meter.
 * - Climbing costs extra; descending costs only the hover term.
 *
 * Simplification: real multicopters need slightly LESS power in moderate forward flight
 * than in a hover (translational lift). This model is monotonic in airspeed instead. See
 * ADR 0014 for why that is acceptable here.
 */

export interface BatterySpec {
  readonly capacityWh: number;
  readonly hoverPowerW: number;
  /** Extra power per (m/s)^2 of airspeed, W/(m/s)^2. */
  readonly airspeedPowerCoeff: number;
  /** Extra power per m/s of climb rate, W/(m/s). */
  readonly climbPowerPerMps: number;
  /** Safety margin on every energy estimate, as a fraction (0.2 = +20%). */
  readonly reserveMargin: number;
}

/**
 * About 30 min of hover from a full battery; 279 W in cruise at 12 m/s; 350 W climbing
 * at 3 m/s. Values are representative of a small survey quadcopter, not of a real model.
 */
export const DEFAULT_BATTERY_SPEC: BatterySpec = {
  capacityWh: 100,
  hoverPowerW: 200,
  airspeedPowerCoeff: 0.55,
  climbPowerPerMps: 50,
  reserveMargin: 0.2,
};

/** The parts of the drone's spec the energy model needs. */
export interface FlightEnergySpec {
  readonly horizontalSpeed: number;
  readonly verticalSpeed: number;
  readonly battery: BatterySpec;
}

export function assertBatterySpec(b: BatterySpec): void {
  const values = [
    b.capacityWh,
    b.hoverPowerW,
    b.airspeedPowerCoeff,
    b.climbPowerPerMps,
    b.reserveMargin,
  ];
  if (!values.every((x) => Number.isFinite(x) && x >= 0) || b.capacityWh <= 0) {
    throw new RangeError("battery spec values must be finite and non-negative, capacity > 0");
  }
}

export function powerW(battery: BatterySpec, airSpeed: number, climbRate: number): number {
  return (
    battery.hoverPowerW +
    battery.airspeedPowerCoeff * airSpeed * airSpeed +
    battery.climbPowerPerMps * Math.max(0, climbRate)
  );
}

export function energyWh(power: number, seconds: number): number {
  return (power * seconds) / 3600;
}

/** Energy to fly from a to b at constant altitude in a constant wind; Infinity if impossible. */
export function cruiseEnergyWh(spec: FlightEnergySpec, a: Vec2, b: Vec2, wind: Vec2): number {
  const d = distance(a, b);
  if (d === 0) return 0;
  const u = scale(sub2(b, a), 1 / d);
  const s = maxTrackSpeed(u, wind, spec.horizontalSpeed);
  if (s === undefined) return Infinity;
  const air = sub2(scale(u, s), wind);
  return energyWh(powerW(spec.battery, norm(air), 0), d / s);
}

/**
 * Energy to change altitude while holding position in a constant wind; Infinity if the
 * wind is too strong to hold position.
 */
export function verticalEnergyWh(
  spec: FlightEnergySpec,
  fromAltitude: number,
  toAltitude: number,
  wind: Vec2,
): number {
  const dh = toAltitude - fromAltitude;
  if (dh === 0) return 0;
  const windSpeed = norm(wind);
  if (windSpeed > spec.horizontalSpeed) return Infinity;
  const climbRate = dh > 0 ? spec.verticalSpeed : 0;
  return energyWh(powerW(spec.battery, windSpeed, climbRate), Math.abs(dh) / spec.verticalSpeed);
}

/**
 * Route the drone flies when it returns home: waypoints from `from`, ending at `home`.
 * Swappable on purpose: in step 12 the return must avoid no-fly zones.
 */
export type ReturnRoute = (from: Vec2, home: Vec2) => readonly Vec2[];

export const straightLineHome: ReturnRoute = (_from, home) => [home];

/** Energy to fly a route (list of waypoints) starting at `from`, at constant altitude. */
export function routeEnergyWh(
  spec: FlightEnergySpec,
  from: Vec2,
  waypoints: readonly Vec2[],
  wind: Vec2,
): number {
  let total = 0;
  let at = from;
  for (const wp of waypoints) {
    total += cruiseEnergyWh(spec, at, wp, wind);
    at = wp;
  }
  return total;
}

/** Energy to return home along `route` at the current altitude and then land, before margin. */
export function returnHomeEnergyWh(
  spec: FlightEnergySpec,
  route: ReturnRoute,
  from: Vec2,
  home: Vec2,
  altitude: number,
  wind: Vec2,
): number {
  return (
    routeEnergyWh(spec, from, route(from, home), wind) + verticalEnergyWh(spec, altitude, 0, wind)
  );
}

/** Estimate plus the safety margin. */
export function withReserve(battery: BatterySpec, estimateWh: number): number {
  return estimateWh * (1 + battery.reserveMargin);
}
