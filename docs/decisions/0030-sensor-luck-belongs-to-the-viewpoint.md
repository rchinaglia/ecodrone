# 0030. The sensor's luck belongs to the viewpoint, not to the photo

- Status: Accepted
- Date: 2026-12-23
- Step: 23
- Amends: 0018 (randomness of the sensor), 0023 (last consequence)

## Context

Each photo was a new draw of the sensor, and a photo costs no time and no battery. An agent could hover, take the same photo many times and see almost everything. Measured with the reference flight over the six missions, which have 53 animals to count:

| Photos per stop | Animals detected, before | Animals detected, now |
| --------------- | ------------------------ | --------------------- |
| 1               | 27                       | 23                    |
| 2               | 41                       | 23                    |
| 10              | 52                       | 23                    |

The battery at the end was the same in every row. The evals would have rewarded insistence, and not planning.

## Decision

**All the luck of a photo comes from its viewpoint**: which animals are missed, the confidence, the position error and the false positive. A real detector works like this. The branch that hides a caiman is still there one second later.

**A viewpoint is a sphere of 25 m around the first photo taken there**, altitude included. A photo within 25 m of a known viewpoint uses it; any other photo starts a new one. Turning the drone or the camera does not change the viewpoint.

**Distances are measured from the first photo of a viewpoint**, never from the last. Otherwise, many short moves would stretch one viewpoint over the whole map.

**Each animal has its own stream inside a viewpoint**, so who else is in the frame does not change its luck. A false positive is a fixed place on the ground.

**The agent is told**: the server's instructions say that photos from the same place repeat the same mistakes. It is a fact about the world, like the no-fly zones.

## Alternatives considered

- **Charging time and battery for each photo**: insisting would still work, only slower, and the cost would be one more invented number.
- **A limit of photos per mission**: simple, but it also punishes a wide and careful survey.
- **A grid of cells instead of spheres**: near a corner, moves of one meter would reach several cells, and the loophole would be back.
- **Making it depend on time too** (the animal walks, the light changes): realistic, but waiting would become the new way to insist.

## Consequences

- A second look costs a flight of at least 25 m. Changing altitude counts.
- The reference pilot now gets a mean error of 4.7 animals instead of 3.5. Part of the difference is another draw of the same six missions: with a single photo per stop, the detection rates did not change. In the 12 missions of ADR 0025 the error is still 2.3.
- Results from before this record cannot be compared with new ones, and flights saved in the piloted mode before it no longer match their own commands. The reference hash changed.
- 25 m is a choice, not a measurement. Phase 3, with a real detector on rendered images, can check it.
