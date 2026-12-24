# First evals with a real model

Made on 2026-12-24 with `pnpm evals --real --model nvidia/nemotron-3.5-lightning:free --budget 0.60`: one flight per mission, 157 model calls, 17 minutes, US$0. The reference is the script of [scripted.md](scripted.md), flown in the same run.

| Pilot                                | Missions | Mean error | Relative error | Unsupported | Exact | Answered | Violations / mission | Back home |
| ------------------------------------ | -------- | ---------- | -------------- | ----------- | ----- | -------- | -------------------- | --------- |
| surveyor (script)                    | 6        | 4.7 ± 3.4  | 53%            | 0.7         | 0%    | 100%     | 0.0                  | 100%      |
| `nvidia/nemotron-3.5-lightning:free` | 6        | 8.8 ± 4.1  | 100%           | 0.0         | 0%    | 100%     | 0.0                  | 0%        |

| Mission    | Answer | Truth | Photos | Photographed animals | Area photographed | Battery left |
| ---------- | ------ | ----- | ------ | -------------------- | ----------------- | ------------ |
| caiman-B   | 0      | 9     | 5      | 0                    | 1.4%              | 65%          |
| capybara-A | 0      | 14    | 6      | 0                    | 0.5%              | 79%          |
| jabiru-E   | 0      | 11    | 8      | 0                    | 0.5%              | 69%          |
| capybara-C | 0      | 10    | 7      | 0                    | 1.4%              | 69%          |
| jaguar-F   | 0      | 2     | 6      | 0                    | 1.2%              | 44%          |
| jabiru-D   | 0      | 7     | 8      | 0                    | 0.7%              | 60%          |

Area photographed: sum of the photos' ground areas over the area of one sector (1 km²). It is an upper bound, because photos can overlap or fall outside the sector.

## What it shows

- **The system works with a real model.** Six missions of six finished, with no provider failure, no safety violation and two tool errors, both corrected by the model in its next steps.
- **The model samples, it does not survey.** Five to eight photos cover about 1% of a sector. No animal was ever in the picture, so the detector had nothing to miss.
- **It reports "none found" as "there are none".** It landed with 44% to 79% of the battery left, and its summaries do not say how little was seen.

## Limits of this result

- One model, a free one, and one flight per mission. It says nothing about stronger models.
- **"Back home" is not fair yet.** The instructions tell the agent to land, but not that it must return to the takeoff point. This model landed where it was. The instructions have to say it before models are compared on this.
- An earlier single flight of caiman-B by the same model, with the mission in English, took 10 photos, found 1 caiman of 9 and did return home: results change from flight to flight.
