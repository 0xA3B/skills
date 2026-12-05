---
name: dependency-maintenance
description: >-
  Review dependency update PRs, such as Dependabot, Renovate, lockfile maintenance, security, and
  runtime updates, across package managers and forges: merge the ones that are safe, sync local
  dependency state, refresh repo-pinned tooling through small maintenance PRs, and file linked
  follow-up issues for breaking changes, validation failures, and useful new features.
license: MIT
disable-model-invocation: true
---

# Dependency maintenance

Review dependency update PRs, merge only updates that are ready as-is, refresh repo-pinned
dependency tooling, and leave durable follow-up state for anything that needs code, migration, or
product judgment.

An explicit invocation is a full maintenance pass: dependency PR triage and merges, local sync, and
repo-pinned tooling refresh. If the user narrows the scope, do only the named part and report what
was skipped.

## Repository policy precedence

Everything in this skill is a default. Read the repository's own dependency policy during discovery
(in agent guidance, a dependency policy document, contributing docs, or updater configuration)
before classifying anything. That policy wins on any point it covers: bound posture, lockfile
ownership, lock and transitive refresh, update cadence, cooldowns, merge signals, and repo-owned
pins. Where the repository is silent, apply `engineering:dependency-policy` and the defaults below.

## Boundaries

- Do not write application, library, configuration, or tooling code to adapt to dependency changes.
- Do not create implementation branches or PRs for migration or adaptation work unless the user
  explicitly expands the scope.
- Do not merge a dependency PR with unresolved breaking changes, unexplained validation failures, or
  unclear diff scope.
- Do not invent repository labels by default; discover existing labels first and use the closest
  existing state labels when helpful.
- Do not update user-global tools or machine-wide package managers; keep tooling updates scoped to
  tracked, repo-pinned state unless the user explicitly asks for a separate global-tool task.
- Do not change runtime majors, package-manager policy, or CI setup as a drive-by tooling refresh
  when release notes or the diff indicate migration work.
- Do not create or edit dependency policy or updater configuration; treat updater configuration as
  classification evidence only. When an updater defect blocks dependency PRs, record the blocker,
  file a follow-up issue, and leave the PRs blocked; a user-authorized fix is a separate task.
  Report the gap or conflict at the end.

Allowed side effects are limited to dependency PR review, safe dependency PR merges, local
fast-forward and install/runtime refreshes, PR labels and comments, follow-up issue creation, and
repo-pinned tooling update PRs during full maintenance passes.

## Workflow

### 1. Discover

Identify the repository, current and default branches, forge, dependency bot conventions, open
dependency PRs, and local validation commands from:

- the repository's dependency policy (surfaces named under Repository policy precedence);
- forge metadata: PR title, author, labels, checks, merge state, review state, linked issues, and
  bot comments;
- repository metadata: `AGENTS.md`, README, CI workflows, package manager files, lockfiles,
  tool-version files, and dependency bot configuration;
- existing state labels (such as dependency, blocked, migration, security, breaking-change,
  needs-investigation, or do-not-merge).

Record whether a written dependency policy exists separately from updater configuration; configured
rules bind decisions, but a configured repository may still lack written rationale. Use the
repository's own CLIs and auth wrappers when present, and match the forge and bot from local context
rather than assuming one.

### 2. Understand each PR

For each dependency PR, inspect enough evidence to classify it:

- updated packages, versions, ecosystems, and update kind (direct, transitive, grouped, runtime,
  package-manager, action, plugin, or lockfile-only);
- diff scope: manifest changes, lockfile churn, generated files, CI config, and package-manager
  policy;
- check status, mergeability, review requirements, security severity if relevant, and whether the PR
  is already superseded;
- repository impact: imported APIs, configured plugins or actions, runtime compatibility, test
  coverage, and affected code paths.

### 3. Research release notes

For direct major and minor bumps, read upstream release notes, changelogs, migration guides, or
advisories. For patch bumps, research when the package is security-sensitive, the diff is unusual,
checks fail, or runtime/tooling behavior is touched.

