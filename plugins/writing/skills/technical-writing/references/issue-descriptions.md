# Issue and ticket descriptions

Use this reference for bug reports, feature requests, and work-item descriptions in GitHub, Jira, or
another issue tracker. Follow the repository's or project's issue template when one exists,
preserving its required fields. Treat the items below as content checks, not a mandatory template.

## General rules

- Keep one independently actionable bug or work item per ticket; when a draft covers unrelated work,
  propose splitting it into linked tickets.
- Write a specific, searchable title naming the affected component or behavior ("Export fails on
  empty CSV", not "CSV bug").
- Separate observed facts from hypotheses or proposed fixes (for example under "Suspected cause" or
  "Proposed direction") so the implementer verifies instead of treating a guess as fact.
- Redact secrets, tokens, and sensitive user data; link to an access-controlled internal store when
  restricted details are needed.

## Bug report

- **Observed vs. expected behavior:** state the exact failure (error message, wrong output, or
  broken state) beside what should happen instead.
- **Reproduction steps:** give minimal numbered steps from a stated starting state so another reader
  can trigger the bug without guessing.
- **Environment and scope:** name only the versions, operating system, target runtime,
  configuration, or feature flags that affect reproduction.
- **Evidence:** include exact command output, log excerpts, stack traces, or a visual for UI bugs;
  link large logs instead of pasting walls of text.
- **Impact and workaround:** state what is blocked and any known temporary mitigation, when known.

## Feature, task, or improvement

- **Problem or need:** open with why the work matters before proposing an implementation.
- **Outcome and acceptance criteria:** state observable conditions that separate done from not-done;
  describe required behavior rather than implementation details unless a constraint fixes the
  approach.
- **Scope and non-goals:** name explicit exclusions so the implementer does not expand the ticket or
  guess at boundaries.
- **Context and dependencies:** link related tickets, design documents, or blocking work, and call
  out constraints or rollout risks (such as migrations or compatibility).
