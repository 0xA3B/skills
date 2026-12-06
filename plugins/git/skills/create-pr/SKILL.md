---
name: create-pr
description: >-
  Use when the user asks to create, open, or publish a GitHub pull request (PR) or GitLab merge
  request (MR) from the current branch, or to update an existing one or add or push changes to it,
  including as the last step of a request such as "commit, push, and open a PR". Do not use to edit
  only a PR's title or description, or to draft a description or validate a branch without
  publishing.
license: MIT
argument-hint: "[target|instructions]"
---

# Create PR

Prepare a branch operationally and create or refresh its change request.

## Outcome

Finish with one open, non-duplicate change request whose source head is committed, validated,
pushed, and assessed against its target. Report a precise blocker instead when conflicts,
authorization, validation, or forge state prevent that outcome.

## Authority and boundaries

- Push normally after validation.
- Rebase unpublished topic history only when the merge policy selects rebase and the operation is
  conflict-free.
- Rewriting existing topic-branch commits belongs to the manual-only skill `git:tidy-history`.
  Require explicit authorization before any rewrite of published remote history (such as rebasing a
  published branch onto an updated target); when authorized, fetch first and use
  `--force-with-lease`, never `--force`.
- Never resolve merge or rebase conflicts, rebase a target branch onto a topic branch, bypass hooks,
  or merge the change request.

## Forge and target

Use **Change request** for the forge-neutral object, **Pull request** in the GitHub lane, and
**Merge request** in the GitLab lane.

Select the remote that hosts the target: the remote the user names, else the remote whose repository
an open change request targets, else the only remote; if several remotes remain, stop for a user
decision. Resolve the forge from that remote; support GitHub and GitLab and stop on another or
ambiguous forge. Read [FORGE-TOOLS.md](../../references/FORGE-TOOLS.md) for agent-host tool
preference and fallbacks, then read the matching forge lane:

- GitHub remote: [GITHUB.md](references/GITHUB.md) (inspection fields, create and refresh
  invariants, fallback `gh` commands, merge semantics).
- GitLab remote: [GITLAB.md](references/GITLAB.md) (inspection fields, create and refresh
  invariants, fallback `glab` commands, merge semantics).

Resolve the target as [TARGET-BRANCH.md](../../references/TARGET-BRANCH.md) directs. Fetch and prune
the selected remote before comparing heads. When deciding whether a body of work should split across
multiple change requests or target another topic branch in a stack, follow
[DELIVERY-PLAN.md](../../references/DELIVERY-PLAN.md).

## Workflow

### 1. Establish a topic branch

Inspect branch, worktree, upstream, remotes, in-progress Git operations, and existing change
requests. Stop during an unresolved merge, rebase, cherry-pick, or revert.

If currently on the target branch, create a topic branch before committing while preserving local
commits and changes; do not move or reset the target ref merely to make branch creation convenient.
Follow any repository branch-naming convention; otherwise infer a concise type-and-purpose name from
the change, asking only when intent is genuinely ambiguous.

If `engineering:review-changes` is available, the session holds authoring context for any
unpublished changes as that skill defines it, no review in this session has covered them since their
last change, and the user has not said the review is done or asked to skip it, apply
`engineering:review-changes` to them; otherwise continue without a review.

Apply `git:commit` to intended uncommitted changes without pushing (step 3 publishes the branch),
and continue only with a clean worktree. If an open change request already exists for the topic
branch:

- if its target matches the resolved target, reuse it;
- if the user explicitly selected a different target, retarget through the forge lane, refetch its
  metadata, and reassess its diff and mergeability;
- on any other target mismatch, stop for a user decision and never create a duplicate.

Do not reuse a closed or merged change request without an explicit user decision.

Step 1 is done when the worktree is clean on a topic branch, the resolved target is fixed, and
either a reusable open change request is identified or none exists.

### 2. Select a merge path

