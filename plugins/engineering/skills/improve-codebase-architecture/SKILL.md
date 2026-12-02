---
name: improve-codebase-architecture
description: >-
  Find evidence-backed architectural deepening opportunities in a codebase: refactoring candidates,
  better module design, simpler interfaces, and stronger testability.
license: MIT
metadata:
  original_author: Matt Pocock
  original_source: https://github.com/mattpocock/skills/tree/e9fcdf95b402d360f90f1db8d776d5dd450f9234/skills/engineering/improve-codebase-architecture
  upstream_reviewed: 5863806dd4e15c63174bee4e7515a4256792ecfa
disable-model-invocation: true
argument-hint: "[scope]"
---

# Improve codebase architecture

Find architectural friction and propose deepening opportunities: changes that put more useful
behavior behind simpler interfaces and improve locality, leverage, testability, and navigation.

Load `engineering:codebase-design` before scanning, and use its vocabulary, deletion test, and seam
rules throughout this workflow.

## Outcome

Produce a prioritized, repository-grounded architecture review or a concrete plan for one selected
refactor. The first pass is analysis-only apart from decision records written under
`engineering:decision-records` and candidate records, unless the user explicitly requests
implementation.

## Scope before scanning

Deepening pays off where future change is likely. Choose the review area before searching:

1. Use the module, subsystem, pain point, or path named by the user.
2. Otherwise apply the read step in [CANDIDATES.md](../../references/CANDIDATES.md), kind
   `architecture`, to the repository and take the area from a candidate whose revisit trigger fired.
3. Otherwise rank files by change frequency over recent history (for example
   `git log --since='6 months ago' --name-only --pretty=format:`) and start with the top hot spots.
4. Widen only when changes are scattered or evidence shows the initial area depends on a broader
   architectural problem.

## Explore

Read `AGENTS.md ## Ubiquitous language`, repository guidance, nearby docs, code, callers, and tests.
Apply `engineering:decision-records` to read the decision records that touch the scoped area; a
candidate that contradicts one surfaces only under that skill's conflict rule. Apply the read step
in [CANDIDATES.md](../../references/CANDIDATES.md) to the scoped area, so a candidate whose revisit
trigger fired enters this pass. Follow concrete friction:

- understanding one concept requires bouncing through many shallow modules;
- caller knowledge, bugs, or policy are duplicated across a cluster;
- a seam is missing at real variation or added where nothing varies;
- tests reach through interfaces or depend on private structure;
- one logical change repeatedly causes scattered edits;
- several modules in a flat directory serve one concept while outside callers use a small share of
  their exports;
- code names conflict with durable domain language.

Tie every candidate to specific files, callers, tests, history, or observed navigation friction.
Pattern preference without repository evidence is not a finding.

## Present candidates

For each candidate include:

- files and modules involved;
- observed friction and evidence;
- proposed responsibility and seam change in plain language;
- benefits to locality, leverage, callers, and tests;
- approximate refactor size and the specific future change it makes cheaper;
- risks, compatibility or migration costs, and uncertainty.

Do not propose a detailed interface during the first pass. Ask which candidate the user wants to
explore or implement. If the user declines a candidate for a reason a later pass would need in order
not to re-propose it, apply `engineering:decision-records` to record the decision.

## Resolve a selected candidate

For the selected candidate, make explicit:

- behavior that belongs behind the interface;
- knowledge callers should lose, and knowledge any caller or intermediary gains;
- dependencies and adapter strategy;
- invariants, errors, ordering, configuration, and performance that remain part of the interface.
  When the refactor splits an operation that several values came from into narrower operations, name
  for each affected caller the values that must still come from one snapshot or transaction, how
  failures aggregate, and the operation lifetime the caller depends on;
- observable behavior the refactor changes, each named as a defect it corrects or an intentional
  change, and whether it lands with the refactor or in its own commit;
- tests that should survive the refactor, the interface each attaches to after the seam moves,
  chosen by the Test migration section of `codebase-design` DEEPENING.md, a surviving test for each
  invariant named above, and for each group of values that must share one snapshot or transaction a
  test that proves they do;
- durable concepts the refactor introduces or renames, with proposed
  `AGENTS.md ## Ubiquitous language` entries when a name is new or collides with an existing term;
- migration and compatibility constraints.

When the remaining choices are user-owned decisions, recommend an explicit invocation of the
manual-only skill `engineering:grill-me`.

## Completion

End with either a prioritized architecture review and next decision, or an implementation-ready plan
for the selected candidate with validation steps. Stop when every candidate is tied to specific
files, callers, tests, or history, and no unexamined hot spot from the scoped area remains.

When the session also implements the selected candidate, demonstrate each claimed benefit before
finishing: a test that exercises the new seam, caller knowledge that no longer exists, or an
equivalent observable change. A benefit that cannot be demonstrated is a risk to report, not a
result. Then apply `engineering:review-changes` over the session's changes with the resolved
candidate as the intent source, and hand off test debt that remains outside the migrated tests by
noting it in the completion report and recommending an explicit invocation of the manual-only skill
`engineering:improve-codebase-tests`.

Record each deferred candidate, and each candidate the user declined for a reason that earned no
decision record, through the write step in [CANDIDATES.md](../../references/CANDIDATES.md), so a
later architecture pass builds on it instead of re-deriving it.