Look for:

- breaking changes, removals, deprecations, migration steps, changed defaults, compatibility
  constraints, and security advisories;
- new features with concrete value for this repository;
- toolchain ownership changes: minimum runtime versions, lockfile format, package-manager policy, or
  CI setup.

If release-note evidence is unavailable, say so and classify from diff, tests, and repository usage
with that uncertainty explicit.

### 4. Classify

Classify every PR before acting:

- `merge as-is`: every check run and commit status on the head is green (any pending or failed check
  or status disqualifies it even if CI is green), merge state is clean, diff scope is understood,
  and release-note review found no required migration.
- `blocked`: checks, permissions, branch state, policy, or missing access prevent a safe decision.
- `needs migration`: a breaking change or changed default likely requires code or configuration
  work.
- `needs investigation`: evidence is insufficient or validation failure cause is unclear.
- `unsafe`: the PR should not merge in its current form.

Merge only `merge as-is` PRs; a grouped PR is ready only when every meaningful bump in the group is
ready. Add `feature follow-up` as a non-blocking annotation when a release includes a feature
specifically useful to this repository.

Cooldowns and provenance apply to the artifacts a lockfile or resolver selects, not only the version
tag. Unlike registry packages, release-asset tools can pass a cooldown by tag date before their
assets publish or exist. Before treating such a release as eligible — or blaming a missing-artifact
or lockfile failure on the updater — confirm the selected artifacts exist and measure cooldown from
their publish date.

Each classification binds to the head and base it inspected. Any changed head or moved base (from a
merge, rebase, or updater repair) invalidates the classification whether or not the PR is about to
merge: reclassify the new head from its effective diff against the current base (earlier PR bodies
and release-note scope may be stale) and refresh labels, comments, and linked issues. When a blocker
fix merges or a linked investigation issue closes during the pass, reclassify each PR it covered.

Because updater bots act asynchronously, if the base moved and the updater has not produced a new
head, trigger a refresh through the updater's own controls rather than updating the branch by hand,
and wait for the regenerated head and fresh checks. After a bounded wait with no response, leave
durable blocker state naming the pending refresh and report the wait.

### 5. Create durable follow-up state

For each unmerged PR, leave recoverable state:

- Apply matching existing state labels.
- Comment on the PR with the blocker, evidence, and linked issue if no durable explanation exists.
- File a follow-up issue for required migration work, failed validation needing investigation, or a
  concrete repository-specific feature opportunity; skip issues for routine minor notes or generic
  feature lists.
- Link the issue back to the PR with a footer such as `Ref: #123` and neutral language (`Related PR`
  or `Follow-up for`); avoid `Fixes:` or `Closes:` unless closing is intentional.

Include in each follow-up issue:

- for a dependency issue: dependency name, old and new versions, ecosystem, and PR link;
- for an updater or configuration investigation: affected managers and PRs, policy invariant at
  stake, observed status or log evidence, and reproduction or rerun steps;
- release-note or changelog evidence with source links when available;
- expected repository impact and files, commands, or workflows involved;
- suggested next action and required validation;
- category: required migration, investigation, or optional feature adoption.

### 6. Merge ready PRs

Merge only through the repository's normal forge path and merge strategy. Before each merge, verify:

- the PR still targets the intended branch and the merge targets the inspected head — pass the
  observed head SHA when supported (for GitHub, `gh pr merge --match-head-commit <sha>`); otherwise
  re-read the head immediately before merging and proceed only if unchanged;
- required checks and reviews pass or are explicitly not required by repo policy;
- no linked blocker, migration issue, or release-note finding makes the PR unsafe as-is.

Merge serially unless the forge has a merge queue or batching mechanism that owns recalculation:
each merge moves the base and invalidates remaining classifications, so reclassify per step 4 and
re-verify mergeability and checks before the next merge.

