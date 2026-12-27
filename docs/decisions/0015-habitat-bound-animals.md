# 0015. Habitat-bound animals, one sector each

- Status: Accepted
- Date: 2026-12-23
- Step: 8

## Context

Animals are the ground truth of the project: missions ask how many there are, and the evals compare the answer with reality. They have to move (a still world is too easy) without making the question ambiguous ("how many, when?"). Knowledge about species should also help planning, because Phase 2 adds a knowledge base.

## Decision

- **Four species** (capybara, caiman, jabiru, jaguar), each with a preference from 0 to 1 per terrain, a speed and, for capybaras and caimans, a maximum distance from water. The values are plausible simplifications, not biology data.
- **An animal belongs to one sector and never leaves it.** The number of animals of a species in a sector is therefore constant for the whole mission, and the truth has one value at any instant.
- **Animals never enter no-fly zones.** Every counted animal can be photographed without breaking a rule, so a perfect score never requires a violation.
- **Placement** is rejection sampling: uniform points in the sector, accepted with a probability equal to the habitat preference. If a species has no habitat in a sector, creation throws, because that is a scenario bug.
- **Movement** is a random walk that alternates rest and straight walks. A step that would leave the habitat is not taken; the animal turns back instead.
- **One random stream per animal**, derived from its id (`caiman-B-1`). Adding jaguars to sector F does not move the caimans of sector B, so scenarios stay comparable.

## Alternatives considered

- **Free movement across sectors**: more realistic, but the truth becomes a function of time and the score depends on when each photo was taken.
- **A soft pull toward the habitat**: animals could still end up in impossible places, and the invariant could not be tested.
- **One stream shared by all animals**: any change to the population reshuffles everyone.
- **Herds and reactions to the drone**: interesting (low flight disturbs wildlife), but not needed to measure counting. Left for later.

## Consequences

- A test runs 39 animals for 20 simulated minutes and checks the habitat invariant at every step.
- Double counting is still possible, because animals move between photos. That is a planning problem the agent has to handle.
- Animals avoid the nesting colony that motivates the no-fly zone, which is not realistic. It is accepted for the sake of a fair truth.
