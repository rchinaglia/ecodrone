# 0005. GitHub Actions pinned by commit SHA

- Status: Accepted
- Date: 2026-12-15
- Step: 2

## Context

CI runs third-party code: `actions/checkout` and `actions/setup-node`. A tag such as `@v7` can be moved to point at different code. If an action repository is compromised, every workflow that uses the tag runs the new code.

## Decision

Reference each action by its full commit SHA, with the version in a trailing comment:

```yaml
- uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
```

The workflow also runs with `permissions: contents: read`.

## Alternatives considered

- **Major tag (`@v7`)** — readable and receives patches automatically, but trusts the tag never to be moved to bad code.
- **Exact tag (`@v7.0.1`)** — still mutable.

## Consequences

- CI code changes only through a visible diff in this repository.
- Updates are manual. A Dependabot configuration for `github-actions` can automate this later, and it keeps both the SHA and the comment up to date.
