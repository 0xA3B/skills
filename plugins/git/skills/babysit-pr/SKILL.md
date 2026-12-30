---
name: babysit-pr
description: >-
  Use when the user asks to babysit a GitHub pull request (PR) or get it ready to merge: to wait for
  or poll a review bot such as Codex or Copilot; to handle, address, reply to, or resolve review
  feedback on the PR, from a bot or a person; or to fix a failing CI check on the PR. Do not use for
  GitLab merge requests or for findings from a local or sub-agent review.
license: MIT
argument-hint: "[change-request|adapters|instructions]"
---

# Babysit PR

Drive a pull request to a merge-ready state without treating feedback as an order or silently
expanding edit authority.

## Outcome

Finish with three gates reported against the current source head (Completion and hand off decides
merge readiness from them):

- **Review gate:** every active adapter classified as below;
- **CI gate:** every required check passes or is skipped; otherwise `blocked`, naming the check and
  reason;
- **Thread gate:** every review thread resolved; otherwise each open thread listed with its reply
  draft or pending user decision.

Classify each active adapter against the current source head, or against the last head it reviewed
when it left the loop or when the repository's review configuration reviewed no later head:

- `approved`: the adapter gave its terminal clean signal on the current head, or on the last head
  the configuration reviewed;
- `skipped`: the adapter's reference permits skipping this review and no exception or unconfirmed
  top-tier fix remains. A skip counts as neither a review nor an approval.
- `resolved-with-exceptions`: all known findings are dispositioned, but the adapter gave no terminal
  clean signal;
- `blocked`, with its reason: the adapter timed out, reached the round limit, or hit a missing
  prerequisite, user decision, CI state, or unsupported behavior.

Never report an exception, a `blocked` adapter or CI gate, or an approval on a head the
configuration was still due to review as green.

## Required feedback discipline

Before triage, confirm `engineering:receiving-feedback` is available and rates the consequence of
accepted findings (shipped from `engineering` 2.6.1). If the skill is absent, stop and report that
the `engineering` plugin must be installed or enabled; if it assigns no rating, stop and report that
the `engineering` plugin must be updated.

Apply `engineering:receiving-feedback` to every finding. This invocation permits fixing a finding
marked `accepted` or `auto-accepted` when the fix preserves behavior and stays within the change
request's own surface and tests (**permitted fix**). Gate everything else.

## Authority and boundaries

An explicit invocation of this skill, or a user request to get the change request ready to merge,
handle, address, or drive its feedback, resolve its review threads, fix failing checks, or request a
follow-up review, authorizes:

- for active adapters: polling, adapter-defined reactions and replies, thread resolution after
  disposition, and adapter-defined review requests (such as a transient-error retry);
- for required CI: one rerun of a failed check and the repairs
  [GITHUB-CI.md](references/GITHUB-CI.md) permits;
- for other feedback: the dispositions Other feedback permits;
- for each of these: permitted edits, relevant validation, applying `git:commit`, and normal pushes.

Answer a follow-up review request through each adapter's follow-up protocol, which observes
repository review configuration and requests a review only where the adapter defines one. A request
asking only to wait for, poll, or triage a review bot's findings authorizes only polling and triage:
classify each finding, report the dispositions, and return `blocked` on the user's decision before
any reaction, reply, review request, thread resolution, check rerun, edit, commit, or push.

Neither authorization extends to:

- a reply to other feedback without user approval, except a reply reporting a permitted fix;
- bot-authored fixes (such as asking a reviewer to change the branch);
- repairing a required check the change request did not cause, or making a check pass by disabling,
  skipping, or loosening a check or test;
- force pushes or history rewriting;
- merging the change request.

## Other feedback

**Other feedback** is an unresolved review thread or review comment from a source with no active
adapter (a person, or a bot with no active adapter). Disposition other feedback in the snapshot and
refetch unresolved threads from all sources after each poll. Do not wait for other feedback, poll
for it, or request a review from its source.

Triage each item as `3. Triage and respond` directs:

