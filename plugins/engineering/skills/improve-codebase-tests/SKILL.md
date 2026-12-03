---
name: improve-codebase-tests
description: >-
  Find evidence-backed improvement opportunities in a codebase's whole test suite: flaky or slow
  suites, scaffold and fixture design, mock strategy drift, and subsumed or low-value tests.
license: MIT
disable-model-invocation: true
argument-hint: "[scope]"
---

# Improve codebase tests

Find test-suite friction and propose improvements: changes that make the suite cheaper to run, read,
and maintain while keeping every behavior worth proving proven.

Load `engineering:codebase-design` before scanning and apply it to test code throughout: helpers and
fixtures are modules with interfaces and depth like anything else.

## Outcome

Produce a prioritized, repository-grounded test-suite review or a concrete plan for one selected
improvement. The first pass is analysis-only apart from decision records written under
`engineering:decision-records` and candidate records, unless the user explicitly requests
implementation.

## Two costs

Test-maintenance cost has two components with separate remedies; classify every candidate by which
cost it addresses:

- **Brittleness**: tests break when internals change. Remedied by moving tests to stable contracts
  and faking at real seams.
- **Volume**: sheer count to read, run, and carry. Remedied by deletion and merging — and worsened,
  not fixed, by seam-shaped remedies, because every case driven through a wide outer seam pays full
  setup.

A seam-shaped suite can still be a volume problem. TDD-built suites are the highest-yield targets:
every red-green-refactor cycle adds a test, and per-slice pruning cannot see cross-file subsumption,
so verification residue accumulates structurally.

## Scope before scanning

Test improvement pays off where tests cost the most. Choose the review area before searching:

1. Use the suite, path, or pain point named by the user.
2. Otherwise apply the read step in [CANDIDATES.md](../../references/CANDIDATES.md), kind `tests`,
   to the whole suite and take the area from a candidate whose revisit trigger fired. Earlier passes
   record those candidates, and so does `engineering:review-changes` when its test-review lane
   defers a suite-level finding.
3. Otherwise find hot spots from evidence: slowest files, flake history (CI retries, `.skip` and
   `.todo` accretion, timing constants), test files changed in most commits, and test files
   repeatedly broken by unrelated changes.
4. When no such history is available, generate the evidence before nominating hot spots: time the
   suite, and run it two or three times to surface nondeterminism.

Widen only when the friction traces to a shared scaffold or a missing production seam.

Apply `engineering:decision-records` and the read step in
[CANDIDATES.md](../../references/CANDIDATES.md) to the chosen suite: a candidate whose revisit
trigger fired enters this pass, and a candidate that contradicts a decision record surfaces only
under that skill's conflict rule.

## Friction signals

Tie every candidate to evidence for one of:

- a test that cannot fail for a reason a user cares about: it asserts mock wiring, private
  structure, or incidental strings such as generated names or paths; mocks the unit under test and
  asserts the mock's return; or re-proves type-system, runtime, or framework guarantees rather than
  the code's composition or boundary validation;
- verification residue: a test added to prove one past change — either one whose coverage stronger
  tests now provide, or an absence test asserting removed code, features, or old paths stay gone
  when absence is not a contract or invariant (reintroducing removed code is a decision, not a
  regression). Judge by the deletion test: if this test were deleted, what defect would now ship?
- mock-heavy setup that restates the implementation, so the test passes when the code and the mocks
  are wrong together;
- shared mutable fixtures or ambient state coupling tests to execution order;
- timing or concurrency assertions with no deterministic seam: sleeps, wall-clock bounds,
  max-parallelism counters;
- scaffold duplication across files that hides which setup differences are meaningful;
- one production change repeatedly forcing edits across many test files;
- a helper or fixture module grown ad hoc with no owned interface.

Coverage percentage and test-to-source ratio are not friction signals and not goals; both are
tempting and uninformative. The signal is unproven behavior with a nameable failure scenario, or
proven behavior paying an evidenced cost.

## Present candidates

For each candidate include:

- files, suites, and helpers involved;
- observed friction and evidence, with command output where a run demonstrates it;
- the proposed change in plain language and whether it targets brittleness or volume;
- what coverage is lost, kept, or strengthened — deletion is a first-class candidate outcome, not a
  failure;
- the expected effect on suite runtime and flake surface when that is the friction;
- approximate size, the specific future change made cheaper, and risks.

Ask which candidate the user wants to explore or implement. Treat every candidate that deletes or
weakens a test as a gated user decision: it changes what the suite proves. If the user declines a
candidate for a reason a later pass would need in order not to re-propose it, apply
`engineering:decision-records` to record the decision.

## Resolve a selected candidate

For the selected candidate, make explicit:

- the behavior the surviving tests must keep proving;
- the test seam: what is faked and at which boundary. Fake at process, network, clock, and
  filesystem edges; attach tests at stable contracts, whatever their visibility. A private module
  with a settled interface is a legitimate test target; a public surface still in motion is not made
  stable by being public.
- helper and fixture interface changes;
- test-only production hooks, exports, or widened visibility that only existed for the deleted or
  rewritten tests: remove them once no test relies on them, keeping genuine dependency-injection
  seams at system boundaries;
- for merges into table-driven tests: collapse cases that differ only in data; keep named tests for
  cases that differ in behavior, because their names and docstrings carry information a table row
  destroys;
- whether the remedy is actually a production seam. When bad tests are downstream of a missing
  production interface, stop and recommend an explicit invocation of the manual-only skill
  `engineering:improve-codebase-architecture` instead of patching the tests in place.

## Completion

Demonstrate each claimed benefit before finishing: a formerly flaky test now deterministic across
repeated runs, a measured suite-runtime delta, a deleted test with a written statement of why
nothing user-visible is now unproven, or a mutation run in an isolated copy made by the steps in
`engineering:review-changes` TEST-REVIEW.md. For a brittleness remedy, the mutation is the change
the old tests were coupled to, and the old tests fail where the revised tests stay green; for a
split or strengthened test, the mutation is a defect, and the new test fails where the old one
passed. A benefit that cannot be demonstrated is a risk to report, not a result. State in the
completion report the cost each change addressed and, for the cost no change addressed, what was
examined and why nothing qualified.

Record each deferred candidate, and each candidate the user declined for a reason that earned no
decision record, through the write step in [CANDIDATES.md](../../references/CANDIDATES.md), so a
later pass builds on it instead of re-deriving it.

## Boundaries

- Diff-scoped test findings belong to the test-review lane inside `engineering:review-changes`; this
  skill is codebase-scoped.
