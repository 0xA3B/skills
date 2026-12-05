---
name: commit
description: >-
  Use whenever the session creates a git commit: when the user asks to commit, including as one step
  of a larger request such as "commit and push" or "the tests pass, so commit", or to commit only
  part of the changes. Do not use to draft a message or a split plan without committing, or to amend
  or rewrite existing commits (tidy-history).
license: MIT
argument-hint: "[instructions]"
---

# Commit

Commit the intended changes as new commits, each with one logical purpose and a message that follows
the repository's convention.

## Outcome

Finish in one of these states:

- every intended change is committed, each commit has one logical purpose and one rollback boundary,
  and each message other than a correction's `fixup!` subject passed the repository's commit rules;
- the commit plan and its messages are reported and nothing is staged, because the request asked for
  a dry run, a message draft, or split guidance;
- a precise blocker is reported: a merge, rebase, cherry-pick, or revert in progress, conflicts,
  overlapping hunks that cannot be split into the planned units, or nothing to commit.

## Authority and boundaries

A request to commit authorizes staging and committing the intended changes, asking only at the
breaking-change checkpoint.

- **Scope.** A request that names a path or concern, such as "only the docs" or "skip the config",
  sets the scope. A request that names none, such as "commit" or "commit everything", covers all
  coherent current work for the task: leave out unrelated, pre-existing, and local-only artifacts,
  and include generated outputs when the work or repository policy requires them.
- **Push.** Push only when the request asks for it: run `git push`, or
  `git push --set-upstream <remote> HEAD` with the repository's push remote when the branch has no
  upstream. Report a rejected push without retrying it with force; a force push belongs to
  `git:tidy-history`.
- **New commits only.** When a request needs an existing commit amended, reworded, folded, or split,
  commit the new content here, then apply `git:tidy-history` to rewrite the history; that request
  also authorizes its lease-only force push of a published branch.
- **Breaking-change checkpoint.** When a unit's release impact can be read as breaking or
  non-breaking and neither the request nor release tooling settles it, ask the user before
  committing that unit, proposing the type and marker. When no user can answer, commit without the
  marker and note the assumption in the report.
- **Hooks.** Pass `--no-verify` only when the user's request asks for it.
- **Ignored paths.** Stage tracked paths and non-ignored untracked paths. When the user names an
  ignored path, do not force-add it; cite the matching ignore rule and report that the repository's
  ignore policy must change before the path can be committed.

The user's request and repository commit rules win over the message and partitioning defaults below:
a request for a single commit gets one commit.

## Commit messages

Before drafting, read applicable commit rules: rules the user names, commit linter config
(commitlint, commitizen), `commit-msg` hooks, and written conventions in CONTRIBUTING, AGENTS, or
CLAUDE files. When release tooling (semantic-release, release-please, conventional-changelog) is
present, read enough of its config to know which types, scopes, and breaking-change markers drive
changelogs and version bumps.

- When the user or repository names another message convention, follow it instead of the
  Conventional Commit rules below and in `conventional-commits.md`; partitioning, workflow, and
  reporting still apply using that convention's kinds of change in place of types.
- Otherwise write Conventional Commit messages: `type(scope): subject`, or `type: subject` for
  cross-cutting work. Use a lowercase type, a short hyphenated noun as scope, and an imperative
  subject that starts lowercase (except for acronyms or proper nouns such as `HTTP`) and omits a
  trailing period. Keep the header within 72 characters when practical. When a footer,
  breaking-change marker, or choice between types is in doubt, read
  [conventional-commits.md](references/conventional-commits.md).
- Choose `feat`, `fix`, `!`, and `BREAKING CHANGE:` by release impact, not diff size; when release
  tooling is present, its rules decide.
- Choose a scope from the change's intent or established repository scopes, not a folder name.
- Name the resulting behavior, boundary, or user-visible outcome in the subject. Use a generic verb
  such as `update`, `tune`, or `refine` only when a more specific result would mislead.
- Add a body or issue footer only for durable context specific to the commit: explain why the change
  exists without restating the diff. Keep identifiers out of the subject unless repository policy
  requires them, and place a change request's overall reference on the change request rather than on
  every commit.

## Partitioning

Split units that differ by:

- Conventional Commit type, such as `feat` and `fix`;
- scope, such as `api` and `ui`;
- rollback boundary, when one unit can be reverted without the other;
- target commit, for corrections.

Keep changes together when one behavior needs all of them and they would be reverted together.

A **correction** only fixes, completes, or formats lines introduced by a single commit on the topic
branch that is not on its target. Resolve and fetch the target as
[TARGET-BRANCH.md](../../references/TARGET-BRANCH.md) directs, and find that commit with `git blame`
or `git log -L`. Commit each correction with `git commit --fixup=<target-sha>`, one commit per
target commit even when parts are jointly required; because `git:tidy-history` folds by the
resulting `fixup! <target subject>` subject, the message rules above do not apply. When another
commit on the topic branch shares the target's subject, use
`git commit -m "fixup! <full-target-sha>"` instead (autosquash folds a shared subject into the
oldest matching commit). Changes that add behavior, or correct a commit the target already contains,
are ordinary commits.

## Workflow

1. Run `git status` and inspect staged changes, unstaged tracked changes, and untracked non-ignored
   files in scope. If a merge, rebase, cherry-pick, or revert is in progress, conflicts remain, or
   nothing in scope changed, report that blocker and stop.
2. Plan the commits: assign every in-scope change to exactly one unit by the partitioning rules, or
   mark it uncommitted with the reason, and choose each unit's message (or target commit for a
   correction). For a dry run, message draft, or split guidance, report the plan and stop here.
3. Commit units in dependency order. For each unit:
   1. Unless the unit is a correction, validate the drafted message: run the repository's commit
      linter when it accepts a file or stdin, or check it against the rules above.
   2. Stage the unit and confirm `git diff --cached --name-only` lists only its files and — for a
      file shared with another unit — `git diff --cached -- <file>` shows only this unit's hunks.
      Unstage anything else before committing.
   3. Run `git commit` as its own command, not chained with staging or another commit. If a commit
      is rejected, resolve the rejection before staging the next unit (the unit stays staged). If a
      sandbox blocks the commit (such as signing), rerun the commit outside the sandbox.

   Step 3 is done when every intended change in scope is committed and no change in scope remains
   staged.

4. If the request asked for a push, push as **Push** directs; the step is done when the push
   succeeds or its rejection is reported.

## Report

Report each commit created, each path left uncommitted with the reason, the push result when a push
was asked for, and each assumption that could change a commit's type, scope, breaking-change marker,
or partitioning.
