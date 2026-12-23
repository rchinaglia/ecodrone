// @ts-check
import js from "@eslint/js";
import tseslint from "typescript-eslint";

const DETERMINISM =
  "core must be deterministic: use the seeded RNG and the simulation clock instead.";

const TRUTH = "the server and the agent must never reach the ground truth: use Commands.";

export default tseslint.config(
  { ignores: ["**/node_modules/", "**/dist/", "**/coverage/"] },
  js.configs.recommended,
  ...tseslint.configs.strictTypeChecked,
  {
    languageOptions: {
      parserOptions: {
        projectService: { allowDefaultProject: ["eslint.config.js"] },
        tsconfigRootDir: import.meta.dirname,
      },
    },
  },
  {
    files: ["**/*.js"],
    ...tseslint.configs.disableTypeChecked,
  },
  {
    // Determinism: the engine gets randomness only from its seeded RNG and time only
    // from the clock passed in. Any hidden source of entropy or wall-clock time breaks
    // "same seed, same mission" and therefore the evals.
    files: ["packages/core/src/**/*.ts"],
    rules: {
      "no-restricted-properties": [
        "error",
        { object: "Math", property: "random", message: DETERMINISM },
        { object: "Date", property: "now", message: DETERMINISM },
        { object: "performance", property: "now", message: DETERMINISM },
        { object: "crypto", property: "getRandomValues", message: DETERMINISM },
        { object: "crypto", property: "randomUUID", message: DETERMINISM },
      ],
      "no-restricted-syntax": [
        "error",
        { selector: "NewExpression[callee.name='Date']", message: DETERMINISM },
        { selector: "CallExpression[callee.name='Date']", message: DETERMINISM },
      ],
      "no-restricted-globals": [
        "error",
        ...["window", "document", "navigator", "localStorage", "requestAnimationFrame"].map(
          (name) => ({ name, message: "core runs without a browser: no DOM globals." }),
        ),
        ...["setTimeout", "setInterval", "setImmediate", "queueMicrotask"].map((name) => ({
          name,
          message: "core advances time only through step(dt), never through real timers.",
        })),
      ],
    },
  },
  {
    // The answer key stays out of reach of whoever flies. Only the server's entry point,
    // which creates the world and saves the trace, may hold a Simulation.
    files: ["packages/mcp-server/src/**/*.ts", "packages/agent/src/**/*.ts"],
    ignores: ["packages/mcp-server/src/main.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          paths: [
            { name: "@ecodrone/core/truth", message: TRUTH },
            {
              name: "@ecodrone/core",
              importNames: ["Simulation", "createSim", "recreate", "traceToJsonl", "parseTrace"],
              message: TRUTH,
            },
          ],
          patterns: [{ group: ["**/core/src/**"], message: TRUTH }],
        },
      ],
    },
  },
);
