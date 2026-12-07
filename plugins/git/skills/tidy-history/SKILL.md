---
name: tidy-history
description: >-
  Rewrites a topic branch's commits into logical changes (fold, split, reorder, reword, or amend)
  without changing its final tree, and publishes the result with `--force-with-lease`. On `main`,
  the remote's default branch, or the change request's target, reports the plan without rewriting.
license: MIT
argument-hint: "[range|review|instructions]"
disable-model-invocation: true
---

# Tidy history

Rewrite a topic branch so its history reads as a sequence of logical changes. Tidy does not mean
minimal: keep every commit that is its own rollback boundary.

## Outcome

Finish in one of these states:

- the rewritten branch ends on the exact tree it had before, sits on the same base, and is published
  with a lease when it has a published ref;
- the history already meets the plan rules, and nothing was rewritten;
- review mode reported the plan, and each blocker fix mode would refuse on, without rewriting;
- a precise refusal or blocker is reported, and the branch is at its pre-tidy head, or, when the
  remote head moved during the push, at the rewritten head with the backup ref kept.

## Invariants

When the user's request conflicts with an invariant, keep the invariant and report the conflict with
the closest allowed result.

- **Same tree, same base.** The rewritten branch ends on the recorded tree and sits on the recorded
  base. When an instruction would change the tree (such as dropping a commit that changes files),
  fold that commit instead and explain why. Content changes belong to `git:commit`; base changes
  (such as rebasing onto an updated target) belong to `git:create-pr`.
- **Protected branches stay as they are.** A **protected branch** is `main`, the remote's default
  branch (read as [TARGET-BRANCH.md](../../references/TARGET-BRANCH.md) directs), or the change
  request's target, as well as any branch whose published ref names a protected branch on the
  remote. On a protected branch, run review mode even in a solo repository or when asked to rewrite
  it, and provide the rewrite commands if requested.
- **Lease-only publishing.** Publish only with `--force-with-lease=<remote-branch>:<recorded-sha>`
  (see step 4 for failed-push recovery). Never run a plain `--force`.
- **No conflict resolution.** Resolve no conflicts; step 3 defines how to back out.

## Modes

Run review mode on a protected branch or when the request asks only for the plan (such as a dry run
or "what would you change"). Otherwise, an explicit invocation authorizes fix mode: rewriting the
topic branch and publishing it under the invariants.

## Refusals

In any mode, refuse and cite the evidence when:

- a merge, rebase, cherry-pick, or revert is in progress;
- the forge reports the branch's change request merged.

In fix mode, also refuse and cite the evidence when:

- the branch is checked out in another worktree;
- `refs/tidy-history/<branch>` points to a commit not contained by the local head (an earlier run's
  restore point);
- the worktree has tracked changes outside the request's scope (rebasing requires a clean worktree);
- an ignored path from `git ls-files --others --ignored --exclude-standard --directory` collides
  with a path touched by a range commit (`git log --format= --name-only <base-commit>..HEAD`) or by
  intended changes (`git diff --name-only HEAD`) — equal paths or directory containment — because
  replaying those commits deletes or overwrites ignored files without warning;
- a commit in the range has an author email other than `git var GIT_AUTHOR_IDENT`;
- the range contains a merge commit (rewriting would linearize commits the target owns);
- another local branch, or a remote-tracking branch other than the published ref, contains a commit
  in the range, or the forge reports an open change request targeting the branch (rewriting would
  duplicate or orphan work held elsewhere).

Review mode rewrites nothing, so fix-mode conditions do not stop it: plan as usual and list each
holding fix-mode condition beside the plan as a blocker fix mode would refuse on.

## Workflow

### 1. Establish the range

