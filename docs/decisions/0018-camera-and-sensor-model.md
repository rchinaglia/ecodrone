# 0018. One camera definition and an imperfect sensor

- Status: Accepted, amended by 0030
- Date: 2026-12-23
- Step: 11

## Context

If a photo returned the exact number of animals, every agent would score 100% and the evals would measure nothing. The photo also has to be the same thing for everyone: the sensor model, the pilot's first-person view (step 19) and the synthetic photos for the detector (Phase 3).

## Decision

**Attitude.** The drone now has a heading (it turns toward the target of a `goTo` at 90 degrees per second, while moving) and a gimbal that tilts the camera from 0 (horizon) to -90 (straight down). Both are part of the drone's state and of the trace. A mission starts with the camera pointing down.

**One camera, in `core`.** `camera.ts` defines the optics (70 degrees horizontal, 1920x1080, 300 m of range) and the pose, and provides projection to the image, back-projection to the ground and the footprint. Everything else uses these functions or these numbers.

**An imperfect detector.** For each animal in the frame:

```
P(detection) = size factor x terrain visibility
```

- The size factor comes from the apparent length in pixels: 0 at 6 px, 1 from 25 px on. So altitude is a real trade-off: higher photos cover more ground and miss more animals.
- Terrain visibility is 0.95 in grassland, 0.85 in water and 0.35 in forest.
- In 6% of the photos there is a false positive. Its confidence tends to be lower, but the ranges overlap, so a threshold does not remove all of them.
- Each detection has an estimated ground position, with an error of up to 2% of the distance. It allows an agent to notice that two photos show the same animal.

**Photo and truth are separate.** `takePhoto()` returns the photo only. Which animals were really in the frame, and which detection is false, goes to the trace under `truth`.

**Randomness.** Each photo has its own stream, derived from its id. The number of animals in one photo never changes the next one.

## Alternatives considered

- **A perfect sensor**: nothing to measure.
- **A flat error (for example, 10% of animals missed)**: simpler, but altitude and habitat would not matter, and planning would not matter either.
- **Running a real detector on rendered images now**: slow, needs a GPU and a trained model. That is Phase 3, behind the same interface (photo in, detections out).
- **Confusing one species with another**: realistic, but it adds a second kind of error before the first is measured. Left for later.
- **Camera defined in the viewer**: then what the pilot sees and what the sensor counts could disagree.

## Consequences

- The numbers are invented to create sensible trade-offs. They were not calibrated against a real camera, and the README says so.
- The ground is flat and trees do not block the view geometrically. The forest factor stands in for that.
- The reference hash changed, because the trace has new fields and the reference mission now takes a photo.
