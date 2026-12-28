---
name: optimize-trigger
description: >-
  Use when asked to tune when a plugin or repo-local skill in this repository is implicitly invoked,
  to run its trigger evals, to review or change its trigger fixture, or to find out why it triggers
  too often or fails to trigger.
license: MIT
argument-hint: "[skill-path]"
---

# Optimize trigger

Improve when a plugin or repo-local skill is implicitly invoked. This skill owns fixture review,
eval execution, failure interpretation, and description edits; the eval runner only runs cases and
reports evidence.

## Outcome

Improve one skill's implicit invocation behavior until committed trigger fixtures pass, or report
the specific fixture, eval-runner, or description blocker.

Stop when trigger evals pass for the target skill, when the requested edits are done and no eval run
was approved (step 4), when the target is a manual-only skill (unless the user explicitly asks for
advisory review), or when remaining failures require a user decision about the intended trigger
boundary.

## Target scope

- Target plugin skills under `plugins/<plugin>/skills/<skill>/` or repo-local skills under
  `.agents/skills/<skill>/`.
- Apply only to implicitly invokable skills (`disable-model-invocation` absent or `false` in
  `SKILL.md`, and `policy.allow_implicit_invocation: true` when `agents/openai.yaml` is present;
  plugins not targeting Codex omit `agents/openai.yaml`).

## References

- Before reviewing, adding, or changing a fixture case, read
  [fixture-contract.md](references/fixture-contract.md) for case format, routing assertions,
  compound cases, `allow-read`, `applies`, and workspace seeds.
- Before interpreting a FAIL, ERROR, `wrong-skill`, dependency-load, or timeout result, or debugging
  a run, read [harness-notes.md](references/harness-notes.md) for how the eval runner stages skills,
  classifies invocations per agent, and ends cases.

## Workflow

1. Inspect the target skill's `SKILL.md`, `evals/triggers.yaml`, and, when present,
   `agents/openai.yaml`.
2. Confirm the skill is implicitly invokable per "Target scope". If it is manual-only, warn the
   user; provide advisory review only if they explicitly asked for it, and otherwise stop.
3. Verify fixture coverage before running the eval:
   - at least one clear positive case
   - at least one clear negative case
   - near-miss cases exercising the description boundary
4. Before the first eval run, get the user's approval as the validation rules in `plugins/AGENTS.md`
   require. Approval covers every run this pass needs, reruns included. Without approval, finish the
   requested edits, skip to step 12, and report which evals did not run. Separate diagnostic runs
   (`--case <id>` without `--with-dependents`, allowed while wording changes) from gate runs (every
   other run, including the target's full fixture). Run gate runs without `--repeat` (which
   multiplies eval time) and only when every applicable condition holds:
   - If any skill's `description` or `when_to_use` differs from `main` (or from where this pass
     started) in more than mechanical or incidental wording, the prose lane of
     `engineering:review-changes` has reviewed that exact wording and its accepted fixes are
     applied. Any later wording edit requires another review before the next gate run.
   - If the branch or this pass changes eval-runner code, the code lanes
     `engineering:review-changes` selects for it have reviewed the exercised code and their accepted
     fixes are applied.
5. Run every trigger eval unsandboxed — each case's agent CLI applies its own sandbox, and running
   inside another sandbox ends every case as ERROR with an environmental-failure note. Start with
   the target's fixture:

   ```bash
   mise exec -- pnpm eval:trigger -- plugins/<plugin>/skills/<skill> --agent <both|claude|codex>
   mise exec -- pnpm eval:trigger -- .agents/skills/<skill> --agent both
   ```

   - Match `--agent` to the skill's eval-supported targets (`both` for repo-local skills and plugins
     targeting both Claude Code and Codex; `claude` or `codex` when targeting only one). The
     `description` is one shared trigger contract, so it should pass on every eval-supported agent
     the skill's plugin targets.
   - Keep the default models (`gpt-6.2-sol` for Codex, `claude-opus-5-6` for Claude Code, `medium`
     effort) so results measure real trigger boundaries rather than smaller-model proxies; pass
     `--model` and `--effort` to spot-check other models or match a different working setup.
   - Narrow a single-skill run with `--case <id>` or `--fixture <path>`. Widen fixture selection
     (with identical staging) via:
     - `mise exec -- pnpm eval:trigger:plugin -- plugins/<plugin> --agent <both|claude|codex>` (all
       implicitly invokable skills in one plugin)
     - `mise exec -- pnpm eval:trigger:marketplace -- --agent both` (every catalog fixture)
     - `mise exec -- pnpm eval:trigger:marketplace -- plugins/<plugin>/skills/<skill> [more paths] --agent both`
       (selected plugin skills only; a skill absent from one agent's catalog is skipped with a
       notice on that lane)
   - Staging spans the target's deployment context (see `harness-notes.md`), so a description edit
     in one plugin can flip another skill's results. When a Codex result prints
     `wrong-skill <label>` and the prompt is about that skill, list it under `allow-read` (see
     `fixture-contract.md`). Otherwise, fix the boundary between both descriptions rather than
     editing the target alone. On a routing assertion, `alternate <label>` firing alone marks the
     passing outcome; any other skill prints as `wrong-skill` and fails the assertion.

