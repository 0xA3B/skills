# GitHub Codex review adapter

Use this adapter for Codex code review on GitHub. When live behavior contradicts this reference,
stop and report the observed difference instead of guessing.

## Identity and selection

Recognize review activity from the ChatGPT Codex Connector GitHub app, typically
`chatgpt-codex-connector[bot]`. Select this adapter when the user names it, the current pull request
has its activity, or prior pull requests provide reliable repository evidence.

## Initial review

Opening a ready pull request may start review automatically when configured; invoking this skill
alone does not initiate the first review.

A Codex 👀 reaction on the pull request or its trigger is acknowledgment and activity (may be
transient), not approval. If neither acknowledgment nor a current-head review appears within the
acknowledgment window, return `blocked` as timed out and note that automatic-review configuration
may need checking.

The connector may maintain an issue comment marked `<!-- codex-pull-request-review-summary -->`.
Changes to its status, commit, or trigger count as adapter activity: `Running` acknowledges the
named commit; `Completed` marks completion, not approval without the clean signal.

## Polling script

Run [`scripts/poll-codex.sh`](../scripts/poll-codex.sh) as
`<skill-dir>/scripts/poll-codex.sh <pr> [interval-seconds] [max-polls]` (`2. Poll active adapters`).
It prints one line per poll and, on a terminal signal, dumps unresolved Codex threads (thread id,
comment ids, full bodies), Codex review bodies for the head, head, merge state, checks, and total
unresolved thread count. `BOT` and `MARK` default to the login and summary marker above; override
either when the connector renames it, and set `REPO` to the forge-side base repository in a fork.
Shared exit codes apply, with these refinements:

- `0`: also covers a reaction-only clean round (👍 after head publication with no summary row). A
  final `thumbs` count of 1 or more is the clean signal; 0 after the extra polls is a completed
  review without it, classified by the round's dispositions.
- `2`: connector error; apply the transient-error rule below.
- `4` on a pushed head: apply Follow-up review.

## Findings and approval

Findings appear as a Codex review with inline comments carrying `P1`–`P3` badges (`P1` claims top
consequence tier, `P2`–`P3` below; the shared feedback discipline rates the claim). Body-only
findings carry no badge.

If the connector returns an explicit transient error asking for another `@codex review`, treat it as
adapter activity (not inactivity) and retry once for that head; return `blocked` if the retry
returns the same error.

The connector's 👍 reaction on the pull request issue is the terminal clean signal. A reaction-only
clean round (👍 with zero reviews, comments, or unresolved threads) is approval, not a deviation.
When a clean comment is also present, require its reviewed commit to match `headRefOid` and treat it
as corroborating evidence rather than a requirement.

Bind the 👍 to a head before trusting it: on a pull request's only head, 👍 binds to that head;
after a push, a pre-existing 👍 covers the earlier head, and Follow-up review decides whether the
new head needs its own signal.

## Responses and thread resolution

Record each disposition as `3. Triage and respond` directs.

Write `@codex` in a pull request description, reply, or comment only in a review request this
adapter allows or the user asks to post; otherwise write Codex without `@`. Codex treats any mention
as a task or review invocation (even quoting a past review request starts a coding task). This
workflow owns fixes, validation, commits, and pushes, so never ask Codex to address feedback.

## Follow-up review

Automatic-review configuration decides whether a push starts another Codex review; this adapter
requests none beyond the transient-error retry above and the late-review request below.

After a push, watch the new head with the polling script (hand-assembled queries miss 👀 and
in-place `Running` summary edits). Any exit other than `4` continues the round on the new
`headRefOid` under Polling script, requiring a current-head terminal response within the response
timeout; a review on a head pushed after the adapter left the loop is handled as a later-head review
under `4. Stop rounds`.

If a pushed head exits `4` and the summary row's trigger reads `New commits` (meaning the repository
reviews every push), the review is late rather than absent (Codex has posted pushed-head reviews
about seven minutes after a push): keep the earlier head's approval off the pushed head, post
`@codex review` once as the late-review request, and re-run the polling script. A second exit `4`
returns `blocked` as timed out, replacing the adapter's prior classification (including after
leaving the loop). When no summary row reads `New commits`, exit `4` uses the pushed-head outcome
from `2. Poll active adapters` (or the initial-head outcome if no earlier Codex review covers any
head).
