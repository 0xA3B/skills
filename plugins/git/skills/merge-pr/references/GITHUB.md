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

GitHub pull requests do not support true fast-forward merge. Select `rebase`, `merge`, or `squash`
under the core policy.

Prefer an agent-host merge tool when it enforces the head-SHA match guard, leaves remote
source-branch deletion to Verify and delete, and satisfies the selected commit-message policy —
including squash merges when the repository's GitHub squash-commit default already uses the
pull-request title and number. Otherwise — including when a host merge tool deletes the source
branch as part of merging, when a custom squash `--subject` or `--body` is needed, or when an
explicit user-authorized `--admin` override applies — fall back to `gh pr merge`:

```text
gh pr merge <pr-url> --match-head-commit <head-sha> <method-flag>
```

For a merge commit, preserve a repository-defined merge-message convention. For squash when using
`gh pr merge`, pass the Conventional Commit pull-request title as `--subject`, followed by
`(#<pr-number>)` when it fits the repository's subject limit. When the reference does not fit the
subject, pass `(#<pr-number>)` through `--body` so the squash commit retains it. For rebase, do not
pass `--subject` or `--body`: the operation creates no merge or squash commit, so retain a
change-request reference only when it already appears in an individual commit message.

Do not request auto-merge (`--auto`). Pass `--admin` only when the core workflow's same-invocation
authorization and repository-policy gates are satisfied; otherwise stop on the protection. Do not
request branch deletion in the merge command; verify the remote result first.

When a protected target requires a merge queue, the merge operation enqueues the pull request. Wait
through an agent-host watcher when available, or poll `gh pr view <pr-url>` until `state=MERGED` and
`mergedAt` is present or the core queue timeout expires.

## Verify and delete

Refetch the target and pull-request metadata. GitHub rebase merge rewrites every topic commit;
squash creates one new commit; merge commit preserves topic commits and adds a merge commit. Verify
the result according to that method rather than assuming the original head is an ancestor.

Delete the head ref in the head repository, which for a fork is not the base repository.
