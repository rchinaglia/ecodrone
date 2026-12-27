import type { Client } from "@modelcontextprotocol/client";
import type { ToolSpec } from "./chat-model.js";

/** Tools the agent can use, wherever they come from. */
export interface Toolbox {
  /** What the server says about itself, for the system prompt. */
  readonly instructions: string;
  readonly tools: readonly ToolSpec[];
  /** Rejects only if the server is unreachable: a refused command is an ordinary answer. */
  call(name: string, args: Readonly<Record<string, unknown>>): Promise<ToolAnswer>;
}

export interface ToolAnswer {
  readonly text: string;
  readonly isError: boolean;
}

/** The tools of a connected MCP server. */
export async function mcpToolbox(client: Client): Promise<Toolbox> {
  const { tools } = await client.listTools();
  return {
    instructions: client.getInstructions() ?? "",
    tools: tools.map(({ name, description, inputSchema }) => ({
      name,
      description: description ?? "",
      parameters: inputSchema,
    })),
    async call(name, args) {
      const { content, isError } = await client.callTool({ name, arguments: { ...args } });
      const text = content.map((c) => (c.type === "text" ? c.text : `[${c.type}]`)).join("\n");
      return { text, isError: isError ?? false };
    },
  };
}
