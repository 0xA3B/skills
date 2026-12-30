# GitHub Copilot review adapter

Use this adapter for GitHub Copilot code review on GitHub. When live behavior contradicts this
reference, stop and report the observed difference instead of guessing.

## Identity and selection

Recognize the GitHub Copilot pull-request reviewer app across surfaces:
`copilot-pull-request-reviewer[bot]` on REST reviews, `Copilot` on REST review comments and as
`requested_reviewer` on timeline `review_requested` events, and `copilot-pull-request-reviewer` as a
GraphQL comment author. Select this adapter when the user names Copilot, the pull request has its
activity, or prior pull requests provide reliable repository evidence.

## Polling script

Run [`scripts/poll-copilot.sh`](../scripts/poll-copilot.sh) on the initial head and after every push
as `<skill-dir>/scripts/poll-copilot.sh <pr> [interval-seconds] [max-polls]`
(`2. Poll active adapters`), setting `REPO` to the forge-side base repository in a fork. It prints
the review body and unresolved Copilot threads (id and comments); if a thread prints `truncated:`,
fetch its remaining comments before triage. Shared exit codes apply, with these refinements and
additions:

- `2` (review failed) and `10` (insufficient quota) follow Findings and approval.
- `4`: configuration reviews the head (or the script could not rule it out); on a pushed head, apply
  Follow-up review.
- `7`: configuration does not review this pull request, Copilot never reviewed it, and no Copilot
  activity appeared within the acknowledgment window (no Copilot rule covers the base, none reviews
  drafts, or the pull request was retargeted and has neither left draft nor received a push under
  `review_on_push: true`). Treat Copilot as inactive and report it as not configured with the
  printed reason instead of classifying it.
- `8`: configuration does not review this head (such as a push under `review_on_push: false`) and no
  Copilot activity appeared within the acknowledgment window; apply Follow-up review with the last
  reviewed head printed.

Because an organization or user setting, or a manual request, can start a review outside repository
rules, a Copilot review request or review appearing after exit `7` or `8` still counts as adapter
activity and triggers a round at the final pre-hand-off observation.

## Initial review

A Copilot `review_requested` timeline event is acknowledgment and adapter activity, and remains
visible after GitHub consumes the request and removes Copilot from `requested_reviewers`.

## Findings and approval

Copilot submits a pull-request review tied to a commit, with findings in the review body and inline
comments. The overview may carry severity badges (such as `High severity`) absent from inline
comments; the badge is the reviewer's claim, and the shared feedback discipline rates it.

Inspect review-body details such as `Suppressed comments`, where Copilot may place previously missed
findings while reporting zero new inline comments. Give `Previously missed` items extra scrutiny:
recheck the base-to-head diff and prior dispositions for the same mechanism, accepting only when the
current diff still supports the finding and repeated claims carry new evidence (the label alone
neither validates nor invalidates). Treat each suppressed item as a body-only finding and record its
disposition in a pull-request comment.

For a current-head response from either a watcher or the polling script, apply these rules:

- If the response consists of “Copilot was unable to review this pull request because the user who
  requested the review has insufficient remaining quota.” (exit `10`), skip this review without
  asking or retrying. Apply `4. Stop rounds` to classify Copilot.
- For any other refusal or failure to review (exit `2`), including billing, rate limits and size
  limits, classify `blocked` with the cause and let the user decide whether to re-request or proceed
  on other adapters.
- Treat other `COMMENTED` reviews as completed and triage the body and inline comments. This
  includes an overview preceded by a note that Copilot could not use the selected tier or its full
  suite.

With no unresolved Copilot threads, the terminal clean signal is either an `APPROVED` review whose
`commit_id` matches `headRefOid`, or a completed review with no findings or only below-top-tier
findings that are all dispositioned with none gated or needing clarification. A completed review
with a top-tier finding earns no clean signal: once fixes are pushed, classify
`resolved-with-exceptions` unless configuration reviews the new head. When configuration does not
review the new head, report each such fix as unconfirmed. `git:merge-pr` checks repository approval
rules against the merge state.

## Responses and thread resolution

Record each disposition as `3. Triage and respond` directs. Replies preserve reasoning for human
readers only; Copilot does not read or answer thread replies. A repeated finding in a later review
is new adapter activity, but a rejected finding returning without new evidence still stops the loop
under `4. Stop rounds`.

## Follow-up review

Repository configuration decides whether a push starts another Copilot review; this adapter never
requests one. After a push, run the polling script on the new head:

- On exit `8`, keep the adapter's last classification and name the head it covered. If Copilot
  skipped that head, report the skip without claiming it reviewed the head.
- On exit `4`, rerun with the same `EXPECT_HEAD` and `ACK_POLLS` set to the response timeout in poll
  intervals (`10` at the default interval): Copilot reviews heads in order, and a head pushed while
  it reviewed an earlier one has drawn its review seven minutes after the push. On a second exit
  `4`, return `blocked` as timed out, replacing the prior classification.
- When a review request or review of the new head appears, tie a new round to the new `headRefOid`
  and require a current-head terminal response within the response timeout.
