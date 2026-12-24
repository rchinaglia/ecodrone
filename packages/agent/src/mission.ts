import {
  ModelError,
  type ChatMessage,
  type ChatModel,
  type ModelReply,
  type ToolCall,
  type Usage,
} from "./chat-model.js";
import type { ToolAnswer, Toolbox } from "./toolbox.js";

/**
 * The agent: ask the model what to do, run the tools it chose, give it the answers, repeat.
 *
 * It ends when the model replies without asking for a tool, or when a limit is reached.
 * The limits are checked before each model call, never in the middle of a tool.
 */

export interface MissionLimits {
  /** Model calls. */
  readonly maxSteps: number;
  /** Prompt and reply tokens, added over all calls. */
  readonly maxTotalTokens: number;
  readonly maxCostUsd: number;
  /** Tokens in a single reply. */
  readonly maxReplyTokens: number;
}

export const DEFAULT_LIMITS: MissionLimits = {
  maxSteps: 150,
  maxTotalTokens: 3_000_000,
  maxCostUsd: 0.1,
  maxReplyTokens: 4000,
};

export type StopReason =
  | "finished"
  | "max_steps"
  | "max_tokens"
  | "max_cost"
  /** The reply was cut or blocked, with nothing to execute. */
  | "no_reply"
  | "model_error"
  | "server_error";

/** What the agent did, one JSON object per line. The simulator's trace tells the rest. */
export type AgentLogEntry =
  | {
      readonly type: "start";
      readonly model: string;
      readonly mission: string;
      readonly system: string;
      readonly tools: readonly string[];
      readonly limits: MissionLimits;
    }
  | {
      readonly type: "model";
      readonly step: number;
      readonly ms: number;
      readonly text: string;
      readonly toolCalls: readonly ToolCall[];
      readonly finish: ModelReply["finish"];
      readonly usage: Usage;
    }
  | ({
      readonly type: "tool";
      readonly step: number;
      readonly ms: number;
      readonly call: ToolCall;
    } & ToolAnswer)
  | ({ readonly type: "end" } & MissionOutcome);

export interface MissionOutcome {
  readonly stop: StopReason;
  /** The model's last words, or the error that ended the mission. */
  readonly text: string;
  readonly steps: number;
  readonly toolCalls: number;
  /** Tool calls answered with an error: refused commands, bad arguments. */
  readonly toolErrors: number;
  readonly usage: Usage;
  /** Wall-clock time, ms. */
  readonly ms: number;
}

export interface MissionOptions {
  /** The request, in natural language. */
  readonly mission: string;
  readonly model: ChatModel;
  readonly toolbox: Toolbox;
  readonly limits?: Partial<MissionLimits>;
  /** Called with each entry as it happens, so a crash does not lose the log. */
  readonly log?: (entry: AgentLogEntry) => void;
  /** Milliseconds, any origin. Replaced in tests. */
  readonly now?: () => number;
}

/** Everything the evals measure is asked for here. How to fly is left to the model. */
const ROLE = [
  "You are the pilot of a wildlife survey drone. Carry out the mission using the tools, without asking questions: nobody will answer during the flight.",
  "Before you finish, submit your answer with the report tool, fly back home (the takeoff point) and land there.",
  "Then reply with a short summary, in the language of the mission. Say about how much of the sector your photos covered: not seeing an animal is not the same as knowing that it is not there.",
].join("\n");

/** The limit is a fact about the mission, like the battery: hiding it would test luck. */
export function systemPrompt(toolbox: Toolbox, maxSteps: number): string {
  const limits = `You have at most ${String(maxSteps)} replies. One reply can ask for many tools: they run in order, and you see all the answers together.`;
  return [ROLE, limits, toolbox.instructions].filter((part) => part !== "").join("\n\n");
}

