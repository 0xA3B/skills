# Code comments

Rules for when a code comment earns its place and what it says, applied while writing code and
reviewing changes, based on John Ousterhout's _A Philosophy of Software Design_. Repository comment
conventions, such as a doc-comment format, win over this file. For long-form docstrings, apply
`writing:technical-writing` when available.

## Rules

Cite a rule by its bold name.

1. **States what the code cannot.** Write a comment only for what a reader would otherwise have to
   work out or could not know from the code: intent, a constraint, a unit, a precondition, or the
   reason for a choice.
2. **Interface comment.** An interface comment is part of the interface. On a caller-facing module,
   state what a caller must know that the signature does not show: behavior, units, invariants,
   error modes, and ownership or lifetime of inputs and outputs. Write at a higher level of
   abstraction than the code; naming internal steps, algorithms, or private state leaks the
   implementation. If a caller must read the implementation to use the module correctly, an
   interface comment is missing.
3. **Says why, not what.** An implementation comment explains why the code takes this path. Delete
   any comment that restates the code in words.
4. **Moves with its code.** Keep a comment next to the code it describes, and update or delete it in
   the same edit that changes that code. A stale comment is a defect.
5. **No commented-out code.** Delete code instead of commenting it out; version control keeps it.
6. **Speaks the ubiquitous language.** Comments and identifiers use the terms of
   `AGENTS.md ## Ubiquitous language` when that section exists. When a comment's only job is to
   explain what a name means, rename the identifier or propose the term through
   `engineering:ubiquitous-language` instead of adding the gloss.
7. **No excuse comments.** When a comment rationalizes an avoidable hack or workaround in code the
   project owns — arguing it is safe or excusing a leaky seam — fix the code and delete the comment.
   When something the project cannot reshape forces the behavior, keep the comment under the
   keep-list instead. When the fix is out of scope for the current change, replace the rationale
   with a short TODO naming the removal condition instead of deleting the warning while leaving the
   hack.
8. **Promote decisions to records.** When a comment carries a multi-sentence rationale for a choice
   that passes the gates in `engineering:decision-records`, record it there and reduce the comment
   to the one-sentence pointer that skill's "Point from the code" section directs. A local surprise
   that fails any gate stays a short comment with no decision record.

A surprise in the project's own code that a short why comment resolves is not a refactor demand.
**No excuse comments** applies only to avoidable hacks or workarounds, not genuine constraints or
choices.

## Keep-list

These comments always earn their place:

- license or legal headers;
- doc comments that define a public API contract;
- non-obvious behavior forced by something the project cannot reshape, such as an external
  dependency, platform, vendor, or protocol, with a link to its source when one exists;
- a link to an issue or specification that states a constraint the code cannot express;
- the pointer to a decision record, written as `engineering:decision-records` "Point from the code"
  directs;
- a TODO that names the condition for removing it, written as `engineering:receiving-feedback`
  directs for a deferred finding.

## Review

Report a comment finding only with the rule it breaks, cited by bold name, and the offending comment
quoted; for a missing interface comment, quote the signature and name what a caller cannot learn
from it. A comment concern that names no rule here is a style nit: do not report it. Never report a
keep-list comment as noise.
