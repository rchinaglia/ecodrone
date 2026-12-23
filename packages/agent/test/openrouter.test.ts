import { describe, expect, it } from "vitest";
import { ModelError, OpenRouterModel, type ChatRequest } from "../src/index.js";

const KEY = "test-key-not-a-real-one";
const REQUEST: ChatRequest = {
  messages: [
    { role: "system", text: "You fly a drone." },
    { role: "user", text: "Conte os jacarés." },
    {
      role: "assistant",
      text: "",
      toolCalls: [{ id: "c1", name: "land", arguments: "{}" }],
      reasoning: [{ type: "opaque" }],
    },
    { role: "tool", toolCallId: "c1", text: '{"ok":true}' },
  ],
  tools: [{ name: "land", description: "Land.", parameters: { type: "object" } }],
  maxTokens: 500,
};
const USAGE = { prompt_tokens: 120, completion_tokens: 30, total_tokens: 150, cost: 0.00042 };
const reply = (message: object, extra: object = {}, usage: object = USAGE) => ({
  id: "gen-1",
  choices: [{ index: 0, finish_reason: "stop", message, ...extra }],
  usage,
});

/** A model whose network is a list of prepared responses. */
function setup(...responses: (Response | Error)[]) {
  const sent: { url: string; init: RequestInit }[] = [];
  const waits: number[] = [];
  const model = new OpenRouterModel({
    apiKey: KEY,
    model: "some/model",
    fetch: (url, init) => {
      sent.push({ url: url instanceof Request ? url.url : url.toString(), init: init ?? {} });
      const next = responses.shift();
      if (next === undefined) return Promise.reject(new Error("no more responses"));
      return next instanceof Error ? Promise.reject(next) : Promise.resolve(next);
    },
    sleep: (ms) => {
      waits.push(ms);
      return Promise.resolve();
    },
  });
  return { model, sent, waits };
}
const failure = (status: number, headers: Record<string, string> = {}) =>
  Response.json({ error: { code: status, message: "went wrong" } }, { status, headers });

describe("request", () => {
  it("sends messages, tools and limits in the format of the API", async () => {
    const { model, sent } = setup(Response.json(reply({ content: "ok" })));
    await model.complete(REQUEST);
    expect(sent[0]?.url).toBe("https://openrouter.ai/api/v1/chat/completions");
    expect(new Headers(sent[0]?.init.headers).get("authorization")).toBe(`Bearer ${KEY}`);
    expect(JSON.parse(sent[0]?.init.body as string)).toEqual({
      model: "some/model",
      max_tokens: 500,
      messages: [
        { role: "system", content: "You fly a drone." },
        { role: "user", content: "Conte os jacarés." },
        {
          role: "assistant",
          content: null,
          tool_calls: [{ id: "c1", type: "function", function: { name: "land", arguments: "{}" } }],
          reasoning_details: [{ type: "opaque" }],
        },
        { role: "tool", tool_call_id: "c1", content: '{"ok":true}' },
      ],
      tools: [
        {
          type: "function",
          function: { name: "land", description: "Land.", parameters: { type: "object" } },
        },
      ],
      provider: { require_parameters: true },
    });
  });
});

describe("reply", () => {
  it("reads text, usage and cost", async () => {
    const { model } = setup(Response.json(reply({ content: "Há 9 jacarés." })));
    expect(await model.complete(REQUEST)).toEqual({
      message: { role: "assistant", text: "Há 9 jacarés.", toolCalls: [] },
      finish: "stop",
      usage: { promptTokens: 120, completionTokens: 30, costUsd: 0.00042 },
    });
  });

  it("reads tool calls, keeping the arguments as the model wrote them", async () => {
    const message = {
      content: null,
      reasoning_details: [{ type: "x" }],
      tool_calls: [
        { id: "a", type: "function", function: { name: "takeoff", arguments: "{oops" } },
      ],
    };
    const { model } = setup(Response.json(reply(message, { finish_reason: "tool_calls" })));
    const { message: got, finish } = await model.complete(REQUEST);
    expect(finish).toBe("tool_calls");
    expect(got.toolCalls).toEqual([{ id: "a", name: "takeoff", arguments: "{oops" }]);
    expect(got.reasoning).toEqual([{ type: "x" }]);
  });

  it("refuses a reply that does not say what it cost", async () => {
    for (const usage of [
      { ...USAGE, cost: undefined },
      { ...USAGE, cost: null },
    ]) {
      const { model } = setup(Response.json(reply({ content: "ok" }, {}, usage)));
      await expect(model.complete(REQUEST)).rejects.toThrow(/cost/);
    }
  });

  it("notices a failure sent with status 200", async () => {
    const error = { code: 502, message: "provider died" };
    for (const body of [
      { error },
      reply({ content: "half a sen" }, { finish_reason: "error", error }),
      reply({ content: "half a sen" }, { finish_reason: "error" }),
      { usage: USAGE, choices: [] },
      { something: "else", choices: "?" },
    ]) {
      const { model, sent } = setup(Response.json(body));
      await expect(model.complete(REQUEST)).rejects.toBeInstanceOf(ModelError);
      expect(sent).toHaveLength(1);
    }
    await expect(setup(new Response("<html>")).model.complete(REQUEST)).rejects.toThrow(/JSON/);
  });
});

describe("failures", () => {
  it("waits and tries again when it is worth it", async () => {
    const ok = Response.json(reply({ content: "ok" }));
    const { model, waits } = setup(failure(503), failure(429, { "retry-after": "7" }), ok);
    expect((await model.complete(REQUEST)).message.text).toBe("ok");
    expect(waits).toEqual([1000, 7000]);
  });

  it("gives up after three attempts, or if the wait would be too long", async () => {
    const persistent = setup(failure(503), failure(503), failure(503));
    await expect(persistent.model.complete(REQUEST)).rejects.toMatchObject({ status: 503 });
    expect(persistent.sent).toHaveLength(3);
    const long = setup(failure(429, { "retry-after": "3600" }));
    await expect(long.model.complete(REQUEST)).rejects.toMatchObject({ status: 429 });
    expect(long.waits).toEqual([]);
  });

  it("does not repeat what would fail again, or could be charged twice", async () => {
    for (const status of [400, 401, 402, 403, 500]) {
      const { model, sent } = setup(failure(status));
      await expect(model.complete(REQUEST)).rejects.toThrow(`${String(status)}: went wrong`);
      expect(sent).toHaveLength(1);
    }
    const { model, sent } = setup(new Error("socket closed"));
    await expect(model.complete(REQUEST)).rejects.toThrow(/no response/);
    expect(sent).toHaveLength(1);
  });

  it("keeps the key out of errors and of the object's text", async () => {
    const { model } = setup(failure(401));
    const error: unknown = await model.complete(REQUEST).catch((e: unknown) => e);
    expect(`${String(error)} ${JSON.stringify(error)} ${JSON.stringify(model)}`).not.toContain(KEY);
    expect(() => new OpenRouterModel({ apiKey: "", model: "some/model" })).toThrow(/key/);
  });
});
