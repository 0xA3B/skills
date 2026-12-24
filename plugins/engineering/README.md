# Engineering

Workflow and discipline skills covering the engineering loop from decision mapping and design review
through implementation, diagnosis, code review, and session handoff.

## Workflow overview

The diagram below shows how the core implementation workflows connect with the background
disciplines. `tdd` applies `review-changes` at completion, `git:create-pr` applies `review-changes`
before publishing, and `decision-records` is read before proposing changes and written when a choice
is hard to reverse, surprising without context, and a real trade-off.

```mermaid
flowchart LR
  subgraph loop["Core implementation loop"]
    wayfinder --> grill["grill-me"]
    grill --> proto["prototype"]
    grill --> brief
    proto --> brief
    brief --> tdd
    tdd --> review["review-changes"]
  end
  subgraph wrap["Session wrap-up (manual-only)"]
    handoff
    retro
  end
  subgraph bg["Cross-cutting disciplines"]
    design["codebase-design"]
    adr["decision-records"]
    ul["ubiquitous-language"]
    fb["receiving-feedback"]
    dep["dependency-policy"]
  end
  bg -.-> loop
  loop -.-> wrap
```

Invoke `handoff` when another agent session should continue the work, and invoke `retro` after a
session to audit the agent's environment. `diagnose` loads on its own when investigating a bug or
regression. Invoke `improve-codebase-architecture`, `improve-codebase-tests`, and
`dependency-maintenance` explicitly for a refactoring pass, test audit, or dependency update.

## Skills

The `Invocation` column uses three values:

- **Implicit:** agents load the skill automatically when a request matches, or on explicit call.
- **Manual-only:** invoke explicitly as `/engineering:<skill>` in Antigravity and Claude Code, or
  `$engineering:<skill>` in Codex.
- **Background:** implicit invocation, hidden from the command menu (`user-invocable: false`).

### Plan and design

| Skill                                                  | Invocation  | Purpose                                                                                        |
| ------------------------------------------------------ | ----------- | ---------------------------------------------------------------------------------------------- |
| [`wayfinder`](./skills/wayfinder/SKILL.md)             | Manual-only | Map a loose or oversized idea into decisions, dependencies, frontier, fog, and excluded scope. |
| [`grill-me`](./skills/grill-me/SKILL.md)               | Manual-only | Stress-test a plan, decision, idea, or design through adversarial questioning.                 |
| [`prototype`](./skills/prototype/SKILL.md)             | Implicit    | Build disposable exploratory code to answer one design question.                               |
| [`codebase-design`](./skills/codebase-design/SKILL.md) | Background  | Apply deep-module and interface-design discipline when shaping code seams.                     |
| [`brief`](./skills/brief/SKILL.md)                     | Manual-only | Maintain an ignored local working brief of decisions, plan, and state through implementation.  |

### Build and debug

| Skill                                    | Invocation | Purpose                                                                                         |
| ---------------------------------------- | ---------- | ----------------------------------------------------------------------------------------------- |
| [`tdd`](./skills/tdd/SKILL.md)           | Implicit   | Implement features or fixes through a red-green-refactor loop over a frontier of behaviors.     |
| [`diagnose`](./skills/diagnose/SKILL.md) | Implicit   | Find root causes for bugs, flaky behavior, and performance regressions with falsifiable probes. |

### Review and improve

| Skill                                                                              | Invocation  | Purpose                                                                                                 |
| ---------------------------------------------------------------------------------- | ----------- | ------------------------------------------------------------------------------------------------------- |
| [`review-changes`](./skills/review-changes/SKILL.md)                               | Implicit    | Review unpublished checkout changes through independent lanes, fix accepted findings, and verify fixes. |
| [`receiving-feedback`](./skills/receiving-feedback/SKILL.md)                       | Background  | Triage and rate existing review feedback from PRs, bots, sub-agents, or users before acting.            |
| [`improve-codebase-architecture`](./skills/improve-codebase-architecture/SKILL.md) | Manual-only | Find focused, evidence-backed module-deepening and seam-simplification opportunities.                   |
| [`improve-codebase-tests`](./skills/improve-codebase-tests/SKILL.md)               | Manual-only | Audit a test suite for flakiness, slowness, mock drift, and low-value tests.                            |

### Governance and session state

| Skill                                                                | Invocation  | Purpose                                                                                               |
| -------------------------------------------------------------------- | ----------- | ----------------------------------------------------------------------------------------------------- |
| [`decision-records`](./skills/decision-records/SKILL.md)             | Implicit    | Record, amend, supersede, and read architecture decision records under `docs/adr/`.                   |
| [`ubiquitous-language`](./skills/ubiquitous-language/SKILL.md)       | Implicit    | Create, update, prune, or review canonical domain terms in `AGENTS.md`.                               |
| [`dependency-policy`](./skills/dependency-policy/SKILL.md)           | Implicit    | Apply default rules for choosing, bounding, overriding, and locking dependencies and toolchains.      |
| [`dependency-maintenance`](./skills/dependency-maintenance/SKILL.md) | Manual-only | Review and merge safe dependency update PRs, refresh pinned tooling, and file follow-up issues.       |
| [`handoff`](./skills/handoff/SKILL.md)                               | Manual-only | Save a compact local continuation document for another agent session.                                 |
| [`retro`](./skills/retro/SKILL.md)                                   | Manual-only | Review agent sessions for improvements to instruction files, checks, and tools without editing files. |

## Quickstart

- **Explore an ambiguous feature:** invoke `/engineering:wayfinder` (or `$engineering:wayfinder` in
  Codex) with your rough idea to map decisions and dependencies, then invoke `/engineering:grill-me`
  (or `$engineering:grill-me`) on a chunk that needs a user-owned decision.
- **Implement a settled change:** ask `"Implement rate limiting on the token endpoint"` to trigger
  `tdd`, which works through acceptance behaviors in a red-green-refactor loop and runs
  `review-changes` at completion.
- **Review local work before pushing:** ask `"Review the changes on this branch"` to run
  `review-changes` over your unpublished diff. Native subagents default to the main agent's model
  and effort. Override either in your request or agent instructions. The review reports each
  reviewer's actual settings and flags any it cannot verify. The
  [brief helper](./scripts/review-brief.py) bundles the fixed lane instructions using uv and a local
  Python 3.12 or newer on macOS or Linux. The main agent supplies any additional references the
  review target requires. For local experiments, code and test reviewers use separate
  [disposable workspaces](./references/REVIEW-WORKSPACES.md), which also need Git. Without the
  required tools, the agent supplies the instructions directly and reports any limits on
  experiments.

## Claude Code configuration

On Claude Code, the bundled `code-review` skill competes with `review-changes` for generic review
prompts. To keep the bundled skill typable as `/code-review` while stopping its implicit invocation,
add `"skillOverrides": { "code-review": "user-invocable-only" }` to your Claude Code settings. To
disable all bundled skills, set `"disableBundledSkills": true` instead.

## Installation and notices

See the [repository README](../../README.md#install) for installation instructions.

Some skills adapt material from Matt Pocock's MIT-licensed
[`mattpocock/skills`](https://github.com/mattpocock/skills) repository and Caldo's MIT-licensed
[`caldoai/skills`](https://github.com/caldoai/skills) repository; see
[THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md) for the full list and license notices.
