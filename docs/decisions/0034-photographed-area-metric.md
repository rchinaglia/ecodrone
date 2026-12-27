# 0034. The evals measure how much of the sector was photographed

- Status: Accepted
- Date: 2026-12-24
- Step: 23
- Amends: 0027 (metrics)

## Context

The first real model counted zero animals in twelve flights. The report said that it had photographed no animal, but not why. The answer, about 1% of the sector photographed, came from a script outside the repository, so nobody else could check a number that we had published. The model also makes claims about its own coverage, and one of them was seven times too high.

## Decision

**A new metric, "sector photographed"**: the part of the sector's ground that was inside at least one photo, from the footprints in the trace. Ground seen twice counts once, and ground outside the sector does not count.

It is measured in horizontal strips of one meter, with the exact overlap inside each strip. There is no sampling and no new dependency.

**"Photographed" becomes "Animals photographed"** in the report, so the two are not confused.

## Alternatives considered

- **Adding up the areas of the photos**: simple, but it counts overlaps twice. In one flight it said 1.2% where the real value was 0.3%.
- **Animals photographed only**: depends on luck. A small survey can cross a group of animals.
- **Requiring a minimum coverage**: the plan belongs to the agent (ADR 0033).

## Consequences

- The three causes of a wrong count can now be told apart: little ground covered, animals missed by the detector, and bad reasoning about what was detected.
- It separates the constant guess (0%) from the reference pilot (97%) without looking at the answer.
- More is not always better: from high up a photo covers more, and the detector misses more. It has to be read together with "detected".
- In sectors with a no-fly zone 100% is not reachable: the reference pilot gets 90% in E and 93% in C.
- Old traces can be scored again, because they already have the footprints.
