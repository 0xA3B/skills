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
  local cleanup is complete (in the main checkout or after removing a session-owned linked worktree,
  the local target is synchronized and the local topic branch is deleted; any linked worktree owned
  by the agent host, not created by this session, or of unknown ownership is left untouched for its
  owner);
- a required merge queue remains pending and no cleanup was attempted;
- a precise forge, protection, conflict, permission, or local-state blocker is reported.

This workflow is idempotent: for an already merged change request (including via auto-merge or
another person), skip merge execution and run verification and remaining cleanup.

## Authority and boundaries

An explicit invocation of this skill, or a user request to merge the change request, authorizes a
normal policy-compliant merge, verified branch cleanup, and deleting the change request's working
artifacts (see Working artifacts); implicit invocation alone never authorizes a merge. A request for
post-merge cleanup authorizes cleanup only: if the change request is not merged, report its state
and stop. Neither authorization extends to:

- administrative bypass of checks, approvals, branch protections, merge queues, or unresolved
  threads;
- review polling, feedback handling, or CI repair;
- conflict resolution, history repair, or target-branch rewriting;
- ordinary asynchronous auto-merge;
- force-deleting a local branch without the proof required below.

An administrative override of a forge protection requires an explicit same-invocation request naming
that protection and must still comply with loaded repository policy. Unresolved review threads are
never overrideable here: reply to or resolve a thread only when the user directs that action for
that thread; otherwise stop, report it, and on GitHub recommend `git:babysit-pr`.

## Forge selection

Resolve the forge from the change request or selected remote; support GitHub and GitLab and stop on
another or ambiguous forge. Read [FORGE-TOOLS.md](../../references/FORGE-TOOLS.md) for agent-host
tool preference and fallbacks, then read the matching forge reference:

- [GITHUB.md](references/GITHUB.md)
- [GITLAB.md](references/GITLAB.md)

Beyond forge-required checks and approvals, the reviewed head in Pre-merge gate is this skill's only
adapter requirement.

## Pre-merge gate

Fetch and prune the selected remote, then record the change-request URL, target, exact source-head
SHA, target head, local topic head, and relevant worktrees with their ownership (main checkout,
created by this session, agent-host-owned, or unknown).

Before merging, require:

- an open, non-draft change request (unless already merged);
- a forge source head matching the local source head; when automated review activity exists on the
  change request or its repository, both the current source head and target branch must also match
  the **reviewed head** — the source head and target branch the last `git:babysit-pr` invocation
  reported with every adapter `approved`, `skipped`, `resolved-with-exceptions`, or another status
  the user explicitly accepted for that head and target branch afterward (a local review lane does
  not set it);
- all required CI passing on that head;
- all required approvals present and no blocking review decision;
- every review thread resolved, regardless of author;
- a mergeable result under repository policy;
- a clean local worktree for any post-merge mutation.

Wait through required CI via an agent-host watcher
([FORGE-TOOLS.md](../../references/FORGE-TOOLS.md)) or bounded polling with ten minutes without
observable job, step, log, or state progress as a soft inactivity timeout (continuing while CI is
clearly advancing). Stop immediately on failure or error; on GitHub, recommend `git:babysit-pr`.

When target drift makes the branch unmergeable or requires new commits, stop and recommend
`git:create-pr`.

After any head change: if the change request or its repository shows automated review activity, run
a `git:babysit-pr` round with the authority of an explicit invocation and return here at its hand
off; otherwise continue on the new head.

## Merge method

Read [MERGE-METHOD.md](../../references/MERGE-METHOD.md) and apply its selection order, running its
durable-SHA search only when the selected path would rebase or squash topic commits.

For a rebase or squash path, inspect ignored text only when repository guidance, the invocation, or
the `create-pr` hand off identifies a local artifact; record matching paths and SHAs without
crawling ignored trees (their presence does not block the rewrite).

When the selected method is not squash and the change request is not already merged, check the topic
branch's commit subjects since its merge base with the target: if any commit starts with `fixup!`,
`squash!`, or `amend!`, stop without merging and recommend an explicit invocation of the manual-only
skill `git:tidy-history` followed by a fresh review pass (on GitHub, a `git:babysit-pr` round).

Preserve a repository-configured merge-message template for merge commits. For squash, use the
Conventional Commit change-request title as the subject and retain the forge's change-request
reference in the message. Rebase creates no merge or squash commit whose message this workflow can
author.

