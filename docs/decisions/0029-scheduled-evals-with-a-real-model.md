# 0029. Real models run once a month, never on pull requests

- Status: Accepted, amended by 0035
- Date: 2026-12-23
- Step: 22

## Context

Pull requests are tested with the fake model, for free. The behavior of a real model also has to be followed over time, but every run costs money and the total credit is US$5.

## Decision

- **A separate workflow**, once a month and by hand. Three missions, at most US$0.10 each and US$0.30 per run, so a year of scheduled runs costs at most US$3.60.
- **Never on pull requests.** A pull request could change the code that uses the key.
- **The key is a repository secret**, and exists only in the two steps that need it: the check and the evals. The model's name is a repository variable, visible and easy to change.
- **Without the secret, the run ends with a notice.** Adding it is what turns the evals on.
- **The report goes to the run's summary**, and the traces and logs are kept as an artifact for 90 days, also when a mission fails.
- **The run fails only when something is broken** (provider, server or budget), not when the model does badly. A bad score is a result.

## Alternatives considered

- **Real evals on every pull request**: expensive, noisy and unsafe for the key.
- **Weekly**: up to US$15.60 a year, above the limit.
- **Failing below a minimum score**: with three missions, normal variation would trigger false alarms.
- **Committing each report to the repository**: the workflow would need permission to write.

## Consequences

- **Not run yet**: it needs the secret, and GitHub only schedules workflows that are on the default branch.
- Three missions a month show if something broke, not small differences in quality.
- GitHub disables scheduled workflows of public repositories after 60 days without activity.
- The whole path was exercised locally with a fake network.
