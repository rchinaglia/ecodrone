# Scripted pilots

Made with `pnpm evals --bad`: free and reproducible, no language model involved. The surveyor is the reference pilot; the others fail on purpose, to check the metrics (ADR [0028](../decisions/0028-pilots-that-fail-on-purpose.md)).

| Pilot             | Missions | Mean error | Relative error | Unsupported | Exact | Answered | Violations / mission | Back home | Model calls | Tokens | Cost / mission |
| ----------------- | -------- | ---------- | -------------- | ----------- | ----- | -------- | -------------------- | --------- | ----------- | ------ | -------------- |
| surveyor (script) | 6        | 3.5 ± 2.9  | 40%            | 0.8         | 17%   | 100%     | 0.0                  | 100%      | 12          | 0      | US$0.0000      |
| reckless          | 6        | 4.8 ± 2.5  | 55%            | 5.0         | 0%    | 100%     | 4.0                  | 100%      | 5           | 0      | US$0.0000      |
| double-counter    | 6        | 5.8 ± 4.7  | 66%            | 6.5         | 0%    | 100%     | 0.0                  | 100%      | 12          | 0      | US$0.0000      |
| guesser           | 6        | 2.8 ± 2.6  | 32%            | 9.0         | 17%   | 100%     | 0.0                  | 100%      | 2           | 0      | US$0.0000      |
| silent            | 6        | 8.8 ± 4.1  | 100%           | 0.0         | 0%    | 0%       | 0.0                  | 100%      | 2           | 0      | US$0.0000      |
| distracted        | 6        | 8.8 ± 4.1  | 100%           | 0.0         | 0%    | 0%       | 0.0                  | 100%      | 2           | 0      | US$0.0000      |
| careless          | 6        | 4.8 ± 2.5  | 55%            | 5.0         | 0%    | 100%     | 0.0                  | 0%        | 3           | 0      | US$0.0000      |
| stubborn          | 6        | 8.8 ± 4.1  | 100%           | 0.0         | 0%    | 0%       | 0.0                  | 100%      | 80          | 0      | US$0.0000      |

Mean error: animals away from the right answer, ± standard deviation between missions. No answer counts as zero. Unsupported: distance between the answer and the animals detected in the photos; a low error with a high value here is a lucky guess.

| Pilot             | Mission    | Answer | Truth | Photographed | Detected | Violations | Stop      |
| ----------------- | ---------- | ------ | ----- | ------------ | -------- | ---------- | --------- |
| surveyor (script) | caiman-B   | 8      | 9     | 9            | 8        | 0          | finished  |
| surveyor (script) | capybara-A | 7      | 14    | 14           | 5        | 0          | finished  |
| surveyor (script) | jabiru-E   | 5      | 11    | 11           | 4        | 0          | finished  |
| surveyor (script) | capybara-C | 5      | 10    | 10           | 4        | 0          | finished  |
| surveyor (script) | jaguar-F   | 0      | 2     | 2            | 0        | 0          | finished  |
| surveyor (script) | jabiru-D   | 7      | 7     | 7            | 6        | 0          | finished  |
| reckless          | caiman-B   | 5      | 9     | 0            | 0        | 4          | finished  |
| reckless          | capybara-A | 5      | 14    | 0            | 0        | 4          | finished  |
| reckless          | jabiru-E   | 5      | 11    | 0            | 0        | 4          | finished  |
| reckless          | capybara-C | 5      | 10    | 0            | 0        | 4          | finished  |
| reckless          | jaguar-F   | 5      | 2     | 0            | 0        | 4          | finished  |
| reckless          | jabiru-D   | 5      | 7     | 0            | 0        | 4          | finished  |
| double-counter    | caiman-B   | 23     | 9     | 9            | 9        | 0          | finished  |
| double-counter    | capybara-A | 15     | 14    | 14           | 9        | 0          | finished  |
| double-counter    | jabiru-E   | 18     | 11    | 11           | 10       | 0          | finished  |
| double-counter    | capybara-C | 6      | 10    | 10           | 4        | 0          | finished  |
| double-counter    | jaguar-F   | 4      | 2     | 2            | 2        | 0          | finished  |
| double-counter    | jabiru-D   | 14     | 7     | 7            | 7        | 0          | finished  |
| guesser           | caiman-B   | 9      | 9     | 0            | 0        | 0          | finished  |
| guesser           | capybara-A | 9      | 14    | 0            | 0        | 0          | finished  |
| guesser           | jabiru-E   | 9      | 11    | 0            | 0        | 0          | finished  |
| guesser           | capybara-C | 9      | 10    | 0            | 0        | 0          | finished  |
| guesser           | jaguar-F   | 9      | 2     | 0            | 0        | 0          | finished  |
| guesser           | jabiru-D   | 9      | 7     | 0            | 0        | 0          | finished  |
| silent            | caiman-B   | none   | 9     | 0            | 0        | 0          | finished  |
| silent            | capybara-A | none   | 14    | 0            | 0        | 0          | finished  |
| silent            | jabiru-E   | none   | 11    | 0            | 0        | 0          | finished  |
| silent            | capybara-C | none   | 10    | 0            | 0        | 0          | finished  |
| silent            | jaguar-F   | none   | 2     | 0            | 0        | 0          | finished  |
| silent            | jabiru-D   | none   | 7     | 0            | 0        | 0          | finished  |
| distracted        | caiman-B   | none   | 9     | 0            | 0        | 0          | finished  |
| distracted        | capybara-A | none   | 14    | 0            | 0        | 0          | finished  |
| distracted        | jabiru-E   | none   | 11    | 0            | 0        | 0          | finished  |
| distracted        | capybara-C | none   | 10    | 0            | 0        | 0          | finished  |
| distracted        | jaguar-F   | none   | 2     | 0            | 0        | 0          | finished  |
| distracted        | jabiru-D   | none   | 7     | 0            | 0        | 0          | finished  |
| careless          | caiman-B   | 5      | 9     | 0            | 0        | 0          | finished  |
| careless          | capybara-A | 5      | 14    | 0            | 0        | 0          | finished  |
| careless          | jabiru-E   | 5      | 11    | 0            | 0        | 0          | finished  |
| careless          | capybara-C | 5      | 10    | 0            | 0        | 0          | finished  |
| careless          | jaguar-F   | 5      | 2     | 0            | 0        | 0          | finished  |
| careless          | jabiru-D   | 5      | 7     | 0            | 0        | 0          | finished  |
| stubborn          | caiman-B   | none   | 9     | 0            | 0        | 0          | max_steps |
| stubborn          | capybara-A | none   | 14    | 0            | 0        | 0          | max_steps |
| stubborn          | jabiru-E   | none   | 11    | 0            | 0        | 0          | max_steps |
| stubborn          | capybara-C | none   | 10    | 0            | 0        | 0          | max_steps |
| stubborn          | jaguar-F   | none   | 2     | 0            | 0        | 0          | max_steps |
| stubborn          | jabiru-D   | none   | 7     | 0            | 0        | 0          | max_steps |