Read [MERGE-METHOD.md](../../references/MERGE-METHOD.md) and apply its selection order, running its
durable-SHA search only when the selected path would rebase or squash topic commits.

For a rebase or squash path, inspect ignored text only when repository guidance, the invocation, or
a known hand-off artifact identifies it; record matching local paths and SHAs for `git:merge-pr`
cleanup instead of crawling ignored trees.

Test the selected path's feasibility without leaving the working branch partially rewritten. If
rebase conflicts but the forge can merge the unchanged topic cleanly, keep the branch and select a
merge commit. If the selected path requires conflict resolution, restore the original state, report
the conflicting commits and files, and stop.

Step 2 is done when the expected merge method is recorded and the branch is at its original head;
the forge performs a selected rebase at merge.

### 3. Validate and publish

Run the repository's documented full pre-PR or local validation gate. Without one, use the project's
script surface to run the smallest credible format, lint, typecheck, and test set covering the whole
change. Do not weaken validation to publish faster.

Before publishing, author the change request from the initiating request, linked issues or tickets,
the effective diff, and the decisions behind the final solution:

- Treat repository title rules and title or description templates as project conventions, preserving
  their required structure and fields.
- Without a repository title convention, write a Conventional Commit title for the overall outcome,
  keeping issue and ticket identifiers out of the title.
- When `writing:technical-writing` is available, apply it to the description (it owns the prose and
  its change-description reference). Start with why the change exists, then describe the overall
  solution and why it was chosen, without inventorying commits or files.
- Omit the `@` prefix from review bot names in the title and description; a mention can start that
  bot's task.
- Name intentional boundaries, reviewer-sensitive risks, migrations, rollout needs, and follow-up
  work when they affect review or use.
- When targeting the default branch and fully resolving an issue, use the forge's closing form
  (`Closes #123`). For related work that remains open, use the project's reference form
  (`Refs: #123`, ticket key, or link). Follow the external tracker's convention when it differs.
- Include validation evidence only when it adds information beyond required CI (manual behavior
  checks, local checks absent from CI, checks not run, or known failures).

Write any description body file or other on-disk draft under the scratch location named in
repository instructions in a `<topic-branch>/` subdirectory (such as `feat/retry/` for
`feat/retry`), or in the system temporary directory if none is configured.

After authoring:

1. push the topic branch normally, unless the agent-host create tool pushes the branch as part of
   creating the change request;
2. create the change request through the selected forge lane with the authored title and completed
   description — ready for review unless the user explicitly asks for a draft — or refresh an
   existing one's title and description when they no longer match the effective diff.

Record the change-request URL, target, and exact source-head SHA.

### 4. Observe initial CI

Observe required CI on the published head, preferring an agent-host watcher as
[FORGE-TOOLS.md](../../references/FORGE-TOOLS.md) directs, or bounded polling otherwise. When
polling, treat ten minutes without observable job, step, log, or state progress as a soft inactivity
timeout, continuing past ten wall-clock minutes while CI is clearly advancing. Stop immediately on a
failed, errored, or demonstrably stalled required check.

On timeout, report the exact pending checks and keep the change request without cancelling CI or
claiming validation failed. Step 4 is done when every required check on the published head passes,
or a stop or timeout is reported.

## Completion and hand off

Report:

- forge, change-request URL, source head, and target;
- whether the request was created or reused;
- expected merge method and any identity constraint;
- ignored SHA references and working artifacts recorded for `git:merge-pr` cleanup;
- commits created and push result;
- whether `engineering:review-changes` ran, or why it did not;
- local validation and initial CI state;
- blockers or pending work.

At the hand off after publishing the head, route by forge and requested outcome:

- On GitHub, continue into `git:babysit-pr` if the user's request asked for the review loop, or
  asked to merge and either automated review activity appears on the change request or repository or
  a required check failed.
- Otherwise, if the user's request asked to merge, continue into `git:merge-pr`.
- Otherwise, stop and recommend `git:babysit-pr` on GitHub or `git:merge-pr` on GitLab.