Fetch the branch's remote, then resolve and fetch the target as
[TARGET-BRANCH.md](../../references/TARGET-BRANCH.md) directs. Set the range from the oldest commit
the user names through local head (rebasing replaces every later commit too), or else the commits
since the merge base with the target. Resolve the **published ref**: use the branch's configured
upstream, or else `<remote>/<branch>` when the remote has a branch of that name; its remote branch
name is `<remote-branch>`, and a branch with neither is unpublished. Record `<base-commit>` (the
parent of the range's oldest commit) and the published ref's head as `<recorded-sha>`. If
`<recorded-sha>` is not an ancestor of local head, stop: the remote holds commits the local branch
lacks.

Run the durable-SHA search in [MERGE-METHOD.md](../../references/MERGE-METHOD.md) over the range. If
a durable match requires stable commit identity: in review mode, list it as a blocker; in fix mode,
report it and rewrite only after user approval, otherwise stopping at the pre-tidy head.

When no refusal or check above stops the run: in fix mode, apply `git:commit` to intended
uncommitted changes; in review mode, plan over the committed range and report uncommitted paths.
Record the local head and its tree; the range runs through that head.

Step 1 is done when the range and recorded values are fixed, no refusal applies, and — in fix mode —
no tracked changes remain.

### 2. Plan

Judge each commit in the range against `git:commit`'s partitioning and commit-message rules. Plan
these changes, each with a one-line reason:

- **fold** a commit that corrects an earlier commit in the range (such as a review fix or format
  pass) into the commit it corrects, unless it stands alone as its own rollback boundary. Fold every
  `fixup!` commit into the commit its subject names by subject or full SHA (when several commits
  share that subject, identify the target from the changed lines); if an explicit user instruction
  keeps a `fixup!` commit separate, reword it instead;
- **split** a commit that mixes units the partitioning rules separate;
- **reorder** commits into dependency order when a fold or split needs it;
- **reword** a message that misdescribes its commit or breaks message rules;
- **drop** an empty commit.

An explicit user instruction on grouping (such as "squash these three into one") wins over
partitioning rules.

When the plan is empty, report that history is already tidy and stop. In review mode, report the
plan and stop:

```text
Range: 3f1c2a0..9d84e1b on feat/retry (base 3f1c2a0)
- fold   b71e04d "fix: address review feedback" -> 52aa9c3: corrects the retry cap in that commit
- reword 52aa9c3 "feat: add retry and logging and docs" -> "feat(client): retry stalled requests":
  the commit adds retries only
- keep   9d84e1b "test(client): cover the retry cap": own rollback boundary
```

### 3. Rewrite

When commands run in a sandbox, run every `git rebase` command outside it (including `--continue`
and `--abort`), because rebasing writes across the worktree and invokes the commit signer.

1. Set the backup ref `refs/tidy-history/<branch>` to the local head.
2. When every planned change folds a `fixup!` commit whose subject names exactly one commit in the
   range, run `GIT_SEQUENCE_EDITOR=true git rebase -i --autosquash <base-commit>`. Otherwise write a
   rebase todo using only `pick`, `fixup`, `drop`, `edit`, and `exec` (message-taking verbs require
   an interactive editor). Write each new message to a file, validate it as `git:commit` directs,
   set it with `exec git commit --amend --file=<message-file>` after the commit and its `fixup`
   lines, and run `GIT_SEQUENCE_EDITOR="cp <todo-file>" git rebase -i <base-commit>`.
3. When the repository documents a fast check (such as typecheck and unit tests), run it after every
   commit the rebase writes: pass `--exec "<check>"` to an autosquash rebase, or add `exec <check>`
   after each commit's last line in a written todo (replacing `--exec`).
4. To split a commit, mark it `edit`. At the stop, run `git reset HEAD^`, commit each ordinary unit
   under `git:commit`'s partitioning, message, and staging rules (running the fast check from item 3
   after each ordinary commit, handling failures as in item 5), commit any unit that corrects an
   earlier commit in the range with `git commit --fixup=<target-sha>` (or
   `git commit -m "fixup! <full-target-sha>"` when another commit in the range shares the target's
   subject), and continue with `GIT_EDITOR=true git rebase --continue`. When splitting produces
   `fixup!` commits, run the autosquash rebase from item 2 as a second pass under the same backup
   ref afterward; its `--exec` checks the commits those units fold into.
5. On a conflict, run `git rebase --abort` and drop the causing reorder from the plan; if the plan
   still conflicts without reorders, stop and report the conflicting commits. On any other
   non-`edit` stop (failed check, hook, or signature), run `git rebase --abort` and stop with the
   error. After an abort in the second pass, run `git reset --hard refs/tidy-history/<branch>`
   before replanning or stopping.

Step 3 is done when every rebase this step started has finished and no rebase is in progress.

### 4. Verify and publish

Verify that the new head's tree matches the recorded tree, `<base-commit>` is an ancestor of the new
head, every planned message appears on its commit, and no commit subject in the new range starts
with `fixup!`, `squash!`, or `amend!`. On any difference, run
`git reset --hard refs/tidy-history/<branch>` and stop with the difference.

When the branch has a published ref, push with
`git push --force-with-lease=<remote-branch>:<recorded-sha> <remote> <branch>:<remote-branch>`. If
the push reports failure, inspect the remote head with
`git ls-remote <remote> refs/heads/<remote-branch>` (a transport error can follow a successful
update):

- the new head: the push succeeded;
- `<recorded-sha>`: reset the branch to the backup ref and stop with the rejection;
- any other commit: keep the branch and backup ref, and stop with that remote head.

Delete the backup ref once verification passes and the push succeeds (or after verification alone
for an unpublished branch).

## Report

Report:

- mode, branch, target, base, and range;
- each planned change with its reason, and the old and new commit identifiers;
- the tree, base, and message check results;
- the push result with the lease value, or why nothing was pushed;
- when a change request exists and the head changed, that its reviews covered the old head;
- whether the backup ref remains and how to restore from it;
- every refusal or blocker with its evidence.
