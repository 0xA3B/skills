---
name: agent-instructions
description: >-
  Use whenever the session writes, revises, or reviews the wording of instructions for an agent, or
  a script a skill bundles: an AGENTS.md, CLAUDE.md, or SKILL.md, an agent definition, a system
  prompt, a policy or rule section in one of those files, or a sub-agent prompt that is the
  deliverable or that a file stores. Do not use for a one-off sub-agent prompt that dispatches a
  task; to review changes in this checkout (engineering:review-changes); for a ubiquitous language
  section's entries (engineering:ubiquitous-language); or for a mechanical edit, such as a rename,
  that passes through an instruction file.
license: MIT
metadata:
  original_author: Alex Baker
  mechanics_adapted_from: https://github.com/mattpocock/skills/tree/6acc160e4e0cd062dbbbd7a1b26ae92855edf07e/skills/productivity/writing-for-agents
  upstream_reviewed: 5863806dd4e15c63174bee4e7515a4256792ecfa
  upstream_divergence: >-
    allows a prohibition that names a specific default pattern with its replacement, and drops the
    claim that naming a behavior makes it more available; upstream allows only a hard guardrail
---

# Agent instructions

Instruction files spend a shared attention budget: every sentence competes with every other, and the
agent resolves ambiguity by pattern, not by charity.

Within its scope, this skill overrides `prose`; technical artifacts belong to `technical-writing`,
and chat responses and other prose belong to `prose`. Where the user's request or repository
instructions govern the same behavior, they win over this skill.

## Rules

Ordered by importance. When rules conflict, the earlier rule wins.

1. **Set degrees of freedom by the cost of a wrong path.** A path is fragile when a wrong turn takes
   an unauthorized side effect, changes state outside the run, or fails silently behind a passing
   status. For a fragile path, give an exact command, a fixed order, or a bundled script, and tell
   the agent to follow it as written. Leave every other path — where a wrong turn fails loudly and
   the agent can recover — to the agent with a goal and a default. On a non-fragile path, fix
   unclear wording or examples first after a wrong turn; if the same wrong turn recurs, bind the
   path as fragile.

2. **State the authority envelope.** Place every side effect a workflow can take into one class, and
   name a checkpoint for each decision only the user can make even in read-only workflows:

   - **Allowed:** side effects the starting request authorizes (asking to merge a pull request
     authorizes the merge). The agent takes them without asking and works through to completion.
   - **Boundaries:** side effects the workflow never takes; name the hand off or report that
     replaces each.
   - **Checkpoints:** side effects beyond the request's authority, outward-facing output that checks
     cannot verify, and user-only decisions. Place each checkpoint after the reversible work that
     makes it concrete, attach a proposal when possible, and state what to do on approval, on
     rejection, and when no user can answer. Approval grants only what the checkpoint asked.

3. **Spend the budget deliberately.** Prefer replacing or tightening an existing rule over appending
   a new one. Every rule you add or change should earn its budget by preventing a concrete failure
   or settling a recurring convention — an observed failure, a fragile path, an unwritten rule, or
   an obvious trap an agent would otherwise hit. Do not pad non-fragile paths with speculative rules
   for hypothetical edge cases where a wrong turn fails loudly and the agent can recover; wait for a
   real run to justify those. Cut reminders that tooling enforces, keeping only when a check runs or
   how its result gates the workflow. Do not cache cheap environment lookups (`package.json`
   scripts, config files, directory layouts, `--help`); record only what no file confesses —
   unwritten conventions, reasons, and gotchas. Write instructions as timeless text without
   "currently", "new", or references to the change that added them.

4. **Keep one source of truth per meaning.** State each meaning in one authoritative place so
   changes are single-place edits; repeat terms, not definitions. A repeated rule doubles
   maintenance and inflates its weight. When a delivery boundary requires a copy, keep one source
   authoritative and govern the copy as a derived artifact. When another source can govern the same
   behavior — the user's request, repository instructions, another skill — state which wins.

5. **Use one term per concept.** Pick one name for each concept and repeat it exactly; synonyms read
   as different things. If a file says "the service" in one rule and "the daemon" in another,
   reconcile them to one name.

6. **Inline what every branch needs; disclose the rest.** Keep material every branch needs inline,
   and move branch-specific material into a separate file behind a pointer from the entry document
   (the `SKILL.md` or instruction file loaded first). An agent may skip a reference reached only
   through another disclosed file. When the agent misses a reference, sharpen the pointer's wording
   before inlining its content.

