import { z } from "zod";
import {
  ModelError,
  type ChatMessage,
  type ChatModel,
  type ChatRequest,
  type FinishReason,
  type ModelReply,
} from "./chat-model.js";

/**
 * OpenRouter client: one non-streaming POST to its OpenAI-compatible chat endpoint.
 *
 * Every reply must say what it cost. `usage.cost` is optional in the API's documentation, and
 * a budget cannot be enforced with an unknown price, so a reply without it is an error.
 * It is given in credits; this project takes one credit as one US dollar.
 */

const URL = "https://openrouter.ai/api/v1/chat/completions";
/** Rate limited, or the provider is temporarily unavailable. Nothing else is repeated. */
const RETRYABLE = new Set([429, 502, 503]);
const MAX_ATTEMPTS = 3;
const FIRST_DELAY_MS = 1000;
/** If the server asks for a longer wait, give up instead. */
const MAX_DELAY_MS = 30_000;

const errorSchema = z.object({ code: z.number().optional().catch(undefined), message: z.string() });

const responseSchema = z.object({
  error: errorSchema.optional(),
  choices: z
    .array(
      z.object({
        finish_reason: z.string().nullish(),
        error: errorSchema.optional(),
        message: z.object({
          content: z.string().nullish(),
          reasoning_details: z.unknown().optional(),
          tool_calls: z
            .array(
              z.object({
                id: z.string(),
                function: z.object({ name: z.string(), arguments: z.string() }),
              }),
            )
            .nullish(),
        }),
      }),
    )
    .optional(),
  usage: z
    .object({
      prompt_tokens: z.number(),
      completion_tokens: z.number(),
      cost: z.number().nonnegative().nullish(),
    })
    .optional(),
});

export interface OpenRouterOptions {
  readonly apiKey: string;
  /** Model id on OpenRouter, e.g. "provider/model-name". */
  readonly model: string;
  /** Longest wait for one reply, ms. */
  readonly timeoutMs?: number;
  /** Replaced in tests, which never touch the network. */
  readonly fetch?: typeof globalThis.fetch;
  readonly sleep?: (ms: number) => Promise<void>;
}

export class OpenRouterModel implements ChatModel {
  readonly id: string;
  readonly #apiKey: string;
  readonly #timeoutMs: number;
  readonly #fetch: typeof globalThis.fetch;
  readonly #sleep: (ms: number) => Promise<void>;

  constructor(options: OpenRouterOptions) {
    if (options.apiKey === "") throw new ModelError("the OpenRouter API key is empty");
    if (options.model === "") throw new ModelError("the OpenRouter model id is empty");
    this.id = options.model;
    this.#apiKey = options.apiKey;
    this.#timeoutMs = options.timeoutMs ?? 120_000;
    this.#fetch = options.fetch ?? globalThis.fetch;
    this.#sleep = options.sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
  }

  async complete(request: ChatRequest): Promise<ModelReply> {
    const body = JSON.stringify(this.#toBody(request));
    for (let attempt = 1; ; attempt++) {
      const response = await this.#post(body);
      if (response.ok) return parseReply(await readJson(response));
      const wait = retryDelay(response, attempt);
      if (wait === undefined) throw await httpError(response);
      await this.#sleep(wait);
    }
  }

  #toBody({ messages, tools, maxTokens }: ChatRequest) {
    return {
      model: this.id,
      messages: messages.map(toWire),
      max_tokens: maxTokens,
      ...(tools.length === 0
        ? {}
        : { tools: tools.map((tool) => ({ type: "function", function: tool })) }),
      // Only providers that really support tools and max_tokens, instead of ignoring them.
      provider: { require_parameters: true },
    };
  }

  async #post(body: string): Promise<Response> {
    try {
      return await this.#fetch(URL, {
        method: "POST",
        headers: { Authorization: `Bearer ${this.#apiKey}`, "Content-Type": "application/json" },
        body,
        redirect: "error",
        signal: AbortSignal.timeout(this.#timeoutMs),
      });
    } catch (cause) {
      // Not repeated: the model may have run, and been charged, before the connection failed.
      throw new ModelError("no response from OpenRouter", { cause });
    }
  }
}

function toWire(message: ChatMessage) {
  switch (message.role) {
    case "system":
    case "user":
      return { role: message.role, content: message.text };
    case "tool":
      return { role: "tool", tool_call_id: message.toolCallId, content: message.text };
    case "assistant":
      return {
        role: "assistant",
        content: message.text === "" ? null : message.text,
        ...(message.toolCalls.length === 0
          ? {}
          : {
              tool_calls: message.toolCalls.map(({ id, name, arguments: args }) => ({
                id,
                type: "function",
                function: { name, arguments: args },
              })),
            }),
        ...(message.reasoning === undefined ? {} : { reasoning_details: message.reasoning }),
      };
  }
}

function retryDelay(response: Response, attempt: number): number | undefined {
  if (!RETRYABLE.has(response.status) || attempt >= MAX_ATTEMPTS) return undefined;
  const header = Number(response.headers.get("retry-after") ?? NaN);
  const wait = Number.isFinite(header) ? header * 1000 : FIRST_DELAY_MS * 2 ** (attempt - 1);
  return wait <= MAX_DELAY_MS ? wait : undefined;
}

async function readJson(response: Response): Promise<unknown> {
  try {
    return await response.json();
  } catch (cause) {
    throw new ModelError("OpenRouter sent a reply that is not JSON", { cause });
  }
}

async function httpError(response: Response): Promise<ModelError> {
  const body: unknown = await response.json().catch(() => undefined);
  const parsed = z.object({ error: errorSchema }).safeParse(body);
  const detail = parsed.success ? parsed.data.error.message : response.statusText;
  return new ModelError(`OpenRouter error ${String(response.status)}: ${detail}`, {
    status: response.status,
  });
}

function parseReply(data: unknown): ModelReply {
  const parsed = responseSchema.safeParse(data);
  if (!parsed.success) {
    throw new ModelError("OpenRouter sent a reply in an unknown format", { cause: parsed.error });
  }
  const { choices, usage, error: topError } = parsed.data;
  const choice = choices?.[0];
  // A provider can fail after the 200 was sent: the error comes in the body.
  const error = topError ?? choice?.error;
  if (error !== undefined) {
    throw new ModelError(`the provider failed: ${error.message}`, {
      ...(error.code === undefined ? {} : { status: error.code }),
    });
  }
  if (choice === undefined) throw new ModelError("OpenRouter sent a reply without choices");
  if (typeof usage?.cost !== "number") {
    throw new ModelError(
      "OpenRouter did not say what the call cost: the budget cannot be enforced",
    );
  }
  const { message } = choice;
  return {
    message: {
      role: "assistant",
      text: message.content ?? "",
      toolCalls: (message.tool_calls ?? []).map((call) => ({ id: call.id, ...call.function })),
      ...(message.reasoning_details === undefined || message.reasoning_details === null
        ? {}
        : { reasoning: message.reasoning_details }),
    },
    finish: toFinish(choice.finish_reason),
    usage: {
      promptTokens: usage.prompt_tokens,
      completionTokens: usage.completion_tokens,
      costUsd: usage.cost,
    },
  };
}

function toFinish(reason: string | null | undefined): FinishReason {
  switch (reason) {
    case "tool_calls":
    case "length":
      return reason;
    case "content_filter":
      return "filtered";
    case "error":
      throw new ModelError("the provider failed while writing the reply");
    default:
      return "stop";
  }
}
