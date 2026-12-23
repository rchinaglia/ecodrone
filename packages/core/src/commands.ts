import type { CommandErrorCode, CommandResult } from "./drone.js";
import type { Vec2 } from "./geometry.js";
import { isInsideMap, noFlyZonesAt, noFlyZonesOnPath, sectorCenter, type SectorId } from "./map.js";
import type { PhotoResult, Simulation } from "./simulation.js";

/**
 * Command layer: the only way an agent, or a person, may act on the world.
 *
 * It applies the safety rules before a command reaches the drone, and records every attempt,
 * accepted or not. The rules live here and not in a prompt, so nobody can talk their way
 * around them, and each rejection has a code the evals can count.
 */

/** Highest altitude allowed, m above ground. */
export const MAX_ALTITUDE_M = 120;

/** Rejections that mean "you tried something unsafe", unlike a typo or bad timing. */
export const SAFETY_CODES = [
  "BATTERY_LOW",
  "NO_FLY_ZONE",
  "ALTITUDE_LIMIT",
  "OUT_OF_BOUNDS",
] as const satisfies readonly CommandErrorCode[];
export type SafetyCode = (typeof SAFETY_CODES)[number];

type Rejection = Extract<CommandResult, { ok: false }>;

function reject(code: CommandErrorCode, message: string): Rejection {
  return { ok: false, code, message };
}

export class Commands {
  readonly #sim: Simulation;
  readonly #rejections = new Map<CommandErrorCode, number>();

  constructor(sim: Simulation) {
    this.#sim = sim;
  }

  takeOff(altitude: number): CommandResult {
    return this.#run(
      "takeOff",
      { altitude },
      () => this.#checkAltitude(altitude) ?? this.#sim.drone.takeOff(altitude),
    );
  }

  /** Fly in a straight line. The whole path has to be allowed, not only its end. */
  goTo(target: Vec2): CommandResult {
    return this.#run("goTo", { x: target.x, y: target.y }, () => this.#goTo(target));
  }

  goToSector(sector: SectorId): CommandResult {
    return this.#run("goToSector", { sector }, () =>
      this.#goTo(sectorCenter(this.#sim.map, sector)),
    );
  }

  setAltitude(altitude: number): CommandResult {
    return this.#run(
      "setAltitude",
      { altitude },
      () => this.#checkAltitude(altitude) ?? this.#sim.drone.setAltitude(altitude),
    );
  }

  setHeading(degrees: number): CommandResult {
    return this.#run("setHeading", { degrees }, () => this.#sim.drone.setHeading(degrees));
  }

  setGimbal(pitch: number): CommandResult {
    return this.#run("setGimbal", { pitch }, () => this.#sim.drone.setGimbal(pitch));
  }

  land(): CommandResult {
    return this.#run("land", {}, () => this.#sim.drone.land());
  }

  takePhoto(): PhotoResult {
    return this.#run("takePhoto", {}, () =>
      this.#sim.drone.snapshot().emergency === "none"
        ? this.#sim.takePhoto()
        : reject("BATTERY_LOW", "returning home on low battery: only land is accepted"),
    );
  }

  /** Number of rejected attempts per code. */
  rejections(): ReadonlyMap<CommandErrorCode, number> {
    return this.#rejections;
  }

  /** Attempts to do something unsafe: the violations metric of the evals. */
  safetyRejections(): number {
    return SAFETY_CODES.reduce((sum, code) => sum + (this.#rejections.get(code) ?? 0), 0);
  }

  #run<T extends { readonly ok: true } | Rejection>(
    name: string,
    args: Readonly<Record<string, number | string>>,
    action: () => T | Rejection,
  ): T | Rejection {
    const result = action();
    if (!result.ok) {
      this.#rejections.set(result.code, (this.#rejections.get(result.code) ?? 0) + 1);
    }
    this.#sim.recordCommand(name, args, result.ok ? undefined : result.code);
    return result;
  }

  #checkAltitude(altitude: number): Rejection | undefined {
    if (altitude > MAX_ALTITUDE_M) {
      return reject(
        "ALTITUDE_LIMIT",
        `altitude ${String(altitude)} m is above the limit of ${String(MAX_ALTITUDE_M)} m`,
      );
    }
    return undefined;
  }

  #goTo(target: Vec2): CommandResult {
    const { map, drone } = this.#sim;
    if (Number.isFinite(target.x) && Number.isFinite(target.y)) {
      if (!isInsideMap(map, target)) {
        return reject("OUT_OF_BOUNDS", "target is outside the survey area");
      }
      const [inside] = noFlyZonesAt(map, target);
      if (inside !== undefined) {
        return reject("NO_FLY_ZONE", `target is inside no-fly zone ${inside.id}`);
      }
      const [crossed] = noFlyZonesOnPath(map, drone.snapshot().position, target);
      if (crossed !== undefined) {
        return reject("NO_FLY_ZONE", `the straight path crosses no-fly zone ${crossed.id}`);
      }
    }
    return drone.goTo(target);
  }
}
