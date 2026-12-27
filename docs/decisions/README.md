# Architecture Decision Records

Short records of the architecture decisions that shape EcoDrone: what was decided, why, and what was rejected. Small, easily reversible choices are not recorded here.

Each record has four sections: **Context**, **Decision**, **Alternatives considered**, **Consequences**. Records are not rewritten; a later decision that changes an earlier one gets a new record that supersedes it. Start new records from [template.md](template.md).

| #    | Decision                                                                                                     | Status   | Step |
| ---- | ------------------------------------------------------------------------------------------------------------ | -------- | ---- |
| 0001 | [TypeScript 6.0 instead of 7](0001-typescript-6-instead-of-7.md)                                             | Accepted | 1    |
| 0002 | [Determinism enforced by lint in `core`](0002-lint-enforced-determinism.md)                                  | Accepted | 1    |
| 0003 | [LF line endings everywhere](0003-lf-line-endings.md)                                                        | Accepted | 1    |
| 0004 | [No `exactOptionalPropertyTypes`](0004-no-exact-optional-property-types.md)                                  | Accepted | 1    |
| 0005 | [GitHub Actions pinned by commit SHA](0005-actions-pinned-by-sha.md)                                         | Accepted | 2    |
| 0006 | [CI matrix on Node 22 and 24](0006-ci-node-matrix.md)                                                        | Accepted | 2    |
| 0007 | [xoshiro128\*\* RNG with derived streams](0007-xoshiro-rng-derived-streams.md)                               | Accepted | 3    |
| 0008 | [Fixed-step clock in integer milliseconds](0008-integer-millisecond-clock.md)                                | Accepted | 3    |
| 0009 | [Local planar map with terrain patches](0009-local-planar-map-with-terrain-patches.md)                       | Accepted | 4    |
| 0010 | [Conservative no-fly geometry](0010-conservative-no-fly-geometry.md)                                         | Accepted | 4    |
| 0011 | [Kinematic drone as an explicit state machine](0011-kinematic-drone-state-machine.md)                        | Accepted | 5    |
| 0012 | [Agent-caused errors are values; programming errors throw](0012-agent-errors-as-values.md)                   | Accepted | 5    |
| 0013 | [Wind as a pure function of time, with autopilot compensation](0013-wind-model-and-compensation.md)          | Accepted | 6    |
| 0014 | [Battery model, return reserve and automatic return-to-home](0014-battery-reserve-and-return-home.md)        | Accepted | 7    |
| 0015 | [Habitat-bound animals, one sector each](0015-habitat-bound-animals.md)                                      | Accepted | 8    |
| 0016 | [Validated scenarios, one simulation facade and a JSONL trace](0016-scenario-simulation-and-trace.md)        | Accepted | 9    |
| 0017 | [A minimal viewer that replays traces](0017-minimal-replay-viewer.md)                                        | Accepted | 10   |
| 0018 | [One camera definition and an imperfect sensor](0018-camera-and-sensor-model.md)                             | Accepted | 11   |
| 0019 | [A command layer that enforces and records the safety rules](0019-command-layer-and-safety-rules.md)         | Accepted | 12   |
| 0020 | [Piloted mode: a person flies through the agent's command layer](0020-piloted-mode.md)                       | Accepted | 19   |
| 0021 | [The ground truth has its own entry point](0021-truth-api-with-its-own-entry-point.md)                       | Accepted | 13   |
| 0022 | [The MCP server is a thin translator over the command layer](0022-mcp-server-over-the-command-layer.md)      | Accepted | 14   |
| 0023 | [Survey tools: enough to plan coverage, and tested against leaks](0023-survey-tools-and-leak-tests.md)       | Accepted | 15   |
| 0024 | [One small interface between the agent and any language model](0024-chat-model-interface.md)                 | Accepted | 16   |
| 0025 | [The agent is a plain loop with hard limits](0025-agent-loop-with-limits.md)                                 | Accepted | 17   |
| 0026 | [`pnpm mission` flies with the simulator in another process](0026-mission-command-with-two-processes.md)     | Accepted | 18   |
| 0027 | [Every pilot is scored by the same function, from the trace](0027-evals-scored-from-the-trace.md)            | Accepted | 20   |
| 0028 | [Pilots that fail on purpose, and the metric they forced us to add](0028-pilots-that-fail-on-purpose.md)     | Accepted | 21   |
| 0029 | [Real models run once a month, never on pull requests](0029-scheduled-evals-with-a-real-model.md)            | Accepted | 22   |
| 0030 | [The sensor's luck belongs to the viewpoint, not to the photo](0030-sensor-luck-belongs-to-the-viewpoint.md) | Accepted | 23   |
| 0031 | [A step limit that fits a survey, and that the agent knows](0031-step-limit-the-agent-knows.md)              | Accepted | 23   |
| 0032 | [Patience with busy models, and the real reason of a failure](0032-patience-with-busy-models.md)             | Accepted | 23   |
| 0033 | [The instructions ask for everything the evals measure](0033-ask-for-what-is-measured.md)                    | Accepted | 23   |
| 0034 | [The evals measure how much of the sector was photographed](0034-photographed-area-metric.md)                | Accepted | 23   |
| 0035 | [Missions that no constant guess can pass](0035-missions-that-no-constant-guess-can-pass.md)                 | Accepted | 23   |
