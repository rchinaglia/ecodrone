import { createSim, DEFAULT_SCENARIO, type Trace } from "@ecodrone/core";

/** A scripted flight over the bay of sector B, so the viewer has something to show. */
export function demoTrace(seed = 42): Trace {
  const sim = createSim(DEFAULT_SCENARIO, seed);
  const { drone } = sim;
  drone.takeOff(40);
  sim.runUntilIdle(60);
  for (const x of [1250, 1400, 1550, 1700]) {
    const [near, far] = x === 1250 || x === 1550 ? [450, 850] : [850, 450];
    for (const y of [near, far]) {
      drone.goTo({ x, y });
      sim.runUntilIdle(300);
      sim.takePhoto();
    }
  }
  drone.goTo(drone.home);
  sim.runUntilIdle(300);
  drone.land();
  sim.runUntilIdle(60);
  return sim.trace();
}
