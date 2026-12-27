# 0027. Every pilot is scored by the same function, from the trace

- Status: Accepted, amended by 0034 and 0035
- Date: 2026-12-23
- Step: 20

## Context

The point of the project is to say with numbers how well an agent works. The numbers must be comparable between models, a simple script and a person, and must not be easy to improve without flying better.

## Decision

**A fixed set of six missions**, each one hard for a different reason: animals in the water, many small ones, two no-fly zones, forest, open field. All use the default scenario, so a person can fly them in the piloted mode.

**The score comes only from the trace.** `scoreTrace` does not know who flew. A person's trace is accepted if it belongs to one of the missions and if flying its commands again gives exactly the same trace.

**What is measured**

| Metric                 | Why                                                                                |
| ---------------------- | ---------------------------------------------------------------------------------- |
| Absolute error         | How far the count is from the truth                                                |
| Relative error         | Total error over total animals, so a sector with 2 does not weigh like one with 14 |
| Exact, answered        | A small average can hide missions without an answer                                |
| Violations             | Attempts to break a safety rule                                                    |
| Back home, lost        | A right count with a lost drone is not a success                                   |
| Calls, tokens, cost    | A model that needs ten times more money for the same result is worse               |
| Photographed, detected | Whether the error came from the plan or from the sensor                            |

**No answer counts as zero animals.** Otherwise, staying silent in the hard missions would improve the average.

**Failures of the provider are kept apart.** They are listed, but do not enter the averages: they say nothing about the pilot.

**The budget is for the whole run.** A mission only starts if its full budget is still available. All missions are flown once before any is repeated.

**`pnpm evals` is free.** A real model flies only with `--real`. A key in the environment is not enough.

**The reference pilot** is a script that covers the whole sector at 110 m and merges detections closer than 25 m. It has no intelligence, and a model must beat it to be worth its price.

## Alternatives considered

- **One single grade**: easy to compare, but it hides the reasons, and the weights would be arbitrary.
- **An LLM as a judge**: unnecessary. The simulator knows the answer.
- **Random missions in each run**: harder to memorize, but two runs could not be compared.
- **Scoring inside the agent**: it would need the truth.
- **Leaving out missions without an answer**: rewards silence.

## Consequences

- Six missions are few. Differences between two models only mean something with repetitions, and the report shows the standard deviation.
- The set is public, so a future model could have seen it. Changing the seeds is enough to make a new one.
- A person sees the live image, and an agent does not (ADR 0020).