6. Read the report and failed case outputs under `.local/skill-evals/trigger/`. Before editing a
   description for a FAIL, verify that `Checkout:` names the checkout and branch under test and each
   `Agent:` line matches your selected model and the same agent version as any run you compare
   against (`report.json` records the same fields); if either mismatches, rerun from the right
   checkout or agent before interpreting results. Treat a timeout skip (printed as a weak signal) as
   unresolved, not passing.
7. Before editing a description for a failed or flaky case, judge the case: would a real user send
   its prompt, does it carry the input `fixture-contract.md` requires, and would a careful reader
   agree with its expectation?
   - If the case is at fault (ambiguous or contrived prompt, or missing input), reword its prompt —
     and its rationale only to match — so it still tests the boundary its rationale named before the
     rewrite, keep its expectation, and report the rewrite. Never reword a case only to make it
     pass.
   - If a careful reader would expect the opposite outcome, or the case tests a boundary the skill
     need not draw, propose changing its expectation or deleting it; both are user decisions.
8. Otherwise fix the predicate per "Trigger contracts" in `writing:agent-instructions`: for a false
   negative, clarify the required words and context for a phrase-triggered skill or restate the
   predicate over the work for other skills. For a false positive, narrow the predicate, adding an
   exclusion only when another skill owns the request or the case still fails. Because every session
   loads the description, add no wording (exclusions included) that serves only one narrow case; if
   a sound case still fails after that, report it as a user decision about the boundary. Once the
   fixture passes, drop each exclusion whose case passes a diagnostic run without it.
9. When only Claude Code needs different tuning, adjust the Claude-only `when_to_use` frontmatter
   key instead of forking the shared `description` (Claude appends `when_to_use` to `description`
   under a 1,536-character combined cap, per `plugins/AGENTS.md`; other plugin targets ignore it).
10. When a repo-local target overlaps a marketplace skill (`wrong-skill` in either direction), fix
    the repo-local description. Marketplace descriptions serve every installation; edit one only
    when the overlap would also misfire without repo-local skills.
11. Re-verify after edits:
    - **Failed or flaky cases (diagnostic run):** rerun with `--case <id> --repeat 3` every case
      that failed in any run of this pass (even if it passed since) and every case the user or an
      open issue names as flaky. Run only on the agents it failed on or that the user or issue names
      (`--agent codex` or `--agent claude`, or `--agent both` when neither names one and the target
      supports both; gate runs cover all eval-supported targets). Count a case fixed only at
      `3/3 passed`; any lower tally stays a failure, including a flaky one. If an attempt prints
      ERROR, fix the environment and rerun before judging the case; otherwise return to step 7 (a
      flaky tally often marks a prompt straddling the boundary). Leaving a flaky case out of the
      gate run is a user decision.
    - **Gate rerun with dependents:** once step 4's gate conditions hold, rerun with
      `--with-dependents` the fixtures of every skill whose `description` or `when_to_use` changed
      and every skill named in `wrong-skill` results, matching `--agent` to each target's
      eval-supported agents (`--with-dependents` runs dependent cases under their own fixtures and
      lanes). For multiple plugin skills, run one marketplace selection:
      `mise exec -- pnpm eval:trigger:marketplace -- <skill-path> [more paths] --agent both --with-dependents`.
      Because the marketplace selection refuses repo-local paths, run each repo-local target
      individually: `mise exec -- pnpm eval:trigger -- <skill-path> --agent both --with-dependents`.
    - **Seed edits:** after changing a workspace seed, rerun its seeded cases with
      `mise exec -- pnpm eval:trigger -- --seed <seed> --agent both`.
12. Run repository validation for changed files:

    ```bash
    mise exec -- pnpm lint:plugins
    mise exec -- pnpm format:check
    mise exec -- pnpm lint
    mise exec -- pnpm typecheck
    ```

## Boundaries

- Before editing a skill other than the target to fix a `wrong-skill` result, check for open
  `feedback` issues with a `wait` disposition and `.local/feedback-deferred/` records for that
  skill. If either exists, leave that skill unchanged and report the `wrong-skill` result with the
  record.
- Treat any change to how the eval runner attributes an invocation (such as a verdict or
  dependency-load rule) as a user decision: present the failing cases and proposed rule, and
  implement it only after user approval.
- Change skill behavior or body instructions only when the trigger boundary requires it. Add an
  `applies` entry — and the body reference it requires — only when that workflow applies the
  referenced skill in a step; never add `applies` merely to hide real overlap as a dependency load.
- Do not add trigger evals to `mise exec -- pnpm check`; this is a development workflow, not a
  routine gate.