- **Permitted fix:** record the reply reporting the fix with verdict `accepted`, without asking.
- **User-specified reply or decision:** when the request states the reply for a thread or the
  decision the reply carries, that approves the reply — record it with verdict `none`
  (`3. Triage and respond`). A request to reply that states neither does not approve it.
- **All other replies** (rejection, deferral, answering a question, or requesting clarification):
  treat as a checkpoint, because the reply speaks for the user to a reader this workflow does not
  poll. Draft the reply, leave the thread open, continue the loop, and show all drafts together at
  hand off. On approval, record each approved draft with verdict `none` (replies and resolves
  without a reaction); without approval, or when no user can answer, post nothing and return the
  drafts in the report.

## Adapter selection

A **Review adapter** owns one bot and forge protocol. An **Available adapter** ships with this
skill; an **Active adapter** is selected for the current invocation.

If the forge is not GitHub, stop and report that. Select active adapters in this order:

1. an explicit user-provided adapter or subset;
2. reliable current or prior change-request evidence for the repository;
3. the sole available adapter when only one ships.

Run all active adapters by default. When several adapters are available and evidence is ambiguous,
ask which are active instead of waiting for bots the repository may not use. When an adapter's
reference reports that repository configuration does not cover the change request and the adapter
shows no activity on it, treat the adapter as inactive and report it as not configured with that
evidence instead of classifying it.

Available adapters:

- [GITHUB-CODEX.md](references/GITHUB-CODEX.md)
- [GITHUB-COPILOT.md](references/GITHUB-COPILOT.md)

Load every active adapter's reference before polling. When no adapter is active, the review gate is
satisfied: report that, skip `2. Poll active adapters`, and work the CI and thread gates.

## Review loop

### 1. Establish current state

Read [FORGE-TOOLS.md](../../references/FORGE-TOOLS.md) for agent-host tool selection and fallbacks.

Resolve the change request, its forge-side base repository or project, and its exact source-head
SHA, then fetch the topic branch. Pass the resolved forge-side target explicitly to tool, API, and
CLI calls (the checkout may be a fork). Confirm the request is open and not draft. Snapshot:

- adapter acknowledgments, reviews, comments, reactions, and approval signals;
- review comment and thread IDs already present;
- unresolved feedback from all sources;
- required CI state.

Fetch every page of paginated review, comment, and thread connections before classifying state; a
first page cannot prove all findings are dispositioned.

### 2. Poll active adapters

Each adapter defines its acknowledgment, progress, findings, and clean signals. When the agent host
provides a watcher that can observe the adapter's signals and timeouts, use it per
[FORGE-TOOLS.md](../../references/FORGE-TOOLS.md). Otherwise run the adapter's bundled polling
script as directed instead of assembling CLI calls, or poll once per minute if none ships.

Run a polling script so its final `exit=` line reaches you:

- Run in the background when the agent host re-invokes the agent after a background command exits;
  otherwise run in the foreground with a timeout above its longest run
  (`2 * interval-seconds * max-polls + acknowledgment window`). If the host caps the timeout lower,
  pass a smaller `max-polls`, rerun on exit `5`, and count all runs toward the response timeout.
- Run unsandboxed (`gh` reads credentials from the keyring). The scripts need `gh` and `jq`; if the
  output names a missing dependency, stop and report it to the user instead of installing it.
- After a push, set `EXPECT_HEAD` to the full pushed SHA so the script waits for the forge to report
  the pushed head instead of classifying the earlier one.

Read the outcome from the final `exit=` line (each adapter reference adds or refines outcomes):

- `0`: review completed with no unresolved adapter threads (the reference defines when this is the
  clean signal).
- `1`: review completed with unresolved threads; the dump holds the round's findings.
- `2`: the adapter reported it could not review the head; follow the reference.
- `3`: head or base changed during the poll; rerun on the new head. If the line before `exit=` says
  the forge never reported `EXPECT_HEAD`, confirm with `git ls-remote` that the push reached the
  remote and rerun once; return `blocked` if it repeats.
- `4`: no acknowledgment within the acknowledgment window. On the initial head, return `blocked` as
  timed out and note that automatic-review configuration may need checking; on a pushed head, apply
  the reference's follow-up protocol.
