# 0031. A step limit that fits a survey, and that the agent knows

- Status: Accepted
- Date: 2026-12-23
- Step: 23
- Amends: 0025 (default limits)

## Context

The scripted surveyor of ADR 0025 flies its mission in 35 model calls because it asks for three tools in each reply. The same flight with one tool per reply takes 96, and the limit was 80. A model that works one tool at a time would be stopped in the air, and the evals would call it a bad pilot. The model was not told about the limit either.

## Decision

**The default is 150 steps and 3 million tokens.** A test flies the surveyor with one tool per reply and checks that it finishes within the default limits.

**The system prompt tells the limit**, and that one reply can ask for many tools, which run in order. A pilot knows how much battery is left; hiding this limit would measure luck.

**The budget stays at US$0.10 per mission.** Money is the limit that matters, and only the user should raise it.

## Alternatives considered

- **Only raising the limit**: the model would still not know that it can group calls, which is what saves money.
- **No step limit, only cost**: a free or very cheap model could repeat itself for hours.
- **A tool that surveys a whole sector**: rejected in ADR 0023, because the plan would no longer be the agent's.

## Consequences

- The whole conversation is sent in every call, so grouping is also cheaper. Estimated from the size of the messages (4 characters per token), this flight sends about 220 thousand tokens in groups of three, and 640 thousand one by one.
- With US$0.10, one tool per reply only fits models that cost up to about US$0.15 per million input tokens, without counting cache discounts. For the others the mission ends with `max_cost`, which the report shows. The first real runs will tell if the budget has to change.
- A full sweep of a sector takes about 400 tool calls. It fits only in large groups.
