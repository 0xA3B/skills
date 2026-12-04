---
name: improve-codebase-architecture
description: >-
  Find evidence-backed architectural deepening opportunities in a codebase: refactoring candidates,
  better module design, simpler interfaces, and stronger testability.
license: MIT
disable-model-invocation: true
argument-hint: "[scope]"
---

# Improve codebase architecture

Find architectural friction and propose deepening opportunities: changes that put more useful
behavior behind simpler interfaces and improve locality, leverage, testability, and navigation.

Load `engineering:codebase-design` before scanning, and use its vocabulary, deletion test, and
principles throughout this workflow.

## Outcome

Produce a prioritized, repository-grounded architecture review with a recommended batch of
candidates, a concrete plan for the selected batch, or an implemented and verified batch. Initial
analysis is read-only apart from decision records written under `engineering:decision-records` and
candidate records; edit repository files only after the user approves a batch for implementation.

## Scope before scanning

Deepening pays off where future change is likely. Choose the starting review area before searching:

1. Use the module, subsystem, pain point, or path named by the user.
2. Otherwise apply the read step in [CANDIDATES.md](../../references/CANDIDATES.md), kind
   `architecture`, to the repository and take the area covered by candidates whose revisit triggers
   fired.
3. Otherwise rank files by change frequency over recent history (for example
   `git log --since='6 months ago' --name-only --pretty=format:`) and start with the top hot-spot
   clusters.

Follow concrete evidence uncovered during investigation — such as callers, competing
implementations, leftover compatibility layers, or shared seams in adjacent modules — so related
debt lands in the same pass. Stop expanding when leads enter an unrelated subsystem, touch cold code
without friction evidence, or reach diminishing returns where migration cost approaches the benefit.

## Explore

Read `AGENTS.md ## Ubiquitous language`, repository guidance, nearby docs, code, callers, and tests.
Apply `engineering:decision-records` to read the decision records that touch the scoped area; a
candidate that contradicts one surfaces only under that skill's conflict rule. Apply the read step
in [CANDIDATES.md](../../references/CANDIDATES.md) to the scoped area, so a candidate whose revisit
trigger fired enters this pass. To spot historical accretion alongside local friction, apply the
**Day-1 counterfactual** to the scoped area: if you were building it today knowing all current
requirements and constraints, what structure would disappear? Follow concrete friction:

- understanding one concept requires bouncing through many shallow modules;
- parallel or competing implementations serve the same concept, or a compatibility layer persists
  after its callers are gone;
- caller knowledge, bugs, or policy are duplicated across a cluster;
- dependency cycles, cross-layer bypasses, or shared mutable state couple modules that should change
  independently;
- a seam is missing at real variation or added where nothing varies;
- tests reach through interfaces or depend on private structure;
- one logical change repeatedly causes scattered edits;
- several modules in a flat directory serve one concept while outside callers use a small share of
  their exports;
- code names conflict with durable domain language;
- comments excuse avoidable workarounds, defend a leaky seam, or repeat constraints callers must
  remember.

Tie every candidate to specific files, callers, tests, history, or observed navigation friction.
Pattern preference without repository evidence is not a finding, and a counterfactual ideal earns a
candidate only when incremental convergence beats its migration and compatibility cost.

## Present candidates

For each candidate include:

- files and modules involved;
- observed friction and evidence;
- proposed responsibility and seam change in plain language;
- benefits to locality, leverage, callers, and tests;
- approximate refactor size and the specific future change it makes cheaper;
- risks, compatibility or migration costs, and uncertainty.

Include every diagnosed, high-value finding in the scoped area whose benefit exceeds its migration
cost in a **recommended batch** ordered so shared seams land before downstream cleanups; separate
out higher-risk or decision-gated candidates that belong on their own. Do not defer diagnosed,
due-now findings in the scoped area merely to keep the batch small. Do not propose detailed
interfaces during initial analysis.

Present the recommended batch and ask which candidates to implement (or plan only); when no user can
answer, stop after presenting the review. Once the user approves a batch for implementation, resolve
and implement every approved candidate end-to-end without stopping between candidates, pausing only
when an unforeseen user-owned decision surfaces. If the user declines a candidate for a reason a
later pass would need in order not to re-propose it, apply `engineering:decision-records` to record
the decision.

## Resolve the selected batch

For each candidate in the selected batch, ordered so shared seams and dependencies resolve first,
make explicit:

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
  test that proves they do. When an invariant named above has no existing test, add a baseline
  behavior test before moving the seam;
- durable concepts the refactor introduces or renames, with proposed
  `AGENTS.md ## Ubiquitous language` entries when a name is new or collides with an existing term;
- mechanical enforcement for the settled interface, seam, dependency direction, or invariant (types,
  lint or import-contract rules, or CI checks), or why convention suffices;
- closed-loop migration and deletion: every caller to migrate onto the canonical implementation,
  every superseded implementation or compatibility layer to delete once callers move, and any
  compatibility surface that must stay because a real caller or external contract requires it; do
  not leave the replaced path coexisting alongside the new seam once callers can migrate.

When remaining choices on a candidate are user-owned decisions, recommend an explicit invocation of
the manual-only skill `engineering:grill-me`.

## Completion

End with either a prioritized architecture review with a recommended batch, or an
implementation-ready plan for the selected batch with validation steps. Stop when every candidate is
tied to specific files, callers, tests, or history, and no unexamined hot spot from the scoped area
remains.

When the session also implements the approved batch, demonstrate each claimed benefit across the
batch before finishing: a test that exercises the new seam, caller knowledge that no longer exists,
a superseded implementation removed with its callers migrated, a mechanical check that rejects the
old violation, or an equivalent observable change. A benefit that cannot be demonstrated is a risk
to report, not a result. Then apply `engineering:review-changes` over the session's changes with the
resolved batch as the intent source, and hand off test debt that remains outside the migrated tests
by noting it in the completion report and recommending an explicit invocation of the manual-only
skill `engineering:improve-codebase-tests`.

Defer a candidate to a candidate record through the write step in
[CANDIDATES.md](../../references/CANDIDATES.md) only when the user sets it aside (for a reason that
earned no decision record), it is not yet due (a future condition must hold before acting), or
resolving it requires pulling in an unrelated subsystem — so a later architecture pass builds on it
instead of re-deriving it. Apply the close step in [CANDIDATES.md](../../references/CANDIDATES.md)
to any existing candidate record that this pass implements, invalidates, or declines through
`engineering:decision-records`.
