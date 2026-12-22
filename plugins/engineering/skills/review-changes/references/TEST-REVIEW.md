# Test review lane

Ask whether the tests prove changed behavior through appropriate interfaces with minimal coupling
and maintenance cost.

Look for:

- missing coverage for important changed behavior or failure paths;
- implementation-coupled tests of private methods, internal collaborators, or incidental calls;
- tautological assertions that recompute expected values through the same logic as production;
- tests that bypass the public interface to inspect state through a side channel, or production
  hooks and exports added only to expose private state to tests;
- tests that only re-prove type-system, runtime, or framework guarantees rather than the code's
  composition or boundary validation, or that mock the unit under test and assert the mock's return;
- absence tests that assert removed code, features, or old paths stay gone when absence is not a
  contract or invariant (reintroducing removed code is a decision, not a regression);
- redundant or subsumed tests: new tests whose behavior a stronger test in the diff or existing
  suite already proves, existing tests the diff's stronger tests now subsume, or separate test
  functions that differ only in data instead of parametrizing;
- excessive mocking inside the system rather than fakes at real external seams;
- repeated setup that should use an established fixture, factory, builder, or representative data;
- slow or heavy tests: broad setup (such as booting or applying every target when a test inspects
  one), repeated expensive subprocess or fixture work where a narrower target or smaller stable
  interface gives the same confidence, real sleeps or unmocked timers, or shared mutable state that
  blocks parallel execution;
- tests that would fail during a behavior-preserving refactor or miss a real regression.

For each meaningful changed behavior, name a specific mutation — a deleted branch, an inverted
condition, a widened catch — and say whether any existing test would catch it. When the mutation is
cheap to run in isolation, create a separate worktree or a disposable copy at an absolute path
resolved with `pwd -P`, never the checkout other lanes are reading, and make every write depend on
being inside it: chain `cd "$MUTDIR" && [ "$(pwd -P)" = "$MUTDIR" ]` before each write with `&&`, so
a failed `cd` aborts the command instead of running it in the checkout. Apply the mutation there and
report the resulting test failures by count and name. Without that isolation, report the mutation as
unexecuted analysis.

For each added or materially changed test, apply the deletion test: if this test were deleted, what
realistic defect could ship that no other test catches? When no unique defect would ship, report the
test and recommend deleting it (or folding it into a table-driven test when only input data differs)
along with any test-only hook, export, or default parameter added solely for it.

Check the execution time of the added or materially changed tests from the test runner output (using
per-test timing when the runner provides it). When new or changed tests add material runtime to the
suite, cite the measured duration and recommend a narrower target or interface, shared read-only
setup, controllable clocks or timers, or opting into the runner's existing test-level concurrency
(keeping tests parallel-safe). When the bottleneck is the suite's shared scaffold or lack of
parallel runner support, mark the finding `suite-level` so the workflow records it for a suite pass
rather than expanding the diff.

When a test asserts the exact membership or size of a collection, determine whether the collection
is closed by contract — a protocol enum, a security allowlist, a migration sequence whose order is
the contract — or intended to grow, such as plugins, migrations, handlers, fixtures, schemas, or
configuration documents. For a collection intended to grow, ask whether adding one valid member
would fail the test without changing existing behavior; report the test when it would and membership
itself is not the behavior under test. Recommend testing the discovery and validation rules through
representative examples instead. This paragraph restates the collection-membership rule in the tdd
skill's `references/tests.md` because an isolated lane reviewer cannot load that skill; change both
together.

When a finding's remedy reaches beyond the changed tests into the suite's shared scaffold, fixtures,
or helpers, mark the finding suite-level in its summary; the workflow records it for a later suite
pass instead of fixing it in this review.

Require expected values from an independent authority such as a known-good literal, worked example,
protocol rule, or specification. Do not demand tests for every line or private branch; prioritize
public behavior and risk.
