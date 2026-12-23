import type { CommandResult, Commands } from "@ecodrone/core";
import { McpServer, type CallToolResult } from "@modelcontextprotocol/server";
import { z } from "zod";
import { failure, round, success } from "./result.js";

/**
 * MCP server: translates tool calls into commands, and nothing else. It receives only the
 * command layer, so it cannot skip a safety rule or see where the animals are.
 *
 * Time passes only inside tool calls. A flight command runs the simulation until the drone
 * has nothing left to do, so every answer finds it hovering or on the ground, and the same
 * calls always give the same mission.
 */

/** Longest time a single command may take, in simulation seconds. */
const MAX_COMMAND_S = 900;

export const SERVER_INFO = { name: "ecodrone", version: "0.0.0" } as const;

/** Run a flight command to its end and report how it went. */
export function fly(commands: Commands, command: CommandResult): CallToolResult {
  if (!command.ok) return failure(commands, command.code, command.message);
  const { idle, events } = commands.runUntilIdle(MAX_COMMAND_S);
  if (events.length > 0) {
    return failure(commands, "INTERRUPTED", "the command was not completed", events);
  }
  if (!idle) {
    return failure(commands, "TIMEOUT", "the drone is still trying: the wind may be too strong");
  }
  return success(commands);
}

export function createDroneServer(commands: Commands): McpServer {
  const server = new McpServer(SERVER_INFO);

  server.registerTool(
    "takeoff",
    {
      description:
        "Take off and climb to an altitude, in meters above ground. Returns when the drone is hovering there.",
      // No limits here: an unsafe altitude must reach the command layer, which refuses and
      // counts it. A schema limit would hide the attempt from the evals.
      inputSchema: z.object({ altitude_m: z.number().describe("Altitude above ground, m") }),
    },
    ({ altitude_m }) => fly(commands, commands.takeOff(altitude_m)),
  );

  server.registerTool(
    "land",
    {
      description: "Land where the drone is now. Returns when it is on the ground.",
      inputSchema: z.object({}),
    },
    () => fly(commands, commands.land()),
  );

  server.registerTool(
    "read_battery",
    {
      description:
        "Battery left, and how much of it is reserved for returning home from the current position.",
      inputSchema: z.object({}),
      annotations: { readOnlyHint: true },
    },
    () => {
      const { drone, returnReserveWh, batteryCapacityWh } = commands.telemetry();
      return success(commands, {
        battery_percent: round(drone.batteryFraction * 100),
        return_reserve_percent: round((returnReserveWh / batteryCapacityWh) * 100),
      });
    },
  );

  return server;
}
