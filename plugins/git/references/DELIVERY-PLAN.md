# Delivery plan and stacks

Shared guidance for `create-pr`, `merge-pr`, and `ship` when deciding whether work fits in one
change request or splits across several.

## Partitioning into change requests

Default to one change request for one body of work. Do not mirror commit boundaries as separate
change requests: keep an implementation together with its tests, documentation, and glossary updates
in one change request.

Split into multiple change requests only when at least one of these holds:

1. **Independent concerns:** parts do not depend on each other and edit disjoint lines (for example,
   an incidental bug fix or cleanup found during feature work) — open separate independent change
   requests, each branched from the target.
2. **Reviewability boundary:** a large mechanical refactor, rename, or preparatory scaffolding diff
   would bury the behavior change in review — open a stack with the preparatory change request first
   and the behavior change request targeting it.
3. **Risk or reversibility boundary:** separating safe, reversible preparation from a change that
   has a wide blast radius or is hard to revert (such as a switchover, migration, or deletion)
   shrinks the risky change request's rollback unit or lets settled preparation land while follow-up
   work waits — open a stack.
4. **Release-tooling boundary:** when the repository runs automated release tooling (such as
   `semantic-release` or `release-please`) that derives changelog entries or version bumps from
   squash-merged change-request titles, separate changes that require distinct changelog entries or
   version-bump types (such as a `feat` and a `fix`) into separate change requests — independent
   when disjoint, or stacked when dependent.

## Working with stacks

- Branch each child from its parent's head and target the child's change request at the parent's
  branch.
- When a review fix lands on a parent branch after a child branch exists, append the fix with a
  normal push to the parent branch. Updating a published child branch onto the parent's new head
  requires explicit user authorization; once authorized, update the child branch and re-run checks
  and review on it before merging.
- **GitHub stack merge.** When the user's merge request or an authorized delivery plan covers every
  pull request in a contiguous bottom-up group on GitHub, and the effective merge method (for a
  merge-queued target, the queue's configured merge method; stop if it cannot be established)
  satisfies every layer's pre-merge gate, durable-SHA search, unfinished-history check, and
  commit-message policy, prefer merging the group through GitHub's native stacked pull requests (or
  an agent-host merge tool's stack option). On a direct merge without a merge queue, a stack squash
  merge lands one squashed commit per pull request in bottom-up order without updating child
  branches between merges. On a merge-queued target, read back each submitted pull request's actual
  merge method and terminal state separately and run verification and cleanup on each merged member
  (the queue can land layers in separate groups).
- **Bottom-up sequential merge.** When merging a stack one change request at a time instead of as a
  stack, merge the lowest unmerged parent first. If that merge rewrites commits (squash or rebase),
  moving the published child onto the target requires explicit user authorization; once authorized,
  update the child branch and re-run its checks and review loop before merging it. If the forge did
  not retarget the child automatically, retarget it before deleting the parent's branch.