When an open vulnerability alert is in scope, map it to the affected dependency path and vulnerable
range, merge the PR head containing the patched version first, and require any recalculated
overlapping PR to retain the patch. Confirm the forge alert reaches its fixed state after merging; a
clean package-manager audit does not substitute for the alert closing.

If merge permissions fail, inspect auth and repository permissions before considering a workaround;
do not merge locally unless the user explicitly asks.

### 7. Sync local state

After merges succeed, sync local state only when the worktree is clean or the user explicitly
approves working around local changes. Use the repository's canonical workflow:

- fast-forward the default branch;
- install or activate pinned runtimes;
- refresh dependencies from existing lockfiles using frozen, locked, or equivalent install modes,
  unless the user asked to regenerate locks or repository policy assigns lock/transitive refresh to
  routine maintenance;
- run the smallest complete validation gate defined by the repository.

When regenerating locks, prefer commands that leave manifests untouched (several package managers'
update commands silently rewrite declared version specs, violating bound posture); verify flags
against the tool's `--help` rather than assuming.

Keep local refresh separate from source edits. If install or validation fails, report the failing
command, classify remaining work, and create durable follow-up state when appropriate.

### 8. Refresh repo-pinned tooling

In a full maintenance pass, after dependency PR decisions and merges finish, inspect repo-pinned
tools that dependency bots may not cover (runtime pins, package-manager pins, tool lockfiles, CI
setup actions, plugin versions) alongside existing updater coverage to avoid duplicate work and
classify blocked PRs.

Evaluate each newer release against repository policy and its selected artifacts (step 4), sorting
into the first matching state:

- **Routed to manual ownership**: policy assigns the tool or version class to manual work (not a
  deferral; the follow-up issue rule below applies).
- **Deferred by time**: a cooldown or schedule window blocks the release. Report it as deferred and
  create no maintenance PR, exception, or follow-up issue unless it is an urgent security fix.
- **Actionable**: policy permits selecting the release now. Refresh it in this pass.

Keep tooling refresh in a separate local-change phase validated through the repository's canonical
install and check workflow. Include every generated manifest, version pin, lockfile, and related
metadata change needed to make the update reproducible, checking sibling surfaces pinning the same
tool (such as a tool lockfile, `packageManager`, `engines`, a version file, or a CI setup action) so
they stay in sync. Open a small maintenance PR through the normal branch, commit, and forge
workflow, and merge it once required checks pass and the diff stays limited to the tooling update.
If validation, PR creation, checks, or merge permissions fail, leave the PR or branch with durable
blocker context rather than forcing another path.

If an update requires migration, policy changes, major runtime changes, or unrelated source edits —
or policy routes it to manual ownership — and no open issue covers that release, file a follow-up
issue with the current version, available version, ownership surface, reason to update, and
suggested validation instead of broadening the PR.

## Final report

Before reporting, re-check every open dependency PR, reclassify any whose head or base changed per
step 4, and confirm every PR left blocked links to an open, actionable issue.

Include every field below: write `None` when a step ran and found nothing, and `Skipped: <reason>`
when a step did not run (whether narrowed by the user or blocked by a precondition such as a dirty
worktree). Missing fields read as omissions, not empty results; collapse fields into shared prose
only when every required fact stays explicit.

Report:

- Policy: which repository policy applied, and where it overrode this skill's defaults.
- Policy gaps: whether a written dependency policy exists, and any gap or conflict found.
- Merged PRs: each PR merged and the evidence making it safe.
- Open PRs: each PR left open, its classification, the labels, comments, and issues created for it,
  and its next action.
- Release notes: findings for major and minor bumps, including breaking changes and concrete useful
  features.
- Local sync and validation: commands run and failures.
- Tooling: releases found (sorted as actionable, deferred by time, or routed to manual ownership),
  maintenance PRs merged, and follow-up issues created.
- Security queue: each open vulnerability alert in scope, whether it reached its fixed state, and
  the PR or blocker holding it open.
