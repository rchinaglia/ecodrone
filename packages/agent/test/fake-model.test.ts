import { expect, it } from "vitest";
import { calls, FakeModel, says, type ChatMessage } from "../src/index.js";

const ask = (...messages: ChatMessage[]) => ({ messages, tools: [], maxTokens: 100 });
const hello: ChatMessage = { role: "user", text: "hello" };

it("follows its script, giving each tool call its own id", async () => {
  const model = new FakeModel([
    calls(["takeoff", { altitude_m: 60 }], ["take_photo"]),
    calls(["land"]),
    says("done"),
  ]);
  const first = await model.complete(ask(hello));
  expect(first.message.toolCalls).toEqual([
    { id: "call-1", name: "takeoff", arguments: '{"altitude_m":60}' },
    { id: "call-2", name: "take_photo", arguments: "{}" },
  ]);
  expect((await model.complete(ask(hello))).message.toolCalls[0]?.id).toBe("call-3");
  expect((await model.complete(ask(hello))).message.text).toBe("done");
  await expect(model.complete(ask(hello))).rejects.toThrow(/only 3 turns/);
});

it("can decide from what it was sent, and keeps what it was sent", async () => {
  const model = new FakeModel([({ messages }) => says(`${String(messages.length)} messages`)]);
  const messages = [hello];
  expect((await model.complete({ messages, tools: [], maxTokens: 1 })).message.text).toBe(
    "1 messages",
  );
  messages.push(hello);
  expect(model.requests[0]?.messages).toHaveLength(1);
});