- `5`: poll budget ended without a terminal signal; rerun while the adapter shows activity until the
  runs span the response timeout, then return `blocked` as timed out.
- `6`: observation failure; retry once, then return `blocked`. If output names a missing dependency
  or bad `EXPECT_HEAD`, report the dependency or fix the value instead of retrying.
- `9`: the head's only review predates the pull request's last retarget (it covered the earlier
  base). Classify the adapter `resolved-with-exceptions` with the retarget as the exception; do not
  carry forward the earlier classification.

Before starting or advancing either timer, verify the observation channel can fetch a known-present
field (such as the current source head). Treat a command error or unexpectedly missing field as an
observation failure, not inactivity: retry one plausibly transient failure; if observation remains
broken, return `blocked` without diagnosing or repairing the environment here.

Two windows govern waiting:

- **Acknowledgment window:** two poll intervals after a head is published. If no adapter-defined
  acknowledgment of the published head appears within the window: on the initial head, return
  `blocked` as timed out with the configuration hint; on a pushed head, keep the adapter's last
  review classification and name that reviewed head in the report, unless the adapter reference
  still awaits a review of the pushed head.
- **Response timeout:** ten minutes without adapter-defined activity after acknowledgment. Reset
  only on a recognized adapter state transition tied to the current review round or source head (not
  unrelated comments, stale reactions, or old approvals). A terminal response ends the wait at once.

