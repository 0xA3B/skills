---
name: merge-pr
description: >-
  Use when the user asks to merge or land a specific GitHub pull request (PR) or GitLab merge
  request (MR), or to do the post-merge cleanup of one that is already merged. Do not use to merge
  one branch into another locally or to resolve merge conflicts.
license: MIT
argument-hint: "[change-request|instructions]"
---

# Merge PR

Merge synchronously through the forge, verify the remote result, and clean up only state proven safe
to remove.

## Outcome

Finish in one of these states:

- the change request is remotely merged, its remote topic branch is deleted when permitted, and
  local cleanup is complete (local target synchronized and local topic branch deleted in the main
  checkout or after removing a session-owned linked worktree, or a linked worktree owned by the
  agent host, not created by this session, or with unknown ownership left untouched for its owner);
- a required merge queue remains pending and no cleanup was attempted;
- a precise forge, protection, conflict, permission, or local-state blocker is reported.

This workflow is idempotent. When invoked for an already merged change request, including one that
auto-merge or another person merged, skip merge execution and perform verification and remaining
cleanup.

## Authority and boundaries

An explicit invocation of this skill, or a user request that asks to merge the change request,
authorizes a normal policy-compliant merge, verified branch cleanup, and deleting the change
request's own working artifacts as Working artifacts directs; implicit invocation alone never
authorizes a merge. A request for post-merge cleanup authorizes the cleanup and no merge: when the
change request is not merged, report its state and stop. That authorization does not extend to:

- administrative bypass of checks, approvals, branch protections, merge queues, or unresolved
  threads;
- review polling, feedback handling, or CI repair;
- conflict resolution, history repair, or target-branch rewriting;
- ordinary asynchronous auto-merge;
- force-deleting a local branch without the proof required below.

An administrative override of a forge protection requires an explicit same-invocation request naming
that protection and must still comply with loaded repository policy. Unresolved review threads are
not overrideable in this workflow: reply to or resolve a thread only as the user directs for it;
otherwise stop, report it, and on GitHub recommend `git:babysit-pr`.

## Forge selection

Resolve the forge from the change request or selected remote. Support GitHub and GitLab, preferring
agent-host forge tools over `gh` or `glab` as [FORGE-TOOLS.md](../../references/FORGE-TOOLS.md)
directs; stop on another or ambiguous forge. Read [FORGE-TOOLS.md](../../references/FORGE-TOOLS.md)
and exactly one forge reference after selection:

- [GITHUB.md](references/GITHUB.md)
- [GITLAB.md](references/GITLAB.md)

Beyond forge-required checks and approvals, the reviewed head in the pre-merge gate is this skill's
only adapter requirement.

## Pre-merge gate

Fetch and prune the selected remote, then record the change-request URL, target, exact source-head
SHA, target head, local topic head, and relevant worktrees with their ownership (main checkout,
created by this session, agent-host-owned, or unknown).

Before merging, require:

- an open, non-draft change request, unless it is already merged;
- a forge source head matching the local source head and, when the change request or its repository
  shows automated review activity, the reviewed head: the current source head and target branch the
  last `git:babysit-pr` invocation reported with every adapter `approved` or
  `resolved-with-exceptions`, or with another status the user explicitly accepted for that head and
  target branch after it was reported; a local review lane does not set it;
- all required CI passing on that head;
- all required approvals present and no blocking review decision;
- every review thread resolved, regardless of author;
- a mergeable result under repository policy;
- a clean local worktree for any post-merge mutation.

Wait through required CI, preferring an agent-host event-driven watcher as
[FORGE-TOOLS.md](../../references/FORGE-TOOLS.md) directs, or bounded polling with ten minutes
without observable job, step, log, or state progress as a soft inactivity timeout. Continue while CI
is clearly advancing. Stop immediately on failure or error; on GitHub, recommend `git:babysit-pr`.

When target drift makes the branch unmergeable or requires new commits, stop and recommend invoking
`git:create-pr` next.

After any head change, when the change request or its repository shows automated review activity,
run a `git:babysit-pr` round with the authority of its explicit invocation and return here at its
hand off; otherwise continue on the new head.

## Merge method

When selecting the method, read [MERGE-METHOD.md](../../references/MERGE-METHOD.md) and apply its
selection order. Run its durable-SHA search only when the selected path would rebase or squash topic
commits.

For a rebase or squash path, inspect ignored text only when repository guidance, the invocation, or
the `create-pr` hand off identifies a local artifact. Record matching paths and SHAs without
crawling ignored trees; their presence does not block the rewrite.

Unless the selected method is squash or the change request is already merged, apply
`git:tidy-history` in review mode to the topic branch. When it plans any change, stop, name each
blocker it listed, and recommend `git:tidy-history` followed by a `git:babysit-pr` round. When it
plans no change, continue; a listed blocker guards a local rewrite of the topic branch, which this
merge does not perform.

When merge commit is selected, preserve a repository-configured merge-message template. When squash
creates a replacement commit, use the Conventional Commit change-request title as its subject and
retain the forge's change-request reference in the message. Rebase creates no merge or squash commit
whose message this workflow can author.

