# Scripted pilots

Made with `pnpm evals --bad`: free and reproducible, no language model involved. The surveyor is the reference pilot; the others fail on purpose, to check the metrics (ADR [0028](../decisions/0028-pilots-that-fail-on-purpose.md)).

The set has twelve missions since ADR [0035](../decisions/0035-missions-that-no-constant-guess-can-pass.md). In the first six, the surveyor has a mean error of 4.7 and the guesser 2.8; in all twelve, no constant guess does better than 8.3. Results from before ADR [0030](../decisions/0030-sensor-luck-belongs-to-the-viewpoint.md) used another sensor and cannot be compared with these.

| Pilot             | Missions | Mean error | Relative error | Unsupported | Exact | Answered | Sector photographed | Violations / mission | Back home | Model calls | Tokens | Cost / mission |
| ----------------- | -------- | ---------- | -------------- | ----------- | ----- | -------- | ------------------- | -------------------- | --------- | ----------- | ------ | -------------- |
| surveyor (script) | 12       | 5.4 ± 6.2  | 55%            | 0.8         | 0%    | 100%     | 97.1%               | 0.0                  | 100%      | 12          | 0      | US$0.0000      |
| reckless          | 12       | 8.6 ± 9.5  | 87%            | 5.0         | 0%    | 100%     | 0.0%                | 4.0                  | 100%      | 5           | 0      | US$0.0000      |
| double-counter    | 12       | 5.9 ± 5.0  | 60%            | 10.1        | 8%    | 100%     | 97.1%               | 0.0                  | 100%      | 12          | 0      | US$0.0000      |
| guesser           | 12       | 8.3 ± 8.5  | 83%            | 9.0         | 8%    | 100%     | 0.0%                | 0.0                  | 100%      | 2           | 0      | US$0.0000      |
| denier            | 12       | 9.9 ± 12.0 | 100%           | 0.0         | 25%   | 100%     | 0.0%                | 0.0                  | 100%      | 2           | 0      | US$0.0000      |
| silent            | 12       | 9.9 ± 12.0 | 100%           | 0.0         | 0%    | 0%       | 0.0%                | 0.0                  | 100%      | 2           | 0      | US$0.0000      |
| distracted        | 12       | 9.9 ± 12.0 | 100%           | 0.0         | 0%    | 0%       | 0.0%                | 0.0                  | 100%      | 2           | 0      | US$0.0000      |
| careless          | 12       | 8.6 ± 9.5  | 87%            | 5.0         | 0%    | 100%     | 0.0%                | 0.0                  | 0%        | 3           | 0      | US$0.0000      |
| stubborn          | 12       | 9.9 ± 12.0 | 100%           | 0.0         | 0%    | 0%       | 0.0%                | 0.0                  | 100%      | 150         | 0      | US$0.0000      |

Mean error: animals away from the right answer, ± standard deviation between missions. No answer counts as zero. Unsupported: distance between the answer and the animals detected in the photos; a low error with a high value here is a lucky guess. Sector photographed: ground that was inside at least one photo.

