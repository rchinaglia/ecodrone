# 0035. Missions that no constant guess can pass

- Status: Accepted
- Date: 2026-12-27
- Step: 23
- Amends: 0027 (set of missions), 0028 (its next improvement), 0029 (missions of the scheduled run)

## Context

The answers of the first six missions were 9, 14, 11, 10, 2 and 7. Always answering 9, without taking off, gave a mean error of 2.8 animals, and surveying the whole sector gave 4.7. The unsupported answer (ADR 0028) shows the guess, but the main number was still wrong about who was better.

No mission had zero animals either. "There are none" is a real answer in a survey, and false positives make it a hard one.

## Decision

**Twelve missions instead of six.** The first six do not change, so older results can still be compared on them. The new answers are 0, 0, 1, 40, 25 and 0.

**A second built-in world, `pantanal-uneven`**, for the crowds and for the empty nesting colony in E. The map suggests many jabirus there, and there are none. The other new missions ask for species that the default world does not have in that sector.

**The piloted mode has a "World" field**, so a person can fly all twelve.

**A test compares the reference pilot with the best constant guess**, and not only with 9. It tries every number from 0 to 40.

**An eighth bad pilot, the denier**, says that there are none, without looking. It is right in the three empty sectors and its unsupported answer is 0.0, because it has no photos to contradict it. Only the sector photographed (0%) catches it.

**The smoke set is now some, many and none**: caiman-B (9), capybara-A-uneven (40) and jabiru-E-uneven (0).

## Result

| Pilot                                  | Mean error, first six | Mean error, twelve |
| -------------------------------------- | --------------------- | ------------------ |
| Reference (script)                     | 4.7                   | 5.4                |
| Guesser, always 9                      | 2.8                   | 8.3                |
| Best constant guess, chosen afterwards | 2.8                   | 8.3                |

## Alternatives considered

- **Replacing the six missions**: a smaller set, but the results of the first real model would have nothing to be compared with.
- **Random populations by seed**: many answers for free, but nobody would know why a mission is hard.
- **A new score that punishes guessing**: it would hide the problem in a formula. A better exam is simpler to explain.
- **Only relative error**: it is not defined for a sector with zero animals.

## Consequences

- A full run with a real model costs up to twice as much: US$1.20 with the default limit per mission.
- The mean error over twelve missions depends a lot on the crowds: missing half of 40 weighs more than any other mistake. The table per mission has to be read too.
- "Exact" is misleading alone: the denier gets 25% and the reference 0%. A single false positive is enough for the reference to miss an empty sector.
- The unsupported answer does not catch every guess. It has to be read next to the sector photographed.
- The seeds were taken in order, 48 to 53, and not chosen by the result. The numbers of animals were chosen before the final run.
