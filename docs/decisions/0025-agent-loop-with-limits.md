# 0025. The agent is a plain loop with hard limits

- Status: Accepted, amended by 0031 and 0033
- Date: 2026-12-23
- Step: 17

## Context

An agent is a loop: the model chooses a tool, the program runs it, the model sees the answer. Without limits, a confused model can repeat itself until the money is gone. When a mission goes badly, it must be possible to see why.

## Decision

**`runMission` is a plain loop**, with no framework. It knows two interfaces: `ChatModel` (ADR 0024) and `Toolbox`, which is what an MCP client offers. It does not import the simulator.

**Four limits, checked before every model call:** steps, total tokens, cost, and tokens per reply. For the cost, the loop stops if one more call as expensive as the last one would go over the budget, because the conversation only grows. Defaults: 80 steps, 1.5 million tokens, US$0.10 per mission.

**Mistakes go back to the model.** Invalid JSON, an unknown tool and a refused command are answers it can read and correct. They are counted as tool errors.

**The mission always ends with a reason:** `finished`, `max_steps`, `max_tokens`, `max_cost`, `no_reply`, `model_error` or `server_error`, with what was spent until then. An unexpected exception is a bug, and is not caught.

**Tools run one at a time, in order.** A model may ask for "fly there, take a photo, count" in a single reply. That order matters, and it saves two model calls per photo.

**Two logs.** The agent's log (JSONL) has the prompt, each reply, each tool answer, tokens, cost and time. The simulator's trace has what happened in the world. They are separate because the trace contains the ground truth.

**The system prompt says who the agent is and what to deliver**, and adds the server's own facts. It does not teach how to count.

## A first reference

A scripted surveyor flies a fixed plan through the real MCP server: 30 photos from 110 m, in 35 model calls. It counts using only what the tools answered. With seeds 40 to 51 and 9 caimans in sector B:

| Average of 12 missions                | Caimans |
| ------------------------------------- | ------- |
| Really there                          | 9       |
| Photographed at least once            | 8.4     |
| Detected at least once                | 6.7     |
| Reported (average absolute error 2.3) | 6.7     |

So the mission is possible, and most of the error comes from the sensor, not from coverage. An agent can do better than this script by flying lower or passing twice.

## Alternatives considered

- **An agent framework**: see ADR 0024.
- **Stopping only after going over the budget**: every mission near the limit would exceed it.
- **Running the tools of one reply in parallel**: they change the same drone.
- **Ending the mission as soon as `report` is accepted**: cheaper, but the agent also has to bring the drone home, and forgetting it should be visible.
- **Removing old messages to save tokens**: the model would forget photos already counted. To be reconsidered with real costs.

## Consequences

- The budget can still be exceeded by the last call, if it is much more expensive than the one before. `maxReplyTokens` bounds that difference.
- The whole conversation is sent in every call, so the cost grows faster than the number of steps.
- The loop has only been tested with the fake model. How a real one behaves is the subject of step 18.
