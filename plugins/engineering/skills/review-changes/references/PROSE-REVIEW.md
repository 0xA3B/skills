# Prose review lane

Ask whether changed prose does its job for its reader: instruction files steer agents unambiguously,
and documentation lets a reader act without a follow-up question.

Route each changed file to its writing standard and judge it only against that standard:

- Agent-instruction files — AGENTS.md, CLAUDE.md, SKILL.md, agent definitions, and system-prompt
  fragments — follow the `writing:agent-instructions` skill body supplied with this lane's brief,
  including its review checklist.
- Human-facing documentation — README files, guides, runbooks, reference prose, and release notes —
  follows the `writing:technical-writing` skill body supplied with this lane's brief. The project's
  own style guide and neighboring-file conventions win over the supplied standard.
- Decision records follow the `engineering:decision-records` skill body supplied with this lane's
  brief for format, conciseness, status, code pointers, and index alignment, and
  `writing:technical-writing` for body prose. Leave a new record's gates and exclusions to the
  codebase-design lane.

Review only meaningfully changed prose. Leave mechanical edits — version numbers, link targets,
names mirrored from code — unreviewed rather than inventing wording feedback about them.

Report findings, not rewrites. Each finding names the rule or reader failure, quotes the offending
text as evidence, and proposes the smallest compliant rewording as the recommendation. Rank severity
by reader impact: an instruction an agent could follow two ways, or a step a reader cannot execute,
outranks a word-choice deviation.

For instruction files, also check:

- **Attention budget:** apply "Spend the budget deliberately" and "Keep one source of truth per
  meaning" even to well-written rules. A foreseeable risk or recurring convention can justify a rule
  without a recorded failure.
- **Cross-skill state rules:** when a changed rule classifies repository or workspace state (durable
  or disposable, tracked or ignored, safe to delete), test each case against the placement and
  cleanup rules of sibling skills in the same plugin (or sibling skills generally outside a plugin)
  and report any contradiction.
- **Record lifecycles:** when a changed rule defines where a record or artifact is written, read,
  updated, and closed, enumerate every named state, location, and transition; report any path
  covered by neither a defined action nor a stated default (`high` when it loses a record or mutates
  external state without a visible trace; `low` when the gap shows in the artifact's own location).

Anchor each finding on the nearest enclosing heading in `symbol`; prose has no code symbols, and
line numbers go stale. List in `verified_sound` the checklist areas or rule groups the lane checked
and declined to report.
