---
name: ship
description: >-
  Use only when the user says "ship it" or "ship and merge it" anywhere in a request as an
  instruction to deliver repository changes. Ignore case and punctuation. Do not infer invocation
  from paraphrases, workflow progress, or discussion of these phrases.
license: MIT
argument-hint: "[intent source] [merge]"
---

# Ship

Take the work from its current stage to the end point through the chain of delivery skills, without
asking between stages. The chain is `engineering:tdd`, `engineering:review-changes`, `git:commit`,
`git:create-pr`, `git:babysit-pr`, and `git:merge-pr`. This skill owns the end point, the delivery
plan, the starting stage, and the blocker rule. Each chained skill owns its own steps, checks,
stops, and report.

## Invocation and end point

Before starting delivery, check that the user invoked `git:ship` explicitly or gave a delivery
instruction using `ship it` or `ship and merge it`, ignoring case and punctuation. A skill load, a
hand off, or a quoted instruction alone grants no authority. If neither form of invocation applies,
skip this workflow.

If the user's intent is ambiguous or end point instructions conflict (for example, “ship it full
send, but don't merge yet”), ask for clarification before acting. If no one can answer, stop without
side effects. Proceed on a clear instruction without asking for confirmation.

- **Merge-ready** is the default. `ship it`, `ship it full stop`, and `git:ship` alone all select
  this end point. Leave every change request open at the hand off that recommends `git:merge-pr`.
  Merge nothing.
- **Merged** applies when the invocation asks to merge, including `ship and merge it`,
  `ship it full send`, and `git:ship merge`. Merge every change request in the delivery plan and
  finish `git:merge-pr` cleanup.

Treat `full stop` and `full send` only as modifiers of the user's delivery instruction. Neither
starts delivery on its own.

Before the first side effect, state the end point and the delivery plan. Repeat both in every
report.

## Required plugin

Before the first side effect, confirm that `engineering:review-changes` is available. If it is
absent, stop and report that the `engineering` plugin must be installed or enabled: without that
plugin, `git:babysit-pr` cannot triage review feedback and a merge run would merge work that no
review covered.

## Authority and boundaries

A valid invocation authorizes the delivery of the work it names up to the end point: the delivery
plan, implementation, commits, topic branches, pushes, change requests, the review loop with its
permitted fixes, and, when the end point is merged, a normal merge and its cleanup. The invocation
is the user request each chained skill reads at its hand off, so each skill continues into the next
up to the end point.

The invocation adds nothing that a chained skill excludes, such as an administrative bypass, a
conflict resolution, a reply to a person the user has not approved, or a fix outside the change
request's surface.

The invocation holds for this session, including after its context is compacted or summarized: check
the starting stage again and continue. A brief, handoff document, or note that says a run was in
progress does not carry the invocation into another session; report the stage and recommend an
explicit invocation.

### Blockers

A **blocker** is any point where a chained skill stops short of its outcome and needs the user: a
reported failure or refusal, checkpoint, gated finding, required user decision, held reply draft,
`blocked` status, or timeout. At a blocker:

1. Do not decide for the user, work around the stop, or continue on that change request.
2. Finish any change requests that Delivery plan allows to proceed past the blocker, then report the
   blocker as Report directs and wait. When no user can answer, end the run with the report.
3. Treat the user's answer as resolving only that blocker, then continue under the original
   invocation to the end point or the next blocker.

A stop that only recommends another skill in the chain is a hand off, not a blocker: continue into
it (for example, `git:merge-pr` recommending `git:create-pr` after target drift). When the end point
is merge-ready, the hand off recommending `git:merge-pr` is that change request's end point — stop
there without applying `git:merge-pr`. If the same hand off repeats for one change request with no
new commit, forge event, or user answer between them, treat it as a blocker.

Four results carry specific rules:

- **`resolved-with-exceptions`:** when `git:babysit-pr` recommends `git:merge-pr` with exceptions,
  continue to the end point and list each exception in the report; every other
  `resolved-with-exceptions` result is a blocker.
- **No review:** before `git:merge-pr` merges a change request, verify what reviewed it. If neither
  `engineering:review-changes` in this session nor any active adapter in `git:babysit-pr` reviewed
  the changes, treat the missing review as a blocker unless the user asked to skip review. A skipped
  attempt supplies no review of its own and leaves earlier completed reviews intact.
- **Leftover working files:** when `git:merge-pr` asks which leftover files to delete, keep them,
  list them in the report, and continue.
- **Deferred findings:** file no issue; carry each follow-up issue drafted by a chained skill into
  the report.

## Starting stage

Read each change request's stage from the checkout and the forge, not from session memory. Take the
first case that applies:

1. An intent source names work not yet covered by checkout changes: implement that work.
2. A merged change request holds the branch's head: if the end point is merged and local or remote
   cleanup remains under `git:merge-pr` (excluding a local topic branch intentionally left in an
   agent-host-owned or pre-existing linked worktree), apply `git:merge-pr` to verify and finish
   cleanup without merging again; otherwise report it is already merged and change nothing.
3. The branch has uncommitted changes, or commits contained by neither the target nor an open change
   request: apply `git:create-pr`.
4. An open change request holds the branch's head: continue at the hand off `git:create-pr` defines
   for a published head (`git:babysit-pr` or `git:merge-pr`).
5. None of these: stop and report that there is nothing to ship; do not infer work.

An **intent source** is the decisions settled in this session, or an issue, brief, handoff document,
or spec named by the invocation. An open decision the implementation depends on is a blocker.

To implement, apply `engineering:tdd` when changes alter observable caller or user behavior;
otherwise follow repository instructions for the modified files. Then continue at case 3.

## Delivery plan

A delivery plan recorded in the session, brief, or handoff document wins. Without one, decide the
plan under [DELIVERY-PLAN.md](../../references/DELIVERY-PLAN.md) (which owns partitioning and stack
mechanics), state it, and proceed without asking for confirmation, applying these `ship` rules:

- When the end point is merge-ready, or a recorded delivery plan asks for a stack, stack dependent
  change requests by branching each child after its parent reaches its merge-ready hand off.
- When the end point is merged and no recorded delivery plan asks for a stack, run dependent change
  requests sequentially: merge the first, fetch the remote target, and branch the next from that
  fetched head.
- In a stack, any step that updates a published child branch onto a parent's new head or onto the
  target after a rewriting parent merge (squash or rebase) is a blocker unless the user authorized
  that update; after a parent merges sequentially without automatic retargeting, retarget the child
  through `git:create-pr`, re-apply `git:merge-pr` to finish parent cleanup, and run the child's
  review loop again before merging it.

When the end point is merged, merge independent change requests in readiness order and dependent
ones in plan order (preferring GitHub stack merge under `DELIVERY-PLAN.md` when the plan authorizes
every pull request in a merge-ready bottom-up group).

When one change request hits a blocker, finish every change request that does not build on it, hold
dependent ones, and report all blockers together.

## Report

Report at every blocker and at the end:

- the end point and the delivery plan;
- for each change request: its URL, its state (`merged`, `merge-ready`, `blocked`, `held` behind a
  blocked one, or `not started`), the review status each chained skill reported, and each exception;
- each blocker, with the chained skill that raised it and the decision or action it needs from the
  user;
- each follow-up issue drafted for a deferred finding.

The run is done when every change request in the delivery plan is at the end point, or is reported
as `blocked` or `held` with no user available to answer.
