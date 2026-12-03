# Engineering

These skills cover the engineering loop from decision mapping and design review through
implementation, diagnosis, code review, and session handoff. The skills list below names each
workflow.

The typical implementation flow starts with `wayfinder`, which maps a loose or oversized idea into
decision-sized chunks. `grill-me` resolves a selected direction through adversarial questioning, and
`prototype` answers questions that need disposable executable evidence, and loads on its own for
prototype and spike requests. `brief` writes the settled decisions, the plan, and the current state
into an ignored local document that the implementing session keeps current, so the work survives
compaction and sub-agents can read it. `tdd` implements observable behavior through a
red-green-refactor loop over a frontier of behaviors, and loads on its own for implementation
requests. `review-changes` reviews the unpublished changes in the checkout through focused lanes,
fixes accepted findings, verifies the fixes with the lanes that reviewed them, and reruns the lanes
those fixes invalidated; `tdd` applies it at completion, and `git:create-pr` applies it before
publishing. Use `handoff` when another agent session should continue the work from an ignored local
context document. Use `retro` after a session to find changes to instruction files, checks, review
rules, and tools that would make later sessions cheaper; it reports findings and changes nothing.

`codebase-design` is a shared background discipline consumed by the user-facing workflows.
`wayfinder`, `grill-me`, `prototype`, `tdd`, `diagnose`, `improve-codebase-architecture`, and
`improve-codebase-tests` apply `decision-records` to read the records that touch their scope and to
write records for the choices they settle; `decision-records` also loads on its own for requests to
record or check a decision. `ubiquitous-language` and `decision-records` together are the plugin's
surface for language and decisions: `ubiquitous-language` keeps the ubiquitous language in
`AGENTS.md`, and `decision-records` keeps architecture decision records under `docs/adr/`, following
domain-driven design's separation of the shared language from the decisions expressed in that
language. `diagnose`, `improve-codebase-architecture`, `improve-codebase-tests`, and
`dependency-maintenance` remain focused workflows for their respective concerns. `dependency-policy`
holds default dependency rules, so a repository's `AGENTS.md` carries only the rules that differ; it
loads on its own when a session changes a dependency or a toolchain version, and
`dependency-maintenance` applies it on each point where a repository's policy is silent.

On Claude Code, the bundled `code-review` skill competes with `review-changes` for generic review
prompts. To keep the bundled skill typable as `/code-review` but stop its implicit invocation, set
`"skillOverrides": { "code-review": "user-invocable-only" }` in settings. When no bundled skills
should load at all, set `disableBundledSkills: true` instead.

Some skills adapt material from Matt Pocock's MIT-licensed
[`mattpocock/skills`](https://github.com/mattpocock/skills) repository and Caldo's MIT-licensed
[`caldoai/skills`](https://github.com/caldoai/skills) repository. The adapted skills and each
source's license notice are in [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md).

## Skills

- `engineering:brief`: Keep a local working brief of the decisions, plan, and state of settled work
  through implementation.
- `engineering:codebase-design`: Apply shared deep-module and interface-design discipline.
- `engineering:decision-records`: Record, update, or supersede architecture decision records, and
  read the records that touch an area before a change there.
- `engineering:dependency-maintenance`: Review dependency update PRs, merge ready ones, sync local
  state, refresh repo-pinned tooling, and file linked follow-up issues.
- `engineering:dependency-policy`: Apply default rules for choosing, bounding, overriding, and
  locking dependencies and toolchain versions where the repository states none.
- `engineering:diagnose`: Diagnose bugs through a tight red-capable loop, minimization, falsifiable
  probes, and regression evidence.
- `engineering:grill-me`: Stress-test a plan, decision, idea, or design until the user confirms
  shared understanding.
- `engineering:handoff`: Save a compact local continuation document for another agent session.
- `engineering:improve-codebase-architecture`: Find focused, evidence-backed module deepening
  opportunities.
- `engineering:improve-codebase-tests`: Find evidence-backed test-suite improvement opportunities.
- `engineering:prototype`: Create disposable exploratory code to answer one design question.
- `engineering:receiving-feedback`: Triage and respond to existing review feedback.
- `engineering:retro`: Review agent sessions for improvements to the agent's environment, and report
  findings in severity order.
- `engineering:review-changes`: Review unpublished changes in the checkout through focused lanes,
  fix accepted findings, and rerun invalidated lanes.
- `engineering:tdd`: Build features or fixes with a red-green-refactor loop.
- `engineering:ubiquitous-language`: Create, update, or review the project's ubiquitous language in
  `AGENTS.md`.
- `engineering:wayfinder`: Map a loose idea into decisions, dependencies, frontier, fog, and
  excluded scope.