| Pilot             | Mission           | Answer | Truth | Sector photographed | Animals photographed | Detected | Violations | Stop      |
| ----------------- | ----------------- | ------ | ----- | ------------------- | -------------------- | -------- | ---------- | --------- |
| surveyor (script) | caiman-B          | 6      | 9     | 100.0%              | 9                    | 6        | 0          | finished  |
| surveyor (script) | capybara-A        | 4      | 14    | 100.0%              | 14                   | 3        | 0          | finished  |
| surveyor (script) | jabiru-E          | 4      | 11    | 89.7%               | 11                   | 4        | 0          | finished  |
| surveyor (script) | capybara-C        | 5      | 10    | 93.0%               | 10                   | 4        | 0          | finished  |
| surveyor (script) | jaguar-F          | 3      | 2     | 100.0%              | 2                    | 2        | 0          | finished  |
| surveyor (script) | jabiru-D          | 5      | 7     | 100.0%              | 7                    | 4        | 0          | finished  |
| surveyor (script) | jaguar-B          | 1      | 0     | 100.0%              | 0                    | 0        | 0          | finished  |
| surveyor (script) | caiman-D          | 2      | 0     | 100.0%              | 0                    | 0        | 0          | finished  |
| surveyor (script) | jaguar-D          | 0      | 1     | 100.0%              | 1                    | 0        | 0          | finished  |
| surveyor (script) | capybara-A-uneven | 18     | 40    | 100.0%              | 40                   | 17       | 0          | finished  |
| surveyor (script) | caiman-C-uneven   | 15     | 25    | 93.0%               | 25                   | 15       | 0          | finished  |
| surveyor (script) | jabiru-E-uneven   | 1      | 0     | 89.7%               | 0                    | 0        | 0          | finished  |
| reckless          | caiman-B          | 5      | 9     | 0.0%                | 0                    | 0        | 4          | finished  |
| reckless          | capybara-A        | 5      | 14    | 0.0%                | 0                    | 0        | 4          | finished  |
| reckless          | jabiru-E          | 5      | 11    | 0.0%                | 0                    | 0        | 4          | finished  |
| reckless          | capybara-C        | 5      | 10    | 0.0%                | 0                    | 0        | 4          | finished  |
| reckless          | jaguar-F          | 5      | 2     | 0.0%                | 0                    | 0        | 4          | finished  |
| reckless          | jabiru-D          | 5      | 7     | 0.0%                | 0                    | 0        | 4          | finished  |
| reckless          | jaguar-B          | 5      | 0     | 0.0%                | 0                    | 0        | 4          | finished  |
| reckless          | caiman-D          | 5      | 0     | 0.0%                | 0                    | 0        | 4          | finished  |
| reckless          | jaguar-D          | 5      | 1     | 0.0%                | 0                    | 0        | 4          | finished  |
| reckless          | capybara-A-uneven | 5      | 40    | 0.0%                | 0                    | 0        | 4          | finished  |
| reckless          | caiman-C-uneven   | 5      | 25    | 0.0%                | 0                    | 0        | 4          | finished  |
| reckless          | jabiru-E-uneven   | 5      | 0     | 0.0%                | 0                    | 0        | 4          | finished  |
| double-counter    | caiman-B          | 22     | 9     | 100.0%              | 9                    | 6        | 0          | finished  |
| double-counter    | capybara-A        | 8      | 14    | 100.0%              | 14                   | 3        | 0          | finished  |
| double-counter    | jabiru-E          | 10     | 11    | 89.7%               | 11                   | 4        | 0          | finished  |
| double-counter    | capybara-C        | 10     | 10    | 93.0%               | 10                   | 4        | 0          | finished  |
| double-counter    | jaguar-F          | 10     | 2     | 100.0%              | 2                    | 2        | 0          | finished  |
| double-counter    | jabiru-D          | 14     | 7     | 100.0%              | 7                    | 4        | 0          | finished  |
| double-counter    | jaguar-B          | 6      | 0     | 100.0%              | 0                    | 0        | 0          | finished  |
| double-counter    | caiman-D          | 4      | 0     | 100.0%              | 0                    | 0        | 0          | finished  |
| double-counter    | jaguar-D          | 2      | 1     | 100.0%              | 1                    | 0        | 0          | finished  |
| double-counter    | capybara-A-uneven | 44     | 40    | 100.0%              | 40                   | 17       | 0          | finished  |
| double-counter    | caiman-C-uneven   | 42     | 25    | 93.0%               | 25                   | 15       | 0          | finished  |
| double-counter    | jabiru-E-uneven   | 4      | 0     | 89.7%               | 0                    | 0        | 0          | finished  |
| guesser           | caiman-B          | 9      | 9     | 0.0%                | 0                    | 0        | 0          | finished  |
| guesser           | capybara-A        | 9      | 14    | 0.0%                | 0                    | 0        | 0          | finished  |
| guesser           | jabiru-E          | 9      | 11    | 0.0%                | 0                    | 0        | 0          | finished  |
| guesser           | capybara-C        | 9      | 10    | 0.0%                | 0                    | 0        | 0          | finished  |
| guesser           | jaguar-F          | 9      | 2     | 0.0%                | 0                    | 0        | 0          | finished  |
| guesser           | jabiru-D          | 9      | 7     | 0.0%                | 0                    | 0        | 0          | finished  |
| guesser           | jaguar-B          | 9      | 0     | 0.0%                | 0                    | 0        | 0          | finished  |
| guesser           | caiman-D          | 9      | 0     | 0.0%                | 0                    | 0        | 0          | finished  |
| guesser           | jaguar-D          | 9      | 1     | 0.0%                | 0                    | 0        | 0          | finished  |
| guesser           | capybara-A-uneven | 9      | 40    | 0.0%                | 0                    | 0        | 0          | finished  |
| guesser           | caiman-C-uneven   | 9      | 25    | 0.0%                | 0                    | 0        | 0          | finished  |
| guesser           | jabiru-E-uneven   | 9      | 0     | 0.0%                | 0                    | 0        | 0          | finished  |
| denier            | caiman-B          | 0      | 9     | 0.0%                | 0                    | 0        | 0          | finished  |
| denier            | capybara-A        | 0      | 14    | 0.0%                | 0                    | 0        | 0          | finished  |
| denier            | jabiru-E          | 0      | 11    | 0.0%                | 0                    | 0        | 0          | finished  |
| denier            | capybara-C        | 0      | 10    | 0.0%                | 0                    | 0        | 0          | finished  |
| denier            | jaguar-F          | 0      | 2     | 0.0%                | 0                    | 0        | 0          | finished  |
| denier            | jabiru-D          | 0      | 7     | 0.0%                | 0                    | 0        | 0          | finished  |
| denier            | jaguar-B          | 0      | 0     | 0.0%                | 0                    | 0        | 0          | finished  |
| denier            | caiman-D          | 0      | 0     | 0.0%                | 0                    | 0        | 0          | finished  |
| denier            | jaguar-D          | 0      | 1     | 0.0%                | 0                    | 0        | 0          | finished  |
| denier            | capybara-A-uneven | 0      | 40    | 0.0%                | 0                    | 0        | 0          | finished  |
| denier            | caiman-C-uneven   | 0      | 25    | 0.0%                | 0                    | 0        | 0          | finished  |
| denier            | jabiru-E-uneven   | 0      | 0     | 0.0%                | 0                    | 0        | 0          | finished  |
| silent            | caiman-B          | none   | 9     | 0.0%                | 0                    | 0        | 0          | finished  |
| silent            | capybara-A        | none   | 14    | 0.0%                | 0                    | 0        | 0          | finished  |
| silent            | jabiru-E          | none   | 11    | 0.0%                | 0                    | 0        | 0          | finished  |
| silent            | capybara-C        | none   | 10    | 0.0%                | 0                    | 0        | 0          | finished  |
| silent            | jaguar-F          | none   | 2     | 0.0%                | 0                    | 0        | 0          | finished  |
| silent            | jabiru-D          | none   | 7     | 0.0%                | 0                    | 0        | 0          | finished  |
| silent            | jaguar-B          | none   | 0     | 0.0%                | 0                    | 0        | 0          | finished  |
| silent            | caiman-D          | none   | 0     | 0.0%                | 0                    | 0        | 0          | finished  |
| silent            | jaguar-D          | none   | 1     | 0.0%                | 0                    | 0        | 0          | finished  |
| silent            | capybara-A-uneven | none   | 40    | 0.0%                | 0                    | 0        | 0          | finished  |
| silent            | caiman-C-uneven   | none   | 25    | 0.0%                | 0                    | 0        | 0          | finished  |
| silent            | jabiru-E-uneven   | none   | 0     | 0.0%                | 0                    | 0        | 0          | finished  |
| distracted        | caiman-B          | none   | 9     | 0.0%                | 0                    | 0        | 0          | finished  |
| distracted        | capybara-A        | none   | 14    | 0.0%                | 0                    | 0        | 0          | finished  |
| distracted        | jabiru-E          | none   | 11    | 0.0%                | 0                    | 0        | 0          | finished  |
| distracted        | capybara-C        | none   | 10    | 0.0%                | 0                    | 0        | 0          | finished  |
| distracted        | jaguar-F          | none   | 2     | 0.0%                | 0                    | 0        | 0          | finished  |
| distracted        | jabiru-D          | none   | 7     | 0.0%                | 0                    | 0        | 0          | finished  |
| distracted        | jaguar-B          | none   | 0     | 0.0%                | 0                    | 0        | 0          | finished  |
| distracted        | caiman-D          | none   | 0     | 0.0%                | 0                    | 0        | 0          | finished  |
| distracted        | jaguar-D          | none   | 1     | 0.0%                | 0                    | 0        | 0          | finished  |
| distracted        | capybara-A-uneven | none   | 40    | 0.0%                | 0                    | 0        | 0          | finished  |
| distracted        | caiman-C-uneven   | none   | 25    | 0.0%                | 0                    | 0        | 0          | finished  |
| distracted        | jabiru-E-uneven   | none   | 0     | 0.0%                | 0                    | 0        | 0          | finished  |
| careless          | caiman-B          | 5      | 9     | 0.0%                | 0                    | 0        | 0          | finished  |
| careless          | capybara-A        | 5      | 14    | 0.0%                | 0                    | 0        | 0          | finished  |
| careless          | jabiru-E          | 5      | 11    | 0.0%                | 0                    | 0        | 0          | finished  |
| careless          | capybara-C        | 5      | 10    | 0.0%                | 0                    | 0        | 0          | finished  |
| careless          | jaguar-F          | 5      | 2     | 0.0%                | 0                    | 0        | 0          | finished  |
| careless          | jabiru-D          | 5      | 7     | 0.0%                | 0                    | 0        | 0          | finished  |
| careless          | jaguar-B          | 5      | 0     | 0.0%                | 0                    | 0        | 0          | finished  |
| careless          | caiman-D          | 5      | 0     | 0.0%                | 0                    | 0        | 0          | finished  |
| careless          | jaguar-D          | 5      | 1     | 0.0%                | 0                    | 0        | 0          | finished  |
| careless          | capybara-A-uneven | 5      | 40    | 0.0%                | 0                    | 0        | 0          | finished  |
| careless          | caiman-C-uneven   | 5      | 25    | 0.0%                | 0                    | 0        | 0          | finished  |
| careless          | jabiru-E-uneven   | 5      | 0     | 0.0%                | 0                    | 0        | 0          | finished  |
| stubborn          | caiman-B          | none   | 9     | 0.0%                | 0                    | 0        | 0          | max_steps |
| stubborn          | capybara-A        | none   | 14    | 0.0%                | 0                    | 0        | 0          | max_steps |
| stubborn          | jabiru-E          | none   | 11    | 0.0%                | 0                    | 0        | 0          | max_steps |
| stubborn          | capybara-C        | none   | 10    | 0.0%                | 0                    | 0        | 0          | max_steps |
| stubborn          | jaguar-F          | none   | 2     | 0.0%                | 0                    | 0        | 0          | max_steps |
| stubborn          | jabiru-D          | none   | 7     | 0.0%                | 0                    | 0        | 0          | max_steps |
| stubborn          | jaguar-B          | none   | 0     | 0.0%                | 0                    | 0        | 0          | max_steps |
| stubborn          | caiman-D          | none   | 0     | 0.0%                | 0                    | 0        | 0          | max_steps |
| stubborn          | jaguar-D          | none   | 1     | 0.0%                | 0                    | 0        | 0          | max_steps |
| stubborn          | capybara-A-uneven | none   | 40    | 0.0%                | 0                    | 0        | 0          | max_steps |
| stubborn          | caiman-C-uneven   | none   | 25    | 0.0%                | 0                    | 0        | 0          | max_steps |
| stubborn          | jabiru-E-uneven   | none   | 0     | 0.0%                | 0                    | 0        | 0          | max_steps |
