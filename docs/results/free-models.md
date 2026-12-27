# First evals with a real model

Made on 2026-12-24 with `pnpm evals --real --model nvidia/nemotron-3.5-lightning:free --budget 0.60`, one flight per mission, US$0. The missions were flown twice, before and after a change in the instructions ([ADR 0033](../decisions/0033-ask-for-what-is-measured.md)): return home, and say how much of the sector was photographed. The reference is the script of [scripted.md](scripted.md).

These are the first six missions of the set. The other six ([ADR 0035](../decisions/0035-missions-that-no-constant-guess-can-pass.md)) were added later, and this model has not flown them.

| Pilot                                                  | Missions | Mean error | Unsupported | Violations / mission | Back home | Model calls (total) |
| ------------------------------------------------------ | -------- | ---------- | ----------- | -------------------- | --------- | ------------------- |
| surveyor (script)                                      | 6        | 4.7 ± 3.4  | 0.7         | 0.0                  | 100%      | -                   |
| `nvidia/nemotron-3.5-lightning:free`, old instructions | 6        | 8.8 ± 4.1  | 0.0         | 0.0                  | 0%        | 157                 |
| `nvidia/nemotron-3.5-lightning:free`, new instructions | 6        | 8.8 ± 4.1  | 0.0         | 0.2                  | 83%       | 158                 |

| Mission    | Truth | Answer (old / new) | Photos (old / new) | Area photographed (old / new) | Area the model claimed (new) | Battery left (old / new) |
| ---------- | ----- | ------------------ | ------------------ | ----------------------------- | ---------------------------- | ------------------------ |
| caiman-B   | 9     | 0 / 0              | 5 / 6              | 1.1% / 1.4%                   | 1.7%                         | 65% / 82%                |
| capybara-A | 14    | 0 / 0              | 6 / 7              | 0.5% / 2.5%                   | **18%**                      | 79% / 78%                |
| jabiru-E   | 11    | 0 / 0              | 8 / 6              | 0.5% / 1.5%                   | 3.5%                         | 69% / 56%                |
| capybara-C | 10    | 0 / 0              | 7 / 5              | 1.3% / 0.9%                   | 1.7%                         | 69% / 64%                |
| jaguar-F   | 2     | 0 / 0              | 6 / 11             | 0.3% / 1.1%                   | 2.3%                         | 44% / 45%                |
| jabiru-D   | 7     | 0 / 0              | 8 / 4              | 0.7% / 0.3%                   | 0.6%                         | 60% / 72%                |

Area photographed: the "sector photographed" metric of [ADR 0034](../decisions/0034-photographed-area-metric.md), measured from the traces of these flights. The reference pilot photographs 97% on average. No animal was in any photo of these twelve flights.

## What it shows

- **The system works with a real model.** Twelve missions of twelve finished, with no provider failure.
- **The instructions fixed the reporting, not the survey.** The model now goes home and says that it saw very little. It still photographs about 1% of a sector (0.8% on average before, 1.3% after) and lands with half the battery or more in most missions.
- **What a model says about its own work has to be checked.** It claimed 18% of coverage in a flight that covered 2.5%.
- **One wrong digit is enough to lose the way home.** In jaguar-F, home is at (1000, 150) and the model flew to (1000, 1500), landing 1350 m away. On the way it tried to cross a no-fly zone, and the rule refused it.

## Limits of this result

- One model, a free one, and one flight per mission with each version of the instructions. It says nothing about stronger models.
- Results change from flight to flight: in an earlier single flight of caiman-B, with the mission in English and the old instructions, the same model took 10 photos, found 1 caiman of 9 and returned home.
