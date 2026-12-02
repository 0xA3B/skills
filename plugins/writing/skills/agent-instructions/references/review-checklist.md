# Review checklist

Audit a diff to an instruction file, or sweep a whole file, section by section. Each section names
its scope, and each item names the rule or reference section it applies.

## Document

Once per document:

- [ ] If the change adds rules, does each one earn its budget, and could any replace or merge with
      an existing rule instead of appending? (spend the budget deliberately)
- [ ] If the document is or governs a derived instruction copy, does it satisfy "Derived instruction
      copies" in [document-mechanics.md](document-mechanics.md)? (derived instruction copies)
- [ ] If a disclosed reference stays over 100 lines after trimming, was it split along distinct
      branches with entry-document pointers, or — when kept whole because every reader needs it or
      core mechanics fit in the first 100 lines — opened with a contents list in heading order?
      (splitting by length)
- [ ] If the change grows the root `AGENTS.md`, does it stay at or under its byte limit measured
      with `wc -c`? (root byte limit)
- [ ] If the change adds, moves, or removes a nested `AGENTS.md`, does the root index match the
      nested files that exist (each with a path predicate), and does each existing nested file — and
      no removed one — have a sibling `CLAUDE.md` importing `@AGENTS.md`? (nested index, composition
      across agents)
- [ ] If the change adds or keeps a Markdown table in the document's own structure, would a
      structured list carry the same attributes more compactly? If a table stays, keep it compact
      (and disable column-padding where the project's formatter supports it). (formatting)

## Instructions

Check added or changed content in a diff, or each section of a swept file, by what kind of text it
is:

- **Orienting prose** (such as a `## Purpose` section's why, direction, and trade-off paragraphs) is
  not an instruction. Judge it for accuracy against the repository, one meaning per term, and
  non-duplication with other sections — not for imperative rule form, auditability, or timeless-text
  phrasing.
- **Development invariants and preserved outcomes** are judged for truth against current repository
  state and one meaning per term. Do not require them to be observable predicates.
- **Instructions** (including imperatives inside orienting sections, such as trade-off checkpoints
  and conflict rules) get the full check against the Rules in `SKILL.md` in priority order,
  including the no-user default from "State the authority envelope".

When proposing fixes:

- Prefer deleting or tightening text over appending a new rule, step, or criterion; keep any
  addition justified by a concrete failure or recurring convention rather than speculative edge
  cases. (spend the budget deliberately)
- Do not introduce a policy the maintainer has not set. When a fix depends on a policy decision, ask
  a question instead of proposing new policy wording.

## Applied skills

When the skill applies another skill:

- [ ] Does the orchestrating skill own the authority envelope, workflow sequence, and terminal
      outcome while the supporting skill produces its artifact or applies its discipline within that
      envelope? (composing skills)
- [ ] Does the orchestrating skill pass inputs and constraints instead of copying the supporting
      skill's guidance? If the supporting skill may be absent, does it stop with a hand off or keep
      only the fallback needed to reach a terminal outcome? (composing skills)

## Bundled scripts

When the skill bundles a script:

- [ ] Does each pointer state the script's mode, and does each run instruction give the command
      line, run requirements, missing-dependency route, and next step for every outcome? (bundled
      scripts)
- [ ] Does the script distinguish workflow outcomes by exit code or structured status, separate
      errors from negative results, and explain each default? (bundled scripts)
- [ ] Does the script add dependencies beyond `sh`, `bash`, and POSIX utilities only when required
      or when no POSIX utility fits, declare each one, and check each declared tool at startup?
      (bundled scripts)

## Deletions

For each deleted or removal-candidate instruction:

- [ ] Does tooling or another rule make it redundant? Name which, and keep any part that decides
      when a check runs or how its result gates the workflow. (spend the budget deliberately)
- [ ] Does it settle a recurring question or anchor a documented convention? If yes, keep it even if
      the model would comply without it. (anchor rules)
- [ ] Does another instruction reference it or depend on a term it defines? Update each dependent
      instruction alongside the deletion. (one term per concept)
