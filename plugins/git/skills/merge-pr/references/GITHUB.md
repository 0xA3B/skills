# GitHub pull request merge

Prefer agent-host forge tools as [FORGE-TOOLS.md](../../../references/FORGE-TOOLS.md) directs.
Commands and fields below are fallback exemplars of the stated invariants; if an agent-host tool or
installed CLI lacks one, use an equivalent path that preserves the invariant and report any
deviation. Use the canonical `<pr-url>` for every fallback `gh pr` command so a fork checkout cannot
redirect the operation to its default repository. Use `<pr-number>` only in the merge commit
message.

## Inspect native gates

- Follow loaded account-routing guidance before identity-sensitive or mutating `gh` operations.
- Inspect `gh pr view <pr-url> --json` fields including `state`, `isDraft`, `headRefOid`,
  `baseRefName`, `mergeable`, `mergeStateStatus`, `reviewDecision`, `reviewRequests`,
  `statusCheckRollup`, `autoMergeRequest`, `mergedAt`, and `mergeCommit`.
- Inspect required checks with `gh pr checks <pr-url> --required --json`.
- Query the complete pull-request review-thread connection through `gh api graphql`; require every
  thread's `isResolved` value to be true, regardless of author.
- When a thread still needs a reply or resolution, prefer agent-host thread reply and resolution
  tools; otherwise use the same GraphQL surface: the `addPullRequestReviewThreadReply` and
  `resolveReviewThread` mutations, fed by the thread `id` from that query. `gh` has no native
  subcommand for either action.

Do not treat `mergeStateStatus=CLEAN` or green CI as proof that a non-required bot review passed.

## Merge

GitHub pull requests do not support true fast-forward merges; select `rebase`, `merge`, or `squash`
under the core policy.

Prefer an agent-host merge tool when it enforces the head-SHA match guard, leaves remote
source-branch deletion to Verify and delete, and satisfies the commit-message policy (including
squash merges when the repository's GitHub squash-commit default already uses the pull-request title
and number). Otherwise — including when a host merge tool deletes the source branch on merge, a
custom squash `--subject` or `--body` is needed, or an explicit user-authorized `--admin` override
applies — fall back to `gh pr merge`:

```text
gh pr merge <pr-url> --match-head-commit <head-sha> <method-flag>
```

- **Merge commit:** preserve any repository-defined merge-message convention.
- **Squash (`gh pr merge`):** pass the Conventional Commit title as `--subject`, appending
  `(#<pr-number>)` when it fits the repository's subject limit (otherwise pass `(#<pr-number>)` via
  `--body`).
- **Rebase:** omit `--subject` and `--body` (no merge or squash commit is created, so a reference is
  retained only when an individual commit message already carries it).

Never pass `--auto` or delete-branch flags (verify the remote result first). Pass `--admin` only
when the core workflow's same-invocation authorization and repository-policy gates hold; otherwise
stop on the protection.

Before submitting a GitHub stack merge (through GitHub's native stacked pull requests or an
agent-host merge tool's stack option; see [DELIVERY-PLAN.md](../../../references/DELIVERY-PLAN.md)),
resolve every open pull request in the bottom-up group that GitHub will merge:

- require the user's merge request or authorized `git:ship` delivery plan to cover every pull
  request in that group; otherwise report which additional pull requests GitHub would merge and
  stop;
- confirm every pull request in the group passes the Pre-merge gate and that the effective merge
  method — on a merge-queued target, the queue's configured merge method (stop before submission if
  it cannot be established) — satisfies every layer's commit-range durable-SHA search,
  unfinished-history check, and commit-message policy;
- on a target with a required merge queue, read back each submitted pull request's actual merge
  method and terminal state separately and run Verify and delete on each merged member rather than
  assuming the group landed atomically.

When a protected target requires a merge queue, merging enqueues the pull request; wait via an
agent-host watcher or poll `gh pr view <pr-url>` until `state=MERGED` with `mergedAt` present or the
core queue timeout expires.

## Verify and delete

Refetch the target and pull-request metadata. GitHub rebase merge rewrites every topic commit;
squash creates one new commit; merge commit preserves topic commits and adds a merge commit. Verify
the result according to that method rather than assuming the original head is an ancestor.

Delete the head ref in the head repository, which for a fork is not the base repository.
