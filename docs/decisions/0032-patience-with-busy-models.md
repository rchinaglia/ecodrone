# 0032. Patience with busy models, and the real reason of a failure

- Status: Accepted
- Date: 2026-12-24
- Step: 23
- Amends: 0024 (retries)

## Context

The first flights with real models used free ones on OpenRouter, and most did not leave the ground:

- Free models are often full. Asked every 20 seconds for four minutes, one answered 0 of 12 times and another 3 of 12. Three attempts within 3 seconds were not enough, and one failed call ends the whole mission.
- The error said only "Provider returned error" for a full model and for one that was offline. The useful part was in `error.metadata`, which the client ignored.
- A reply that did not finish within the time limit was reported as "not JSON", because the limit expired while the body was being read.

## Decision

**Up to eight attempts for 429, 502 and 503.** The waits double from 1 second up to 60, about two minutes in total. If the server asks for more time, up to 60 seconds per wait, it gets it.

**Do not wait for a daily limit.** OpenRouter's own limits say in the error body when they reset. If that is more than a minute away, the client gives up at once.

**Errors carry the provider's reason**, cut at 300 characters, and the number of attempts. A slow model and a lost connection have their own messages.

**Every wait is announced** through `onRetry`, and the commands print it. Two silent minutes look like a crash.

**Timeouts and lost connections are still not repeated**, for the reason in ADR 0024: the call may have been charged.

## Alternatives considered

- **Switching to another model when one is full**: the evals would no longer know which pilot they are scoring.
- **Repeating timeouts for free models only**: safe for the money, but it needs a rule based on the model's name. It can be added if timeouts turn out to be common.
- **Waiting without limit**: an eval run could hang for hours.

## Consequences

- A mission with a full model can be much slower. The waits count in the time of each model call in the log.
- Failed attempts may count against the daily quota of free requests. This was not measured.
- The format of the reset time comes from OpenRouter's error format as we know it, and was not seen in a real response: no limit of our own account was reached. If it is missing, the normal waits apply.
