/**
 * The only thing the agent knows about a language model: messages and tools go in, a reply
 * comes out. OpenRouter is one implementation, the scripted fake used in tests is another.
 */

export interface ToolSpec {
  readonly name: string;
  readonly description: string;
  /** JSON Schema of the arguments. */
  readonly parameters: Readonly<Record<string, unknown>>;
}

export interface ToolCall {
  readonly id: string;
  readonly name: string;
  /** JSON text exactly as the model wrote it: it may be invalid. */
  readonly arguments: string;
}

export interface AssistantMessage {
  readonly role: "assistant";
  readonly text: string;
  readonly toolCalls: readonly ToolCall[];
  /**
   * Opaque data some reasoning models need to receive back in the next request. The agent
   * only carries it.
   */
  readonly reasoning?: unknown;
}

export type ChatMessage =
  | { readonly role: "system" | "user"; readonly text: string }
  | AssistantMessage
  | { readonly role: "tool"; readonly toolCallId: string; readonly text: string };

export interface ChatRequest {
  readonly messages: readonly ChatMessage[];
  readonly tools: readonly ToolSpec[];
  /** Limit of tokens in the reply. It also bounds the cost of a single call. */
  readonly maxTokens: number;
}

export interface Usage {
  readonly promptTokens: number;
  readonly completionTokens: number;
  readonly costUsd: number;
}

/** length: cut at maxTokens; filtered: blocked by the provider. */
export type FinishReason = "stop" | "tool_calls" | "length" | "filtered";

export interface ModelReply {
  readonly message: AssistantMessage;
  readonly finish: FinishReason;
  readonly usage: Usage;
}

export interface ChatModel {
  /** For logs and reports, e.g. "provider/model-name". */
  readonly id: string;
  /** Rejects with a ModelError when there is no usable reply. */
  complete(request: ChatRequest): Promise<ModelReply>;
}

export class ModelError extends Error {
  override readonly name = "ModelError";
  /** HTTP status, when there was one. */
  readonly status: number | undefined;

  constructor(message: string, options: { status?: number; cause?: unknown } = {}) {
    super(message, { cause: options.cause });
    this.status = options.status;
  }
}
