---
name: codebase-design
description: >-
  Use when the session designs or redesigns a module interface or seam in repository code: deepens
  shallow wrappers, compares interface designs, places a seam, or reduces what callers must know. Do
  not use to implement a decided interface change (engineering:tdd) or to review changes in this
  checkout (engineering:review-changes).
license: MIT
user-invocable: false
---

# Codebase design

Design deep modules: useful behavior behind a small interface, placed at a real seam and testable
through that interface.

## Vocabulary

- **Module**: anything with an interface and an implementation; scale-agnostic across functions,
  classes, packages, or tier-spanning slices.
- **Interface**: everything a caller must know, including types, invariants, ordering, errors,
  configuration, and performance characteristics. Measure its size by that knowledge, not by the
  count of methods or parameters; a generic payload or callback can expose more protocol than
  several specific operations.
- **Implementation**: behavior hidden inside a module.
- **Depth**: leverage at the interface. A deep module provides substantial behavior behind a small
  interface; a shallow module exposes nearly as much complexity as it hides. Implementation size
  does not make a module deep.
- **Seam**: the location where an interface lives and behavior can vary without editing callers.
- **Adapter**: a concrete implementation that satisfies an interface at a seam.
- **Port**: the interface a module declares at a seam for a dependency it does not own.
- **Leverage**: capability callers receive per unit of interface they must learn.
- **Locality**: change, bugs, knowledge, and verification concentrated behind one interface.

Use these terms when their concepts apply, and prefer them over ambiguous substitutes such as
component, service, API, or boundary. Map them to `AGENTS.md ## Ubiquitous language` when that
section exists, and keep a clearer established domain term rather than replacing it with the skill's
word.

## Principles

- Apply the deletion test to modules and to parameters: if removing a module makes complexity
  disappear, it was likely pass-through; if complexity spreads into callers, the module was earning
  its keep. A parameter a module carries without reading is a pass-through on that dependency's
  delivery path from its origin to its consumer.
- A deep module hides one coherent body of knowledge. Split it when independent caller populations,
  dependency categories, or reasons to change accumulate, even while its interface still has
  leverage, and keep the resulting seams private unless callers need the variation. File length or
  method count alone is a prompt to look, not a finding.
- When two implementations serve the same domain concept or responsibility, converge on one
  **canonical implementation** and remove leftover compatibility layers that no real caller or
  contract requires. When two modules merely look alike today while serving distinct domain
  concepts, keep them separate; merging coincidental similarity for superficial uniformity couples
  unrelated reasons to change.
- Group modules into a package directory when they serve one concept and code outside the group
  needs a smaller interface than the modules expose together. Grouping by kind (`types/`, `utils/`)
  or wrapping a single module in a directory fails this test. The package's entry module
  (`index.ts`, `__init__.py`) only re-exports, and sibling modules import each other directly, so
  the entry module cannot create an import cycle. Production code outside the directory imports only
  the entry module. A test may import a private module whose own interface is deep enough to be a
  test surface; that test does not reach past an interface.
- Whenever a check is cheap to maintain, enforce settled interfaces, seams, dependency directions,
  and invariants mechanically — with the type system, linter, import-contract rules, or CI checks;
  an unenforced rule holds only by convention.
- When a design adds or changes an interface, read [COMMENTS.md](../../references/COMMENTS.md) for
  what its interface comment must state.
- Treat the interface as the test surface. Tests that must reach past it indicate the wrong seam or
  module shape.
- A test adapter proves controllability, not variation. Whether a dependency earns a public port
  follows its category in [DEEPENING.md](references/DEEPENING.md).
- Accept dependencies at real seams instead of constructing them inside behavior that needs testing.
- Return observable results where practical instead of hiding all behavior in side effects.
- Recommend a structural change only when its reduction in caller knowledge, change spread, or
  defect risk exceeds its migration and compatibility cost. An adequate current design stays, with
  its reconsideration trigger recorded.

Before choosing a seam or test strategy, or comparing interface designs, read
[DEEPENING.md](references/DEEPENING.md) to classify the candidate's dependencies.

When the interface itself is the unresolved decision, read
[DESIGN-IT-TWICE.md](references/DESIGN-IT-TWICE.md) and compare materially different designs before
recommending one.

Stop when the recommendation states, in writing: interface knowledge, seam placement, hidden
behavior, dependency strategy with each dependency's delivery path and the knowledge it adds to each
intermediary, mechanical enforcement when the interface, seam, or dependency direction can be
checked cheaply, test surface, and the event that would trigger reconsidering it, such as another
caller, another production adapter, a new dependency category, or repeated conditional routing. When
the design holds durable state, also state which module owns each piece of state, its lifecycle
transitions, and its invariants, or the coordination contract when ownership is shared. Omit an item
only when it does not apply to the decision, and say which.
