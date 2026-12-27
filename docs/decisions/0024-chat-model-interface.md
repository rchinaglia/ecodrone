# 0024. One small interface between the agent and any language model

- Status: Accepted, amended by 0032
- Date: 2026-12-23
- Step: 16

## Context

The agent must work with different models, and the tests must be free, offline and deterministic. The money available is small (US$5), so a cost that nobody counts is a real risk.

## Decision

**`ChatModel` has one method**: messages and tools go in, one reply comes out, with its token counts and its cost in dollars. The agent knows nothing else about language models.

**Two implementations.**

- `OpenRouterModel`: a `fetch` call to OpenRouter's OpenAI-compatible endpoint. One API gives access to many models.
- `FakeModel`: follows a script. A turn is a fixed reply, or a function that decides from what it was sent, so a script can react to tool results.

**No reply without a price.** OpenRouter reports the cost in `usage.cost`, with no extra parameter, but its documentation marks the field as optional. If it is missing, the call is an error: an unknown cost must not count as zero.

**Retry little.** Up to three attempts, only for 429, 502 and 503, respecting `Retry-After` up to 30 seconds. A timeout or a lost connection is not repeated, because the model may have run and been charged.

**Errors inside a 200.** A provider can fail after the response started. The client checks the body for errors before trusting the text.

**`require_parameters: true`** makes OpenRouter choose only providers that support what we send. Otherwise a provider without tools would silently ignore them.

**Tool arguments stay as the text the model wrote.** They can be invalid JSON, and dealing with it is the loop's job (step 17).

**The key** comes in through the constructor, stays in a private field, and never appears in errors. The client does not send the optional headers that identify the application.

## Alternatives considered

- **LangChain or a similar framework**: hides the loop, the limits and the cost, which are what this project has to show and control.
- **The official `openai` package pointed at OpenRouter**: works, but it is a large dependency for one POST, and its types do not include the cost.
- **Streaming**: useful for a chat screen. Here nobody is watching the text appear.
- **Computing the cost from a price table**: prices change, and the table would be silently wrong.
- **Recording real responses and replaying them in tests**: they get old with each prompt change. A script says what is being tested.

## Consequences

- The field formats come from the documentation read on 2026-12-23, and have **not been tested against the real API yet**. Step 18 will do it.
- `usage.cost` is given in credits, and the documentation does not state the exchange rate. The project takes one credit as one US dollar, to be confirmed in step 18.
- A call that fails halfway may be charged without being counted. The credit limit of the OpenRouter account is the last barrier.