Merge through the forge with a head-SHA match guard, preferring an agent-host merge tool when it
preserves the guard, leaves source-branch deletion to Remote verification, and satisfies the
selected commit-message policy. If the repository requires a merge queue, enqueue only after current
gates pass, then wait for the forge to report the actual merge — through an agent-host watcher when
available, or by polling up to ten minutes (the queue timeout). Reaching the queue timeout reports
`queued, not merged` and performs no cleanup.

## Remote verification

After the forge reports success:

1. refetch the target and change-request metadata;
2. verify the request is merged, not merely closed or queued;
3. verify the target contains the expected merge result under the selected method;
4. record the resulting target and merge commit identities;
5. check whether the remote topic branch still exists with
   `git ls-remote <remote> refs/heads/<branch>` against the remote that hosts it; a remote-tracking
   ref can outlive a branch the forge deleted;
6. if it exists, permissions allow, and it is neither the remote's default branch nor the source or
   target of another open change request, delete it only after steps 1–4 succeed; otherwise keep it
   and report it.

Do not infer success from a CLI exit code alone.

After a rebase or squash merge, if ignored SHA references were recorded, read
[IGNORED-SHA-REFERENCES.md](references/IGNORED-SHA-REFERENCES.md) before refreshing them. Leave
every reference unchanged unless that procedure proves its replacement, and skip a file that Working
artifacts deletes.

## Local cleanup

Fetch and prune again after remote branch deletion, then handle local branch and worktree cleanup by
worktree ownership:

- **Linked worktree owned by the agent host, not created by this session, or with unknown
  ownership** (for example, the session started inside the linked worktree, an agent-host worktree
  tool reports it as attached, or no ownership record proves this session created it): leave the
  linked worktree, its currently checked-out topic branch, and the target branch in the main
  checkout untouched for the agent host (or user, if pre-existing outside host management) to clean
  up. Do not detach `HEAD`, delete the checked-out topic branch, or run `git worktree remove` or
  repository worktree-removal scripts on it. This finishes local cleanup for that worktree rather
  than leaving an error or leftover work.
- **Linked worktree proven created and owned by this session** (and not the session's active working
  directory, or after returning to the main checkout): complete Working artifacts first so no
  ignored notes, prototypes, handoff documents, or other unapproved files in the worktree are lost
  (`git worktree remove` deletes ignored files even without `--force`). When the worktree is clean
  and no ignored files remain without user deletion authorization (beyond disposable install output
  a repository worktree-removal script explicitly excludes), remove it through the same mechanism
  that created it (the repository's worktree-removal script if its add script created it, otherwise
  `git worktree remove`), then run the main-checkout sync and topic branch deletion below. Otherwise
  leave it in place and report the remaining cleanup.
- **Main checkout (or after removing a session-owned linked worktree):** Update the local target
  only by fast-forwarding it to the selected remote target. Do not touch a dirty, divergent, or
  other-worktree target; report the remaining cleanup instead.

  Delete the local topic with the normal safe deletion first. Rebase and squash may make Git reject
  safe deletion because the original commits are not ancestors of the target. Use force deletion
  only after proving:

  - the forge reports the change request merged;
  - the recorded forge head equals the local topic head;
  - no local commits were added after that head;
  - the fetched target contains the verified merged result;
  - the worktree is clean and the branch is not checked out in another worktree.

  If any proof is missing, preserve the branch.

## Working artifacts

After the remote verification passes, delete the interim files this change request left in ignored
locations: drafts of its description, commit messages, and issue or comment bodies, saved forge
output such as an issue or pull-request JSON dump, and poll or CI logs. Anything that must outlive
the merge belongs in a tracked file, an issue, or the change request itself.

- Delete a file only when all of these hold: it is untracked, and it is either ignored or a recorded
  path under the system temporary directory; it is one of the kinds listed above; and its tie to
  this change request is shown. The tie is shown when `git:create-pr`, `git:babysit-pr`, or this
  session recorded writing the file for this change request, when its path contains the full topic
  branch name as a directory path, such as `feat/retry/` for the branch `feat/retry`, or when its
  name marks a change request and holds this one's number as a whole number, such as `pr-42-body.md`
  for change request 42 and neither `pr-142.json` nor `issue-42.json`.
- Look in the scratch location the repository's instructions name and at the recorded paths. Leave
  other ignored trees, such as dependency and build directories, unread.
- List every other file found there that looks related, and every handoff document, note, or
  prototype even when its tie is shown, and ask the user once whether to delete each, keep it, or
  first move its content to a tracked place. Without an answer, keep the files and report them.

## Completion

Report:

- forge, change-request URL, exact merged source head, target, and merge method;
- the `git:tidy-history` review result, or why the merge skipped it;
- required checks, approvals, and thread-resolution evidence;
- the head the last automated review covered, when it differs from the merged source head;
- any review status the user accepted under the pre-merge gate;
- terminal merge or queue state;
- remote branch deletion and fetched target state;
- ignored SHA references updated or left unresolved;
- local target update, topic-branch deletion, and worktree state (including when left to the agent
  host or user);
- working artifacts deleted, and those kept or awaiting the user's decision;
- every cleanup item left for a later invocation.