export async function runMission(options: MissionOptions): Promise<MissionOutcome> {
  const { mission, model, toolbox } = options;
  const limits: MissionLimits = { ...DEFAULT_LIMITS, ...options.limits };
  const log = options.log ?? (() => undefined);
  const now = options.now ?? (() => performance.now());
  const system = systemPrompt(toolbox, limits.maxSteps);
  const messages: ChatMessage[] = [
    { role: "system", text: system },
    { role: "user", text: mission },
  ];
  const startedAt = now();
  let usage: Usage = { promptTokens: 0, completionTokens: 0, costUsd: 0 };
  let lastCostUsd = 0;
  let steps = 0;
  let toolCalls = 0;
  let toolErrors = 0;

  const end = (stop: StopReason, text: string): MissionOutcome => {
    const outcome = { stop, text, steps, toolCalls, toolErrors, usage, ms: now() - startedAt };
    log({ type: "end", ...outcome });
    return outcome;
  };

  log({
    type: "start",
    model: model.id,
    mission,
    system,
    tools: toolbox.tools.map(({ name }) => name),
    limits,
  });

  for (;;) {
    if (steps >= limits.maxSteps) return end("max_steps", "");
    if (usage.promptTokens + usage.completionTokens >= limits.maxTotalTokens) {
      return end("max_tokens", "");
    }
    // The next call costs at least about as much as the last one: the conversation only grows.
    if (usage.costUsd + lastCostUsd > limits.maxCostUsd || usage.costUsd >= limits.maxCostUsd) {
      return end("max_cost", "");
    }

    let reply: ModelReply;
    const askedAt = now();
    steps++;
    try {
      reply = await model.complete({
        messages,
        tools: toolbox.tools,
        maxTokens: limits.maxReplyTokens,
      });
    } catch (error) {
      if (error instanceof ModelError) return end("model_error", error.message);
      throw error; // a bug, not a bad day of the provider
    }
    const { message, finish } = reply;
    usage = add(usage, reply.usage);
    lastCostUsd = reply.usage.costUsd;
    log({
      type: "model",
      step: steps,
      ms: now() - askedAt,
      text: message.text,
      toolCalls: message.toolCalls,
      finish,
      usage: reply.usage,
    });

    if (message.toolCalls.length === 0) {
      return end(finish === "stop" ? "finished" : "no_reply", message.text);
    }
    messages.push(message);

    // One at a time and in order: "fly there, take a photo" only makes sense in sequence.
    for (const call of message.toolCalls) {
      const calledAt = now();
      let answer: ToolAnswer;
      try {
        answer = await execute(toolbox, call);
      } catch (error) {
        return end("server_error", error instanceof Error ? error.message : String(error));
      }
      toolCalls++;
      if (answer.isError) toolErrors++;
      messages.push({ role: "tool", toolCallId: call.id, text: answer.text });
      log({ type: "tool", step: steps, ms: now() - calledAt, call, ...answer });
    }
  }
}

/** Mistakes in the call go back to the model as an answer, so that it can correct them. */
async function execute(toolbox: Toolbox, call: ToolCall): Promise<ToolAnswer> {
  if (!toolbox.tools.some(({ name }) => name === call.name)) {
    return { text: `there is no tool named "${call.name}"`, isError: true };
  }
  const args = parseArguments(call.arguments);
  if (args === undefined) {
    return { text: "the arguments must be a JSON object", isError: true };
  }
  return toolbox.call(call.name, args);
}

function parseArguments(text: string): Record<string, unknown> | undefined {
  if (text.trim() === "") return {}; // some models send nothing when there are no arguments
  try {
    const value: unknown = JSON.parse(text);
    return typeof value === "object" && value !== null && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : undefined;
  } catch {
    return undefined;
  }
}

function add(a: Usage, b: Usage): Usage {
  return {
    promptTokens: a.promptTokens + b.promptTokens,
    completionTokens: a.completionTokens + b.completionTokens,
    costUsd: a.costUsd + b.costUsd,
  };
}
