# 0003. LF line endings everywhere

- Status: Accepted
- Date: 2026-12-15
- Step: 1

## Context

Development happens on Windows and CI runs on Linux. With Git's default `core.autocrlf` behavior on Windows, the same file can have CRLF locally and LF in CI. The engine will hash mission traces (step 9) and compare files byte for byte, so line endings must not depend on the machine.

## Decision

`.gitattributes` sets `* text=auto eol=lf`: text files are LF in the repository and in every working tree. Windows scripts (`*.cmd`, `*.bat`, `*.ps1`) keep CRLF, and known binary formats are marked `binary`. `.editorconfig` also sets `end_of_line = lf` so that editors agree.

## Alternatives considered

- **Rely on each developer's `core.autocrlf`** — machine-dependent and invisible in review.
- **CRLF in the working tree, LF in the repository** — fixtures read from disk would differ between Windows and Linux.

## Consequences

- Identical bytes and hashes on every platform; no line-ending noise in diffs.
- New binary formats must be added to `.gitattributes` so that Git does not try to normalize them.
