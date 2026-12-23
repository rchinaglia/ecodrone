import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseTrace, recreate, traceToJsonl } from "@ecodrone/core";
import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import { describe, expect, it } from "vitest";
import { connect } from "./helpers.js";

describe("flight tools", () => {
  it("takes off, reads the battery and lands", async () => {
    const { call } = await connect();
    const up = await call("takeoff", { altitude_m: 40 });
    expect(up).toMatchObject({ ok: true, drone: { state: "flying", altitude_m: 40 } });

    const battery = await call("read_battery");
    expect(battery.battery_percent).toBeLessThan(100);
    expect(battery.return_reserve_percent).toBeGreaterThan(0);
    expect(battery.drone.mission_time_s).toBe(up.drone.mission_time_s); // reading takes no time

    expect(await call("land")).toMatchObject({
      ok: true,
      drone: { state: "landed", altitude_m: 0 },
    });
  });

  it("passes unsafe requests to the command layer, which refuses and counts them", async () => {
    const { call, commands } = await connect();
    expect(await call("takeoff", { altitude_m: 500 })).toMatchObject({
      ok: false,
      code: "ALTITUDE_LIMIT",
      drone: { state: "landed" },
    });
    expect(commands.safetyRejections()).toBe(1);
  });

  it("explains a command given at the wrong moment", async () => {
    const { call } = await connect();
    expect(await call("land")).toMatchObject({ ok: false, code: "INVALID_STATE" });
  });

  it("refuses malformed arguments before they reach the drone", async () => {
    const { raw, sim } = await connect();
    const result = await raw("takeoff", { altitude_m: "high" });
    expect(result.isError).toBe(true);
    expect(sim.trace().entries.some((e) => e.type === "command")).toBe(false);
  });

  it("reads an empty battery without dividing by zero", async () => {
    const { call } = await connect({
      drone: { home: { x: 1000, y: 150 }, initialEnergyWh: 0.001 },
    });
    expect(await call("read_battery")).toMatchObject({ ok: true, battery_percent: 0 });
    expect(await call("takeoff", { altitude_m: 30 })).toMatchObject({ code: "BATTERY_LOW" });
  });
});

describe("stdio", () => {
  it("runs as a separate process and saves the trace of the mission", async () => {
    const dir = mkdtempSync(join(tmpdir(), "ecodrone-"));
    try {
      const file = join(dir, "mission.jsonl");
      const main = join(import.meta.dirname, "../src/main.ts");
      const client = new Client({ name: "test", version: "0.0.0" });
      await client.connect(
        new StdioClientTransport({
          command: process.execPath,
          args: ["--import", import.meta.resolve("tsx"), main, "--seed", "7", "--trace", file],
          stderr: "ignore",
        }),
      );
      const { tools } = await client.listTools();
      expect(tools.map((t) => t.name)).toContain("takeoff");
      const result = await client.callTool({ name: "takeoff", arguments: { altitude_m: 30 } });
      expect(result.isError).toBe(false);
      await client.close();

      const trace = parseTrace(readFileSync(file, "utf8"));
      expect(trace.header.seed).toBe(7);
      expect(traceToJsonl(recreate(trace).trace())).toBe(traceToJsonl(trace));
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 30_000);
});
