import type { Commands, CommandErrorCode, SimEvent } from "@ecodrone/core";
import type { CallToolResult } from "@modelcontextprotocol/server";

/**
 * What a tool answers: one JSON object as text. Every answer carries the drone's status, so
 * the agent never has to guess what a command did, or spend a call to find out.
 */

/** Codes added by the server to the ones of the command layer. */
export type ToolErrorCode = CommandErrorCode | "INTERRUPTED" | "TIMEOUT" | "UNKNOWN_PHOTO";

export interface DroneStatus {
  readonly state: string;
  readonly x: number;
  readonly y: number;
  readonly sector: string | null;
  readonly altitude_m: number;
  readonly heading_deg: number;
  readonly camera_pitch_deg: number;
  readonly battery_percent: number;
  readonly mission_time_s: number;
}

export function round(value: number, digits = 1): number {
  const k = 10 ** digits;
  return Math.round(value * k) / k + 0;
}

export function status(commands: Commands): DroneStatus {
  const { drone, sector, nowMs } = commands.telemetry();
  return {
    state: drone.state,
    x: round(drone.position.x),
    y: round(drone.position.y),
    sector: sector ?? null,
    altitude_m: round(drone.altitude),
    heading_deg: round(drone.heading),
    camera_pitch_deg: round(drone.gimbalPitch),
    battery_percent: round(drone.batteryFraction * 100),
    mission_time_s: round(nowMs / 1000),
  };
}

/** Safety events in words: the model should not have to know the engine's event names. */
export function describeEvent(event: SimEvent): string {
  switch (event.type) {
    case "rth_started":
      return "Low battery: the drone gave up the command and started returning home.";
    case "rth_ended":
      return {
        landed_home: "The drone returned home and landed.",
        landed_by_agent: "The return was replaced by a landing on the spot.",
        battery_depleted: "The battery ran out during the return.",
      }[event.reason];
    case "battery_depleted":
      return "The battery ran out: the drone made a forced landing and the flight is over.";
    case "no_fly_zone_entered":
      return `The drone was pushed into no-fly zone ${event.zone}.`;
  }
}

function toolResult(payload: Readonly<Record<string, unknown>>, isError: boolean): CallToolResult {
  return { content: [{ type: "text", text: JSON.stringify(payload) }], isError };
}

export function success(
  commands: Commands,
  data: Readonly<Record<string, unknown>> = {},
): CallToolResult {
  return toolResult({ ok: true, ...data, drone: status(commands) }, false);
}

export function failure(
  commands: Commands,
  code: ToolErrorCode,
  message: string,
  events: readonly SimEvent[] = [],
): CallToolResult {
  return toolResult(
    {
      ok: false,
      code,
      message,
      ...(events.length === 0 ? {} : { events: events.map(describeEvent) }),
      drone: status(commands),
    },
    true,
  );
}