Check required CI in the snapshot and after each poll. When a required check on the current head has
failed, errored, or been cancelled — or is pending with no adapter left to poll — read and apply
[GITHUB-CI.md](references/GITHUB-CI.md) before the round's push so CI repairs and review fixes share
one push (it applies `engineering:diagnose` when a failure's cause is unknown). Allow clearly
advancing CI to continue; never claim merge readiness from review state alone.

### 3. Triage and respond

For each new finding from an active adapter or other feedback:

1. apply `engineering:receiving-feedback` and any repository review rules (`REVIEW.md` or
   `## Code Review Rules`): a finding those rules classify as a note gets a reply and no fix;
2. classify it using `engineering:receiving-feedback`'s status taxonomy;
3. implement only accepted work within granted authority;
4. validate the smallest coherent fix;
5. record the disposition within granted authority (see **Record dispositions**), after the round's
   push when accepted work changes the branch and at once otherwise;
6. preserve rejected or deferred reasoning in the change request within granted authority.

When accepted work or a CI repair changes the branch, apply `git:commit` to the round, push
normally, and record the new SHA. Repository review configuration decides whether the new head gets
another review, and each adapter's follow-up protocol observes that decision: when configuration
calls for reviewing the new head, earlier signals from that adapter are stale and its round
continues on the new head; otherwise its last review classification carries forward and the report
names that reviewed head.

When `writing:technical-writing` is available, apply it to each reply and disposition comment (it
owns collaborative comment wording). This workflow still owns:

- publication and thread-resolution authority (Authority and boundaries);
- reactions, mentions, and forge calls (the source's active adapter, or Other feedback for a source
  without one).

In a reply, identify an accepted fix by the file and the behavior or rule it changes so the comment
stays clear even after a squash merge replaces branch SHAs on the target.

**Record dispositions.** When the agent host provides review-thread reply and resolution tools,
reply to and resolve each thread with them, confirm every dispositioned thread is resolved, and
react 👍 for `accepted` or 👎 for `rejected` (`none`: no reaction) when supported (omitting
reactions otherwise).

Otherwise, write one entry per thread to a JSON array of
`{"thread": "<thread id>", "verdict": "accepted" | "rejected" | "none", "reply": "<text>"}` (using
`none` for a deferred finding), and run
`<skill-dir>/scripts/apply-dispositions.sh <pr> <dispositions-file>` unsandboxed instead of
assembling CLI calls. The script validates before writing, replies, reacts 👍 or 👎, resolves each
thread, and verifies the result; it needs `gh` and `jq`. Read the final `exit=` line:

- `0`: every thread is resolved and carries its reply.
- `1`: a line reads `MISMATCH`; inspect that thread on the forge, then rerun the same file.
- `6`: invalid input, missing tool, or failed call (output names the entry and step); fix the file
  or report the missing tool to the user and rerun the same file (reruns post no duplicate reply).

For a finding that exists only in a review body with no thread, record its disposition in a
pull-request comment naming the finding.

Store poll logs and other on-disk files this workflow writes under the scratch location named in
repository instructions in a `<topic-branch>/` subdirectory (such as `feat/retry/` for
`feat/retry`), or in the system temporary directory if none is configured; list any surviving files
in the report.

Track stable thread and comment IDs against the snapshot rather than filtering new feedback by
commit association alone (forges can re-anchor old threads).

### 4. Stop rounds

A review round is one review of the current source head by every active adapter still in the loop
through its terminal response; a current-head review already observed at invocation counts as round
one. Even if the adapter skipped this review, check earlier review bodies and threads for findings
still awaiting triage. After dispositioning the findings for an adapter, take the first case that
applies:

1. A finding from the adapter is gated or needs clarification: stop rounds as a required user
   decision.
2. A finding accepted this round sits in the top consequence tier
   (`engineering:receiving-feedback`): push the round's permitted fixes and run another round on the
   new head.
3. Otherwise the adapter leaves the loop. Push its permitted fixes, if any, in one push. If the
   adapter skipped this review, classify it `resolved-with-exceptions` when any exception or
   unconfirmed top-tier fix remains and `skipped` otherwise. For a completed review, classify it
   `approved` on the clean signal its reference defines and `resolved-with-exceptions` otherwise.
   Report the current source head, any skipped head and reason, the last head actually reviewed (if
   any), and every disposition since that review, with evidence for each rejection or deferral.

Before hand off, apply each adapter's follow-up protocol to the current head once and report the
observation with the adapter's status. If a review of a later head appears from an adapter that left
the loop, disposition its findings:

- if one is an accepted top-tier finding, the adapter re-enters the loop at case 2;
- otherwise fix only findings concerning behavior the change request already claims (such as a
  regression in a supported input or a flaw in an earlier round's fix), push those fixes once, and
  defer the rest in one drafted follow-up issue in the hand-off report. After that push, defer every
  below-top-tier finding from the adapter's later reviews and hand off.

Allow at most seven review rounds per invocation unless the user changes the limit. Disposition
every finding from round seven, push its permitted fixes, and return `blocked` at the round limit
for each adapter still in the loop.

When a finding revises a condition already revised in two earlier rounds, treat that condition as
settled: reject the finding by citing the earlier revisions unless it shows an input the current
condition handles wrongly; if fixing that input would undo an earlier revision, treat it as a
required user decision.

Also stop and return `blocked` with the reason when the same rejected finding returns without new
evidence, an adapter or forge deviates from its reference, CI or permissions block progress, or the
response timeout expires.

Reconstruct state from the forge on reruns rather than relying on session-only counters or
assumptions.

## Completion and hand off

Report the current source head and target branch, the three gates, active adapters, rounds
completed, feedback dispositions, thread resolution, required CI state with each rerun and repair,
and one terminal status per adapter. If drafts are held, show them and run the checkpoint from Other
feedback. If more than three rounds completed, include the round trend (findings per round, findings
whose mechanism repeated an earlier round, and fix size in changed lines per round) so the user can
judge whether another invocation is worthwhile.

- **Merge-ready:** when every active adapter is `approved` or `skipped`, the CI gate holds, and
  every thread is resolved, stop and recommend `git:merge-pr`. Continue into it only if the user's
  request asked to merge the change request.
- **`resolved-with-exceptions`:** include every exception and the missing green signal in the hand
  off. When every exception is a recorded rejection on the change request or an accepted fix on a
  head the adapter skipped or was not configured to review, every thread is resolved, and the CI
  gate holds, recommend `git:merge-pr` with those exceptions. Name each such fix as unconfirmed by
  its adapter. Otherwise let the user decide whether to rerun this skill or continue with
  `git:merge-pr`.
- **`blocked`:** never suggest that a `blocked` adapter or CI gate passed.
