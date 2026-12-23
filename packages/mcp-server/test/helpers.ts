import { Commands, createSim, DEFAULT_SCENARIO, type Scenario } from "@ecodrone/core";
import { Client, InMemoryTransport } from "@modelcontextprotocol/client";
import { createDroneServer, type DroneStatus } from "../src/index.js";

export interface Answer {
  ok: boolean;
  code?: string;
  message?: string;
  events?: string[];
  battery_percent?: number;
  return_reserve_percent?: number;
  drone: DroneStatus;
}

/** A client connected to a server in the same process: the whole protocol, no child process. */
export async function connect(over: Partial<Scenario> = {}, seed = 42) {
  const sim = createSim({ ...DEFAULT_SCENARIO, ...over }, seed);
  const commands = new Commands(sim);
  const server = createDroneServer(commands);
  const client = new Client({ name: "test", version: "0.0.0" });
  const [a, b] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(a), client.connect(b)]);

  const raw = (name: string, args: Record<string, unknown> = {}) =>
    client.callTool({ name, arguments: args });
  const call = async (name: string, args: Record<string, unknown> = {}): Promise<Answer> => {
    const result = await raw(name, args);
    const [first] = result.content;
    if (first?.type !== "text") throw new Error("expected a text answer");
    const answer = JSON.parse(first.text) as Answer;
    if (answer.ok === (result.isError ?? false)) throw new Error("ok and isError disagree");
    return answer;
  };
  return { sim, commands, client, raw, call };
}
