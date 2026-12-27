# 0028. Pilots that fail on purpose, and the metric they forced us to add

- Status: Accepted, amended by 0035
- Date: 2026-12-23
- Step: 21

## Context

A metric that has never caught a known mistake cannot be trusted to find an unknown one. The evals need their own test.

## Decision

**Seven scripted pilots, each wrong in one way**, fly through the same loop and server as a real model. A test ties each one to the metric that must catch it.

| Pilot          | Mistake                                     | Caught by              |
| -------------- | ------------------------------------------- | ---------------------- |
| reckless       | Too high, into no-fly zones, out of the map | Violations             |
| double-counter | Every photo twice, all detections added up  | Counting error         |
| guesser        | Always answers 9, without taking off        | **Unsupported answer** |
| silent         | Never reports                               | Answered               |
| distracted     | Answers about another sector                | Answered               |
| careless       | Leaves the drone in the air                 | Back home              |
| stubborn       | Repeats a refused command                   | Steps, tool errors     |

**What this found.** Over the six missions, always answering 9 gives a mean error of 2.8 animals. The reference pilot, which photographs every animal, gets 3.5. By counting error alone, not flying was better than flying.

**The new metric: unsupported answer.** It is the distance between the answer and the number of individuals detected in the photos. It is 9.0 for the guesser and 0.8 for the reference. A low error with a high value here is luck, not work.

## Alternatives considered

- **Only unit tests of the formulas**: they show that the arithmetic is right, not that the metric measures what matters. They would not have found the guesser.
- **Removing the guesser from the table**: it would hide the weakness.
- **Refusing a report without photos**: it would hide the behavior instead of measuring it.
- **Missions with very different numbers of animals**, including none: the best fix, because no constant would do well. It needs new scenarios, also in the piloted mode, so it is left as the next improvement.

## Consequences

- Counting error must always be shown next to the unsupported answer.
- An agent that corrects its count for animals the sensor probably missed also gets a higher value here, although that is good reasoning. The metric raises a question; it does not give a verdict.
