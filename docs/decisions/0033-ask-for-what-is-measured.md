# 0033. The instructions ask for everything the evals measure

- Status: Accepted
- Date: 2026-12-24
- Step: 23
- Amends: 0025 (system prompt)

## Context

The first evals with a real model showed two problems. One was ours: the evals check that the drone is back home, but the instructions only said to land. The model landed where it was in six missions of six, and lost points for something nobody asked for.

The other was the model's: it photographed about 1% of each sector, saw nothing, and reported that there were no animals, without saying how little it had looked at.

## Decision

**The prompt says to fly back home and land there.** A test checks that this stays in the prompt.

**The prompt asks how much of the sector the photos covered**, and says that not seeing an animal is not the same as knowing that it is not there. The person who reads the summary needs this to know what the number is worth.

**How to fly is still left to the model.** No route, altitude, number of photos or minimum coverage: planning the survey is what is being measured.

## Alternatives considered

- **Removing "back home" from the evals**: a drone left in the field is a real failure.
- **Asking for a minimum coverage**: the count would probably improve, but the plan would be ours.
- **Refusing a report with few photos**: rejected in ADR 0028 for the same reason.

## Consequences

- Flown again with the same free model: home in 5 missions of 6, instead of 0, and the coverage was in all six summaries. The count did not change: zero in every mission ([results](../results/free-models.md)).
- Asking about coverage may also push a model to cover more. This one did not.
- Results from before and after this change cannot be compared, except to measure the change itself.
