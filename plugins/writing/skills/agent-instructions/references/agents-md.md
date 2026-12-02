# AGENTS.md mechanics

Repository instruction files (`AGENTS.md`, `CLAUDE.md`) load by scope rather than trigger: placement
does most of the work that pointer wording does for other references.

## Contents

- [The scope ladder](#the-scope-ladder)
- [Loading](#loading)
- [Composition across agents](#composition-across-agents)
- [Installed skills](#installed-skills)
- [Ubiquitous language sections](#ubiquitous-language-sections)
- [Review rules](#review-rules)
- [A default shape](#a-default-shape)
- [Writing the Purpose section](#writing-the-purpose-section)

## The scope ladder

Rank repository instruction material by how much of the repository it governs:

1. **Root instruction file** — loaded in every session. Each line taxes every turn, so the test is
   "does every session need this line?", not "does every branch?".
2. **Directory-scoped instruction file** — an `AGENTS.md` in a subdirectory for material needed only
   when working there. Judge placement by where work happens, not where related files sit: put
   material needed from other directories in the root file or behind a pointer.
3. **Disclosed reference** — a plain file behind a pointer for material scoped to a task rather than
   a directory.

## Loading

Claude Code loads the root `CLAUDE.md` into every session and a nested `CLAUDE.md` when reading a
file in its directory. Codex loads only `AGENTS.md` files from the repository root down to the
session's starting directory and does not discover nested files on its own. Assume Codex starts at
the root:

- **Root byte limit.** Codex truncates loaded files silently at `project_doc_max_bytes`. Measure the
  root `AGENTS.md` with `wc -c`. Keep it at or under the project's `.codex/config.toml`
  `project_doc_max_bytes` when set below 32,768, or at or under 32,768 bytes otherwise (ignore
  higher project values, since Codex applies `.codex/config.toml` only in trusted projects). When
  the root file exceeds the limit, move material down the scope ladder.
- **Nested index.** In the root `AGENTS.md`, list exactly the nested `AGENTS.md` files that exist,
  each with a path predicate, such as "Before reading or editing files under `plugins/`, read
  `plugins/AGENTS.md`."

## Composition across agents

Keep one canonical instruction file per scope. When two agents read different filenames, make one
canonical and import it from the other — for example, canonical `AGENTS.md` with a sibling
`CLAUDE.md` containing `@AGENTS.md` plus only Claude-specific guidance. Give every nested
`AGENTS.md` a sibling `CLAUDE.md` as well, since Claude Code loads nested `CLAUDE.md` files rather
than nested `AGENTS.md` files.

## Installed skills

A model-invoked skill's description is already always-loaded context, so restating what the skill
does or when it fires duplicates that pointer. Name an installed skill in an instruction file only
to bind scope its description cannot carry: which section it governs, which repository conventions
override it, or which options this repository fixes.

## Ubiquitous language sections

When a ubiquitous language section, or a section named `## Terminology`, needs term, alias,
relationship, or format changes, use `engineering:ubiquitous-language` if available; otherwise leave
the section unchanged and report the proposed changes.

## Review rules

When the project needs review guidance (such as how to rate findings), keep it in a root `REVIEW.md`
and route to it from `## Code Review Rules` in the root instruction file so every reviewer reads one
file while other sessions load one sentence; otherwise omit both.

## A default shape

Adapt this root-file skeleton to the repository rather than forcing every section:

```markdown
# Project instructions

## Purpose

What the repository maintains, the outcomes or invariants changes preserve, and any orienting prose
(see "Writing the Purpose section" below).

## Repository model

What kind of repository this is, what lives where, and the ownership boundaries.

## Nested instructions

- Before reading or editing files under `<directory>/`, read `<directory>/AGENTS.md`.

## Project conventions

Testable imperatives: commands, paths, and thresholds.

## Code Review Rules

Before you review a change here or triage review findings on one, read [REVIEW.md](REVIEW.md) and
apply its rules.

## Ubiquitous language

Durable domain terms. When a workflow governs this section, name it here.
```

`Project conventions` holds only testable imperatives. Apart from `## Code Review Rules`, section
names and order are incidental.

## Writing the Purpose section

`## Purpose` is the project's abstract: why the repository exists, what matters, and what every
change preserves. Fit the shape to the repository rather than forcing one template — a compact
project may need only a sentence and an outcome list, while a larger repository benefits from fuller
orienting prose, development invariants, and a conflict rule:

- **Orienting prose.** Explain why the project exists, the direction it is moving in, and how to
  weigh competing values when neither always wins. Write these parts as prose rather than forcing
  them into imperative rules; when a trade-off needs a user decision, add a checkpoint with a
  no-user default.
- **Outcomes or development invariants.** List properties every change must preserve. Each item must
  be true of the repository as it stands, and each term must carry one unambiguous meaning. Put
  forward-looking goals in the direction prose, not in the invariants list.
- **Conflict and edit rule (when needed).** Close with a rule that fires when a request conflicts
  with an outcome or invariant — not merely when the section does not mention the topic. Have the
  rule ask whether to re-scope the request or update the section, state what to do when no user can
  answer, and restrict edits to `## Purpose` to explicit user requests so agents do not expand it
  during unrelated work.
- **No outside projects or temporary plans.** State where this project is going, not which external
  repositories it will serve or short-lived plans. Naming outside projects in always-loaded context
  invites agents to inspect them during unrelated work.

```markdown
## Purpose

This repository maintains the deployment modules and shared configuration for our production
services. We are moving toward self-service onboarding with fewer manual review gates.

Changes often trade strict access controls against fast developer iteration; neither always wins.
When a change cannot serve both, weigh the blast radius and confirm the trade-off with the user
before implementing; when no user can answer, preserve the stricter control and flag the choice.

Preserve these invariants:

- Every production workload reads secrets from the managed secret store.
- Live infrastructure matches reviewed configuration in this repository.

If a request conflicts with an invariant above, ask whether to re-scope the request or update this
section (if no user can answer, stop and report the conflict). A request this section does not
mention is not a conflict. Change this section only when the user asks.
```

The example works because its direction and value tension stay in prose without naming outside
projects, its invariants describe current truth rather than future goals, and its trade-off
checkpoint and conflict rule distinguish conflicts from omissions, guard edits, and state no-user
defaults.
