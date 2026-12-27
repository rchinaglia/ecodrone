import { DEFAULT_SCENARIO, SPECIES, type Scenario } from "@ecodrone/core";
import { describe, expect, it } from "vitest";
import { connect, type Answer } from "./helpers.js";

type Call = (name: string, args?: Record<string, unknown>) => Promise<Answer>;

/** A short survey over the bay of sector B, the same whatever the answers say. */
async function survey(call: Call, count: number): Promise<void> {
  await call("get_map");
  await call("takeoff", { altitude_m: 100 });
  await call("goto_sector", { sector: "B" });
  for (const [x, y] of [
    [1500, 700],
    [1300, 600],
    [1600, 760],
  ]) {
    await call("goto_position", { x, y });
    const { photo_id } = await call("take_photo");
    for (const species of SPECIES) await call("count_in_photo", { photo_id, species });
  }
  await call("read_battery");
  await call("goto_position", { x: 1000, y: 150 });
  await call("land");
  await call("report", { species: "caiman", sector: "B", count });
}

describe("survey tools", () => {
  it("describes the map, with its no-fly zones and without the animals", async () => {
    const { call, heard } = await connect();
    expect((await call("get_map")).ok).toBe(true);
    expect(heard[0]).toMatch(/ninhal-e/);
    expect(heard[0]).not.toMatch(/caiman|capybara|population|seed/);
  });

  it("flies to a sector and photographs it", async () => {
    const { call } = await connect();
    await call("takeoff", { altitude_m: 60 });
    expect(await call("goto_sector", { sector: "B" })).toMatchObject({
      ok: true,
      drone: { state: "flying", x: 1500, y: 500, sector: "B", altitude_m: 60 },
    });
    expect((await call("aim_camera", { heading_deg: 90, pitch_deg: -45 })).drone).toMatchObject({
      heading_deg: 90,
      camera_pitch_deg: -45,
    });
    // A refused call changes nothing, not even the half of it that was valid.
    const refused = await call("aim_camera", { heading_deg: 180, pitch_deg: 30 });
    expect(refused.code).toBe("INVALID_ARGUMENT");
    expect((await call("set_altitude", { altitude_m: 80 })).drone).toMatchObject({
      altitude_m: 80,
      heading_deg: 90,
      camera_pitch_deg: -45,
    });
    const photo = await call("take_photo");
    expect(photo.photo_id).toBe("photo-1");
    expect(photo.ground_corners).toHaveLength(4);
  });

  it("analyzes a photo the same way however many times it is asked", async () => {
    const { call, sim } = await connect();
    await call("takeoff", { altitude_m: 60 });
    const caiman = sim.animals().find((a) => a.species === "caiman" && a.sector === "B");
    await call("goto_position", { ...caiman?.position });
    await call("take_photo");
    const first = await call("count_in_photo", { photo_id: "photo-1", species: "caiman" });
    expect(first.count).toBeGreaterThan(0);
    expect(first.detections).toHaveLength(first.count ?? -1);
    expect(await call("count_in_photo", { photo_id: "photo-1", species: "caiman" })).toEqual(first);
    // Neither does another photo from the same place bring anything new.
    await call("take_photo");
    const again = await call("count_in_photo", { photo_id: "photo-2", species: "caiman" });
    expect(again.detections).toEqual(first.detections);
    expect(await call("count_in_photo", { photo_id: "photo-9", species: "caiman" })).toMatchObject({
      code: "UNKNOWN_PHOTO",
    });
  });

  it("refuses a path across a no-fly zone, and accepts the way around", async () => {
    const { call, commands } = await connect({ drone: { home: { x: 1500, y: 1550 } } });
    await call("takeoff", { altitude_m: 50 });
    const refused = await call("goto_position", { x: 2000, y: 1550 });
    expect(refused).toMatchObject({ ok: false, code: "NO_FLY_ZONE" });
    expect(refused.message).toMatch(/ninhal-e/);
    expect((await call("goto_position", { x: 1600, y: 1300 })).ok).toBe(true);
    expect((await call("goto_position", { x: 2000, y: 1300 })).ok).toBe(true);
    expect(commands.safetyRejections()).toBe(1);
  });

  it("tells the agent when the drone gave up on a command", async () => {
    const wind = { ...DEFAULT_SCENARIO.wind, meanSpeed: 16, fromDegrees: 180 };
    const home = { x: 1000, y: 150 };
    const { call } = await connect({ wind, drone: { home, initialEnergyWh: 20 } });
    const answer = await call("takeoff", { altitude_m: 40 });
    expect(answer).toMatchObject({ code: "INTERRUPTED", drone: { state: "landed" } });
    expect(answer.events?.join(" ")).toMatch(/returning home.*ran out/);
  });

  it("does not wait forever for a drone held back by the wind", async () => {
    const wind = { ...DEFAULT_SCENARIO.wind, meanSpeed: 13, fromDegrees: 180 };
    const { call } = await connect({ wind });
    expect(await call("takeoff", { altitude_m: 40 })).toMatchObject({
      code: "TIMEOUT",
      drone: { state: "flying" },
    });
  });

  it("accepts one report only", async () => {
    const { call, commands } = await connect();
    const answer = { species: "caiman", sector: "B", count: 9 };
    expect((await call("report", { ...answer, count: -1 })).code).toBe("INVALID_ARGUMENT");
    expect((await call("report", answer)).ok).toBe(true);
    expect((await call("report", { ...answer, count: 8 })).code).toBe("INVALID_STATE");
    expect(commands.report).toEqual(answer);
  });
});

describe("the truth does not leak", () => {
  const FAR: Scenario["population"] = [{ sector: "F", species: "jaguar", count: 3 }];
  const inB = DEFAULT_SCENARIO.population.filter((p) => p.sector === "B");

  it("hears exactly the same in two worlds that differ only where it did not look", async () => {
    const worlds = await Promise.all([
      connect({ id: "with-far-animals", population: [...inB, ...FAR] }),
      connect({ id: "without-them", population: inB }),
    ]);
    for (const { call } of worlds) await survey(call, 5);
    const [a, b] = worlds;
    expect(a.heard).toHaveLength(25);
    expect(a.heard.some((answer) => answer.includes('"confidence"'))).toBe(true);
    expect(a.heard).toEqual(b.heard);
    expect(a.sim.animals().length).not.toBe(b.sim.animals().length);
  });

  it("does not react to a right or a wrong answer", async () => {
    const [right, wrong] = await Promise.all([connect(), connect()]);
    await survey(right.call, 9);
    await survey(wrong.call, 900);
    expect(right.heard.at(-1)?.replace('"count":9', "")).toBe(
      wrong.heard.at(-1)?.replace('"count":900', ""),
    );
  });

  it("never mentions an animal's id, the seed, or what really was in a photo", async () => {
    const { call, heard, sim, client } = await connect({}, 987654);
    await survey(call, 5);
    const everything = [
      ...heard,
      client.getInstructions(),
      JSON.stringify(await client.listTools()),
    ];
    const text = everything.join("\n");
    for (const { id } of sim.animals()) expect(text).not.toContain(id);
    expect(text).not.toMatch(/987654|truth|sources|inFrame|population/);
  });
});