7. **Write pointers as routing predicates.** A pointer — a model-invoked skill's description or a
   line naming another file — decides when its material loads. State concrete triggering artifacts
   and verbs, one trigger per distinct branch, rather than broad topics. Add exclusions (such as "Do
   not use for ..." for a sibling skill) only where the triggers would otherwise match requests the
   pointer should not take.

8. **Write imperatives with a named actor.** "Before you commit, run `make test`", not "tests should
   be run". Passive voice hides who acts and when the rule fires.

9. **Put the condition before the instruction.** "If the branch is `main`, create a branch first",
   not "Create a branch first if the branch is `main`". Scoping upfront keeps the agent from
   anchoring on the action first. When a limiting condition leaves a non-obvious fallback, name the
   other branch too: "In `legacy/`, run `npm`; elsewhere, run `pnpm`", not "Run `npm` only in
   `legacy/`".

10. **State the target and when it applies.** Describe the behavior you want with its condition
    ("When items are parallel, use a list; otherwise write prose"), rather than pushing blindly
    against a model's current default, which shifts across models. Let the condition carry the force
    instead of capitals or emphasis words like "critical" and "important". Keep prohibitions
    concrete — either a hard boundary or a specific default pattern paired with its replacement ("In
    `scripts/`, write output with `print`; elsewhere, use `logger`"), not a vague ban like "avoid a
    generic look".

11. **Make rules auditable.** State concrete actions and outcomes a reviewer can verify from the
    diff, command output, or resulting state. On completion criteria and conditions that guard
    fragile paths, replace undefined judgment with an observable predicate or a named user decision;
    on other paths, ordinary judgment can stay with the agent.

12. **End steps on checkable, demanding completion criteria.** End each step on a condition that
    clearly separates done from not-done: "every modified model accounted for" can be checked; any
    list satisfies "produce a change list". When premature completion appears, sharpen the criterion
    before restructuring the workflow.

13. **Order rules by importance.** Boundaries and safety rules first, workflow rules next, style
    preferences last. Early rules get more weight than late ones.

14. **Resolve ambiguous pronouns.** Replace a bare "this", "it", or "they" with its noun whenever
    its antecedent is more than one sentence away or could refer to two things.

15. **Prefer one example over three rules.** For format-sensitive output — commit messages, file
    layouts, output shapes — show one correct example and, when agents default to the wrong shape,
    one labeled counter-example. When an example includes incidental details, note which features
    make it correct so the agent copies those and not the rest.

16. **Anchor repeated concepts with leading words.** Collapse a concept restated across several
    sentences into one compact term and repeat it exactly, preferring a term the model already knows
    (tracer bullet, tight loop, frontier). When a word is too weak to steer behavior, choose a
    sharper word rather than adding sentences.

## What not to optimize or remove

- Word simplicity. "Utilize" and "prior to" parse fine; substituting plain words buys nothing here.
  Spend edits on ambiguity and budget instead.
- Tone. Instruction files need no warmth, transitions, or motivation beyond what "spend the budget
  deliberately" requires. Cut sentences that only set tone.
- Anchor rules. A rule the model would follow by default can still earn its keep: it documents the
  convention and gives reviews something to hold future changes against. When judging a deletion,
  ask "does this settle a question that recurs?", not only "would the model comply without it?".

## Structural decisions

When you create a document, split or merge documents, move material between files, or decide what
stays always-loaded, read [document-mechanics.md](references/document-mechanics.md) for the two
loads, pointers, the information hierarchy, derived instruction copies, and splitting.

## Line decisions

When you write a workflow's steps, choose the form of a list, table, heading, or command block,
anchor a repeated concept, or sweep a document for lines to cut, read
[line-mechanics.md](references/line-mechanics.md) for completion criteria, formatting, leading
words, and pruning.

## Repository instruction files

If the document is an `AGENTS.md` or `CLAUDE.md`, also read [agents-md.md](references/agents-md.md)
for the scope ladder, loading and the root byte limit, composition across agents, the
installed-skill duplication rule, ubiquitous-language-section handling, the review-rules route, a
default section shape, and writing the Purpose section.

## Skills

If the document is a `SKILL.md`, also read [skill-mechanics.md](references/skill-mechanics.md) for
the invocation choice, composing skills, trigger contracts, splitting by mode and by invocation, and
router skills.

## Bundled scripts

If a skill bundles a script, or a fragile path takes several commands, parsing, or timing, read
[bundled-scripts.md](references/bundled-scripts.md) for when to bundle a script, the script's
contract and dependencies, and the instruction that runs it.

## Sub-agent prompts

If the document is a prompt for a sub-agent, whether the session sends it once or a file stores it,
read [subagent-prompts.md](references/subagent-prompts.md) for the context the prompt must carry,
the return contract, decision rules in place of clarification, and parallel dispatches.

## Review

When auditing a diff to an instruction file, or sweeping a file for stale or redundant lines, work
through [review-checklist.md](references/review-checklist.md). Treat the audit as done when every
applicable checklist section is answered and the report notes what it checked and found clean.

## Examples

Bad, then good, then what makes the good version correct:

- "Be careful with database migrations." → "If a change adds a migration, run `make migrate-dry` and
  paste the output into the PR description." The good version opens on its condition and names a
  command and evidence a reviewer can check.
- "Avoid committing secrets. This is very important." → "Store secrets in 1Password and reference
  them with `op://` URIs. Keep files matching `.env*` untracked." The good version names the
  practice to follow instead of the one to avoid, and no intensity word carries the force.
- "A skill for helping with documentation quality." → "Use when writing or editing files under
  `docs/`. Do not use for the generated API reference under `docs/api/`." The good description names
  artifacts and verbs, and excludes only a request its trigger also matches.
