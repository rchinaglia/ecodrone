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
/** Waits of 1, 2, 4... seconds: about two minutes in total, unless the server asks for more. */
const MAX_ATTEMPTS = 8;
const FIRST_DELAY_MS = 1000;
/** If the server asks for a longer wait, such as until tomorrow, give up instead. */
const MAX_DELAY_MS = 60_000;
/** Providers can send whole pages as the reason. */
const MAX_REASON_LENGTH = 300;

const errorSchema = z.object({
  code: z.number().optional().catch(undefined),
  message: z.string(),
  /** Why it failed, in the provider's own words. Extra information: never a reason to fail. */
  metadata: z
    .object({
      raw: z.string().optional().catch(undefined),
      provider_name: z.string().optional().catch(undefined),
      headers: z.record(z.string(), z.unknown()).optional().catch(undefined),
    })
    .optional()
    .catch(undefined),
});
type ProviderError = z.infer<typeof errorSchema>;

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

/** The model is busy: the same request will be sent again after `ms`. */
export interface RetryNotice {
  readonly ms: number;
  readonly reason: string;
}

export interface OpenRouterOptions {
  readonly apiKey: string;
  /** Model id on OpenRouter, e.g. "provider/model-name". */
  readonly model: string;
  /** Longest wait for one reply, ms. */
  readonly timeoutMs?: number;
  /** Called before each wait, so a person does not take it for a crash. */
  readonly onRetry?: (notice: RetryNotice) => void;
  /** Replaced in tests, which never touch the network. */
  readonly fetch?: typeof globalThis.fetch;
  readonly sleep?: (ms: number) => Promise<void>;
}

export class OpenRouterModel implements ChatModel {
  readonly id: string;
  readonly #apiKey: string;
  readonly #timeoutMs: number;
  readonly #onRetry: ((notice: RetryNotice) => void) | undefined;
  readonly #fetch: typeof globalThis.fetch;
  readonly #sleep: (ms: number) => Promise<void>;

  constructor(options: OpenRouterOptions) {
    if (options.apiKey === "") throw new ModelError("the OpenRouter API key is empty");
    if (options.model === "") throw new ModelError("the OpenRouter model id is empty");
    this.id = options.model;
    this.#apiKey = options.apiKey;
    this.#timeoutMs = options.timeoutMs ?? 120_000;
    this.#onRetry = options.onRetry;
    this.#fetch = options.fetch ?? globalThis.fetch;
    this.#sleep = options.sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
  }

  async complete(request: ChatRequest): Promise<ModelReply> {
    const body = JSON.stringify(this.#toBody(request));
    for (let attempt = 1; ; attempt++) {
      const { response, text } = await this.#post(body);
      if (response.ok) return parseReply(parseJson(text));
      const failure = httpError(response, text);
      const ms = retryDelay(response, failure.detail, attempt);
      if (ms === undefined) throw failure.toModelError(attempt);
      this.#onRetry?.({ ms, reason: failure.reason });
      await this.#sleep(ms);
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

  /** The body is read here too: the time limit covers the whole reply, not only its start. */
  async #post(body: string): Promise<{ response: Response; text: string }> {
    const signal = AbortSignal.timeout(this.#timeoutMs);
    try {
      const response = await this.#fetch(URL, {
        method: "POST",
        headers: { Authorization: `Bearer ${this.#apiKey}`, "Content-Type": "application/json" },
        body,
        redirect: "error",
        signal,
      });
      return { response, text: await response.text() };
    } catch (cause) {
      // Not repeated: the model may have run, and been charged, before the connection failed.
      const seconds = String(this.#timeoutMs / 1000);
      throw new ModelError(
        signal.aborted
          ? `the model took too long: no complete reply in ${seconds} s`
          : "the connection to OpenRouter failed before a complete reply",
        { cause },
      );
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

function retryDelay(
  response: Response,
  error: ProviderError | undefined,
  attempt: number,
): number | undefined {
  if (!RETRYABLE.has(response.status) || attempt >= MAX_ATTEMPTS) return undefined;
  const backoff = Math.min(FIRST_DELAY_MS * 2 ** (attempt - 1), MAX_DELAY_MS);
  const wait = Math.max(backoff, requestedDelay(response, error));
  return wait <= MAX_DELAY_MS ? wait : undefined;
}

/** What the server asked for, ms. Zero if it did not ask. */
function requestedDelay(response: Response, error: ProviderError | undefined): number {
  const seconds = Number(response.headers.get("retry-after") ?? NaN);
  if (Number.isFinite(seconds)) return seconds * 1000;
  // OpenRouter's own limits (per minute and per day) come in the body, as a time in Unix ms.
  const reset = Number(error?.metadata?.headers?.["X-RateLimit-Reset"] ?? NaN);
  return Number.isFinite(reset) ? Math.max(0, reset - Date.now()) : 0;
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch (cause) {
    throw new ModelError("OpenRouter sent a reply that is not JSON", { cause });
  }
}

function httpError(response: Response, text: string) {
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    // Not every failure comes from OpenRouter itself: a proxy answers with a web page.
  }
  const parsed = z.object({ error: errorSchema }).safeParse(body);
  const detail = parsed.success ? parsed.data.error : undefined;
  const { status } = response;
  const reason = `${String(status)}: ${detail === undefined ? response.statusText : describe(detail)}`;
  return {
    detail,
    reason,
    toModelError: (attempts: number) =>
      new ModelError(
        `OpenRouter error ${reason}${attempts > 1 ? ` (after ${String(attempts)} attempts)` : ""}`,
        { status },
      ),
  };
}

/** The message is often just "Provider returned error": the useful part is in the metadata. */
function describe({ message, metadata }: ProviderError): string {
  const raw = metadata?.raw?.trim();
  if (!raw) return message;
  const reason = raw.length > MAX_REASON_LENGTH ? `${raw.slice(0, MAX_REASON_LENGTH)}...` : raw;
  return `${message} (${metadata?.provider_name ?? "provider"}: ${reason})`;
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
    throw new ModelError(`the provider failed: ${describe(error)}`, {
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
