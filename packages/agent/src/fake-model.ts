import type { ChatModel, ChatRequest, ModelReply, ToolCall, Usage } from "./chat-model.js";

/** One turn of a script: a fixed reply, or a function that decides from what it was sent. */
export type ScriptedTurn = ModelReply | ((request: ChatRequest) => ModelReply);

const FREE: Usage = { promptTokens: 0, completionTokens: 0, costUsd: 0 };

/** Reply with plain text, which ends a mission. */
export function says(text: string, usage: Usage = FREE): ModelReply {
  return { message: { role: "assistant", text, toolCalls: [] }, finish: "stop", usage };
}

/** Reply asking for tools: `calls(["takeoff", { altitude_m: 60 }], ["take_photo"])`. */
export function calls(
  ...requests: readonly (readonly [name: string, args?: Readonly<Record<string, unknown>>])[]
): ModelReply {
  const toolCalls = requests.map(([name, args = {}]): ToolCall => ({
    id: "",
    name,
    arguments: JSON.stringify(args),
  }));
  return {
    message: { role: "assistant", text: "", toolCalls },
    finish: "tool_calls",
    usage: FREE,
  };
}

/**
 * A model that follows a script: no network, no cost, same reply every time. It is what the
 * tests use, and what will play the deliberately bad agents of the evals.
 */
export class FakeModel implements ChatModel {
  readonly id: string;
  readonly #script: readonly ScriptedTurn[];
  /** Everything it was sent, for assertions. */
  readonly requests: ChatRequest[] = [];
  #callCount = 0;

  constructor(script: readonly ScriptedTurn[], id = "fake/scripted") {
    this.#script = script;
    this.id = id;
  }

  complete(request: ChatRequest): Promise<ModelReply> {
    const turn = this.#script[this.requests.length];
    // A copy: the caller goes on adding messages to its own list.
    this.requests.push({ ...request, messages: [...request.messages] });
    if (turn === undefined) {
      return Promise.reject(
        new Error(`the script has only ${String(this.#script.length)} turns: the agent asked more`),
      );
    }
    try {
      return Promise.resolve(this.#withIds(typeof turn === "function" ? turn(request) : turn));
    } catch (error) {
      return Promise.reject(error instanceof Error ? error : new Error(String(error)));
    }
  }

  /** Give each tool call a unique id, as a real provider does. */
  #withIds(reply: ModelReply): ModelReply {
    const toolCalls = reply.message.toolCalls.map((call) =>
      call.id === "" ? { ...call, id: `call-${String(++this.#callCount)}` } : call,
    );
    return { ...reply, message: { ...reply.message, toolCalls } };
  }
}