Merge through the forge with a head-SHA match guard, preferring an agent-host merge tool when it
preserves the guard, leaves source-branch deletion to Remote verification, and satisfies the
commit-message policy. When the repository requires a merge queue, enqueue only after current gates
pass, then wait for actual merge via an agent-host watcher or up to ten minutes of polling (the
queue timeout); on timeout, report `queued, not merged` and perform no cleanup.

## Remote verification

After the forge reports success:

1. refetch the target and change-request metadata;
2. verify the request is merged, not closed or queued;
3. verify the target contains the expected merge result under the selected method;
4. record the resulting target and merge commit identities;
5. check whether the remote topic branch still exists with
   `git ls-remote <remote> refs/heads/<branch>` on the hosting remote (a remote-tracking ref can
   outlive a forge-deleted branch);
6. if it exists, permissions allow, and it is neither the remote's default branch nor the source or
   target of another open change request, delete it only after steps 1–4 succeed; otherwise keep and
   report it.

Do not infer success from a CLI exit code alone.

After a rebase or squash merge, if ignored SHA references were recorded, read
[IGNORED-SHA-REFERENCES.md](references/IGNORED-SHA-REFERENCES.md) before refreshing them. Leave any
reference unchanged unless that procedure proves its replacement, and skip files Working artifacts
deletes.

## Local cleanup

Fetch and prune again after remote branch deletion, then clean up by worktree ownership:

- **Linked worktree owned by the agent host, not created by this session, or of unknown ownership**
  (for example, the session started inside it, a host worktree tool reports it attached, or no
  record proves this session created it): leave the linked worktree, its checked-out topic branch,
  and the main checkout's target branch untouched for its owner. Never detach `HEAD`, delete the
  checked-out topic branch, or run `git worktree remove` or repository removal scripts on it. This
  completes local cleanup for that worktree rather than leaving an error or leftover work.
- **Linked worktree proven created and owned by this session** (when not the active working
  directory, or after returning to the main checkout): finish Working artifacts first so unapproved
  ignored files (notes, prototypes, handoff documents) are not lost (`git worktree remove` deletes
  ignored files even without `--force`). If the worktree is clean and no ignored files remain
  without user authorization to delete them (beyond disposable install output explicitly excluded by
  a repository worktree-removal script), remove it with the same mechanism that created it (the
  repository's removal script if its add script created it, else `git worktree remove`), then run
  main-checkout cleanup below. Otherwise leave it in place and report the remaining cleanup.
- **Main checkout (or after removing a session-owned linked worktree):** fast-forward the local
  target to the selected remote target; leave a dirty, divergent, or other-worktree target untouched
  and report the remaining cleanup.

  Delete the local topic branch with safe deletion first. Because rebase and squash can make Git
  reject safe deletion (original commits are not target ancestors), force-delete only after proving
  all of:

  - the forge reports the change request merged;
  - the recorded forge head equals the local topic head;
  - no local commits were added after that head;
  - the fetched target contains the verified merged result;
  - the worktree is clean and the branch is not checked out in another worktree.

  If any proof is missing, keep the branch.

## Working artifacts

After Remote verification passes, delete interim files this change request left in ignored
locations: drafts (description, commit messages, issue or comment bodies), saved forge output (issue
or pull-request JSON dumps), and poll or CI logs. Anything that must outlive the merge belongs in a
tracked file, an issue, or the change request.

- Delete a file only when all three hold:
  1. it is untracked, and either ignored or a recorded path under the system temporary directory;
  2. it is one of the interim kinds listed above;
  3. its tie to this change request is proven — `git:create-pr`, `git:babysit-pr`, or this session
     recorded writing it for this change request; its path includes the full topic branch name as a
     directory path (`feat/retry/` for `feat/retry`); or its filename marks a change request with
     this one's exact whole number (`pr-42-body.md` for #42, not `pr-142.json` or `issue-42.json`).
- Search only the scratch location named in repository instructions and recorded paths; leave other
  ignored trees (dependency and build directories) unread.
- List any other apparently related file found there — plus every handoff document, note, or
  prototype even when tied — and ask the user once, for each file, whether to delete it, keep it, or
  first move its content to a tracked place. Without an answer, keep the files and report them.

## Completion

Report:

- forge, change-request URL, exact merged source head, target, and merge method;
- unfinished-history check result for non-squash merges (or skipped for squash);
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
