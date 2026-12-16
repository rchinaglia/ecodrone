import { describe, expect, it } from "vitest";
import { CORE_VERSION } from "../src/index.js";

describe("@ecodrone/core", () => {
  it("exports a semver version string", () => {
    expect(CORE_VERSION).toMatch(/^\d+\.\d+\.\d+$/);
  });
});
