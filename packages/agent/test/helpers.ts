import { Commands, createSim, DEFAULT_SCENARIO } from "@ecodrone/core";
import { createDroneServer } from "@ecodrone/mcp-server";
import { Client, InMemoryTransport } from "@modelcontextprotocol/client";
import { calls, mcpToolbox, says, type ScriptedTurn } from "../src/index.js";

/** A real world behind a real MCP server, in this process. */
export async function world(seed = 42) {
  const sim = createSim(DEFAULT_SCENARIO, seed);
  const commands = new Commands(sim);
  const client = new Client({ name: "test", version: "0.0.0" });
  const [a, b] = InMemoryTransport.createLinkedPair();
  await Promise.all([createDroneServer(commands).connect(a), client.connect(b)]);
  return { sim, commands, client, toolbox: await mcpToolbox(client) };
}

interface Point {
  x: number;
  y: number;
}

/** Rows of photos over the river and the bay of sector B, there and back. */
function surveyPoints(): Point[] {
  const rows = [
    { y: 450, from: 1050, to: 1970 },
    { y: 590, from: 1250, to: 1760 },
    { y: 720, from: 1250, to: 1760 },
    { y: 840, from: 1300, to: 1720 },
  ];
  return rows.flatMap(({ y, from, to }, i) => {
    const row: Point[] = [];
    for (let x = from; x <= to; x += 85) row.push({ x, y });
    return i % 2 === 0 ? row : row.reverse();
  });
}

/** The same flight for a model that asks for one tool in each reply. */
export function oneToolPerReply(script: readonly ScriptedTurn[]): ScriptedTurn[] {
  return script.flatMap((turn): ScriptedTurn[] => {
    if (typeof turn === "function" || turn.message.toolCalls.length < 2) return [turn];
    return turn.message.toolCalls.map((call) => ({
      ...turn,
      message: { ...turn.message, toolCalls: [call] },
    }));
  });
}

/** Detections closer than this, in different photos, are taken as the same animal, m. */
const SAME_ANIMAL_M = 25;

/**
 * A scripted surveyor: a fixed flight plan, and a count made only from what the tools
 * answered. It shows that the mission can be done with the tools the agent has.
 */
export function surveyorScript(): ScriptedTurn[] {
  const points = surveyPoints();
  return [
    calls(["get_map"]),
    calls(["takeoff", { altitude_m: 110 }]),
    ...points.map(({ x, y }, i) =>
      calls(
        ["goto_position", { x, y }],
        ["take_photo"],
        ["count_in_photo", { photo_id: `photo-${String(i + 1)}`, species: "caiman" }],
      ),
    ),
    calls(["goto_position", { x: 1000, y: 150 }], ["land"]),
    ({ messages }) => {
      const animals: Point[] = [];
      for (const message of messages) {
        if (message.role !== "tool") continue;
        const { detections = [] } = JSON.parse(message.text) as {
          detections?: (Point & { confidence: number; sector: string | null })[];
        };
        for (const d of detections) {
          if (d.sector !== "B" || d.confidence < 0.6) continue;
          const known = animals.some((a) => Math.hypot(a.x - d.x, a.y - d.y) < SAME_ANIMAL_M);
          if (!known) animals.push(d);
        }
      }
      return calls(["report", { species: "caiman", sector: "B", count: animals.length }]);
    },
    says("Contagem enviada."),
  ];
}
