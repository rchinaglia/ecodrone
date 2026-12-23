import { appendFileSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import type { ChatModel } from "./chat-model.js";
import {
  runMission,
  type AgentLogEntry,
  type MissionLimits,
  type MissionOutcome,
} from "./mission.js";
import { mcpToolbox } from "./toolbox.js";

export interface FlightOptions {
  readonly mission: string;
  readonly model: ChatModel;
  readonly seed: string;
  readonly scenario?: string | undefined;
  readonly limits?: Partial<MissionLimits>;
  /** Folder that receives agent.jsonl and trace.jsonl. */
  readonly out: string;
  readonly onEntry?: (entry: AgentLogEntry) => void;
}

/**
 * Fly one mission against a server in its own process. The agent shares no memory with the
 * simulator, and the server does not receive the agent's environment, so it never sees the
 * API key.
 */
export async function flyMission(options: FlightOptions): Promise<MissionOutcome> {
  const { mission, model, seed, scenario, limits, out, onEntry } = options;
  mkdirSync(out, { recursive: true });
  const logFile = join(out, "agent.jsonl");
  writeFileSync(logFile, "");

  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [
      "--import",
      import.meta.resolve("tsx"),
      fileURLToPath(import.meta.resolve("@ecodrone/mcp-server/main")),
      "--seed",
      seed,
      "--trace",
      join(out, "trace.jsonl"),
      ...(scenario === undefined ? [] : ["--scenario", scenario]),
    ],
  });
  const client = new Client({ name: "ecodrone-agent", version: "0.0.0" });
  try {
    await client.connect(transport);
    return await runMission({
      mission,
      model,
      toolbox: await mcpToolbox(client),
      ...(limits === undefined ? {} : { limits }),
      log: (entry) => {
        appendFileSync(logFile, JSON.stringify(entry) + "\n");
        onEntry?.(entry);
      },
    });
  } finally {
    await client.close(); // the server saves the trace when the pipe closes
  }
}
