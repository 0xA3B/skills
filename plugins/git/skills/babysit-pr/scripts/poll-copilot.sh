#!/usr/bin/env bash
# Poll the GitHub Copilot review adapter on a pull request until it gives a terminal response for the
# current head, or exit once the acknowledgment window passes when the repository's configuration
# will not review that head and Copilot shows no activity for it. GITHUB-COPILOT.md maps the exit
# codes to the skill's states.
#
# Usage: poll-copilot.sh <pr-number-or-url> [interval-seconds] [max-polls]
#   Defaults: 60-second interval, 11 polls spanning the ten-minute response timeout.
#   ACK_POLLS  intervals to wait for acknowledgment of the head (default 2, the acknowledgment window)
#   REPO       forge-side base repository as owner/name (default: the URL argument, else the
#              checkout's remote)
#   EXPECT_HEAD  full SHA of the head the caller pushed. The forge can report the earlier head for
#              minutes after a push, so the script waits up to max-polls intervals for the forge to
#              report this head and exits 3 when it never does. Unset, the script classifies
#              whatever head the forge reports.
# Needs gh and jq.
#
# Observed activity outranks configuration: a Copilot review request created after the head was
# published, or a Copilot review of the head, starts the wait whatever the rules say. Only when
# neither exists does the script read the rules that apply to the base branch
# (repos/<repo>/rules/branches/<base>). Applicable rulesets layer, so a setting any
# `copilot_code_review` rule enables is in force: Copilot reviews the head a pull request opens with,
# the head it has when it first leaves draft, every pushed head under `review_on_push`, and drafts
# under `review_draft_pull_requests`. A pull request retargeted onto the base after it opened, by
# hand or when GitHub retargets it after its old base branch is deleted, never gets that opening
# review: only its first departure from draft after the retarget, or a head published after the
# retarget under `review_on_push`, starts one. A normal push leaves no timeline timestamp, so the
# head's publication time is the latest of its commit date, the pull request's creation, and the
# last force push. The earliest check suite created for the head on the head branch is the script's
# only evidence of when a normal push reached the branch: it decides whether the head was pushed after a
# retarget and when the acknowledgment window ends. A suite created after a retarget without a push
# reads as a push and ends in exit 4. When a retargeted head has no such check suite, the script
# cannot tell whether it was pushed after the retarget: it says so and waits for acknowledgment. The
# rules cannot show a personal Copilot setting or a manual request, so before exiting 7 or 8 the
# script waits until ACK_POLLS intervals have passed since the head reached the branch; the skill's
# final observation catches a review that starts later. A review or a review request older than the
# last retarget belongs to the diff against the old base, so neither counts; when such a review of
# the head exists and nothing newer acknowledges the head, the script exits 9. The API ties no
# review to the request that started it, so one case still counts: a review that was running at the
# retarget and is submitted after a new request made following the retarget.
#
# Exit codes: 0 completed review of the head with no unresolved Copilot threads;
#             1 completed review of the head with unresolved Copilot threads (dumped);
#             2 Copilot could not review for a reason other than insufficient quota;
#             3 the head or the base changed, or the forge never reported EXPECT_HEAD;
#             4 the configuration should review the head but no acknowledgment came within
#               ACK_POLLS intervals; 5 max polls reached after acknowledgment;
#             6 observation failure or a missing tool;
#             7 the configuration does not review this pull request, Copilot never reviewed it, and
#               no Copilot activity appeared within the acknowledgment window;
#             8 the configuration does not review this head, and no Copilot activity appeared within
#               the acknowledgment window; the last head Copilot reviewed is printed;
#             9 the head's only review predates the last retarget, and no Copilot activity followed
#               the retarget within the acknowledgment window;
#            10 Copilot could not review the head because the requester ran out of quota.
# Run unsandboxed (gh needs the keyring). To keep a log and the exit code:
#   poll-copilot.sh 123 > <log-file>; rc=$?; cat <log-file>
set -u -o pipefail
PR_ARG="${1:?pr number or url}"
INTERVAL="${2:-60}"
MAX="${3:-11}"
ACK_POLLS="${ACK_POLLS:-2}"
BOT="copilot-pull-request-reviewer[bot]"
trap 'echo "exit=$?"' EXIT
for tool in gh jq; do
  command -v "${tool}" >/dev/null 2>&1 || {
    echo "missing dependency: ${tool}"
    exit 6
  }
done
EXPECT_HEAD="${EXPECT_HEAD:-}"
if [[ -n "${EXPECT_HEAD}" ]] && ! [[ "${EXPECT_HEAD}" =~ ^[0-9a-f]{40}$ ]]; then
  echo "bad EXPECT_HEAD: ${EXPECT_HEAD} is not a full commit SHA"
  exit 6
fi
NUM="${PR_ARG##*/}"
[[ "${NUM}" =~ ^[1-9][0-9]*$ ]] || {
  echo "bad pr argument: ${PR_ARG}"
  exit 6
}
if [[ -z "${REPO:-}" ]] && [[ "${PR_ARG}" =~ ^https://github\.com/([^/]+/[^/]+)/pull/ ]]; then
  REPO="${BASH_REMATCH[1]}"
fi
REPO="${REPO:-$(gh repo view --json nameWithOwner -q .nameWithOwner)}" || exit 6
[[ -n "${REPO}" ]] || exit 6
observe() {
  echo "observation failure: $1"
  exit 6
}
read_pr() { gh pr view "${NUM}" --repo "${REPO}" --json headRefOid,headRefName,baseRefName,isDraft,createdAt,state; }
PR_JSON="$(read_pr)" || observe "pr view"
HEAD="$(jq -r .headRefOid <<<"${PR_JSON}")"
for ((w = 0; ; w++)); do
  [[ -n "${HEAD}" ]] && [[ "${HEAD}" != null ]] || observe "pr head"
  [[ -z "${EXPECT_HEAD}" ]] || [[ "${HEAD}" == "${EXPECT_HEAD}" ]] && break
  if [[ "${w}" -ge "${MAX}" ]]; then
    echo "the forge reports ${HEAD}, not the expected ${EXPECT_HEAD}, after ${MAX} polls"
    exit 3
  fi
  echo "waiting for the forge to report ${EXPECT_HEAD}; it reports ${HEAD}"
  sleep "${INTERVAL}"
  PR_JSON="$(read_pr)" || observe "pr view"
  HEAD="$(jq -r .headRefOid <<<"${PR_JSON}")"
done
BASE="$(jq -r .baseRefName <<<"${PR_JSON}")"
BRANCH="$(jq -r .headRefName <<<"${PR_JSON}")"
DRAFT="$(jq -r .isDraft <<<"${PR_JSON}")"
PR_AT="$(jq -r .createdAt <<<"${PR_JSON}")"
[[ -n "${HEAD}" ]] && [[ "${HEAD}" != null ]] || observe "pr fields"
[[ -n "${BASE}" ]] && [[ "${BASE}" != null ]] || observe "pr fields"
COMMIT_AT="$(gh api "repos/${REPO}/commits/${HEAD}" --jq .commit.committer.date)" || observe "head commit"
SUITE_AT="$(gh api --paginate "repos/${REPO}/commits/${HEAD}/check-suites" \
  | jq -r --arg b "${BRANCH}" '.check_suites[] | select(.head_branch == $b) | .created_at' | sort | sed -n 1p)" \
  || observe "check suites"
# shellcheck disable=SC2016 # $owner, $name, and $num are GraphQL variables.
FORCE_AT="$(gh api graphql -F owner="${REPO%/*}" -F name="${REPO#*/}" -F num="${NUM}" -f query='
  query($owner:String!,$name:String!,$num:Int!){ repository(owner:$owner,name:$name){
    pullRequest(number:$num){ timelineItems(itemTypes:[HEAD_REF_FORCE_PUSHED_EVENT], last:1){
      nodes{ ... on HeadRefForcePushedEvent { createdAt } } } } } }' \
  --jq '.data.repository.pullRequest.timelineItems.nodes[-1].createdAt // ""')" || observe "force pushes"
HEAD_AT="$(printf '%s\n' "${COMMIT_AT}" "${PR_AT}" "${FORCE_AT}" | sort | tail -1)"
PUSHED_AT="$(printf '%s\n' "${HEAD_AT}" "${SUITE_AT}" | sort | tail -1)"
EVENTS="$(gh api --paginate "repos/${REPO}/issues/${NUM}/timeline" \
  --jq '.[] | select(.event == "base_ref_changed" or .event == "automatic_base_change_succeeded"
    or .event == "ready_for_review") | "\(.event) \(.created_at)"')" || observe "timeline events"
RETARGET_AT="$(grep -v '^ready_for_review ' <<<"${EVENTS}" | cut -d' ' -f2 | sort | tail -1)"
READY_AT="$(grep '^ready_for_review ' <<<"${EVENTS}" | cut -d' ' -f2 | sort | awk -v r="${RETARGET_AT}" '$0 > r' \
  | sed -n 1p)" # the first departure from draft since the last retarget
echo "pr=${NUM} repo=${REPO} base=${BASE} head=${HEAD} draft=${DRAFT} published>=${HEAD_AT}" \
  "first-suite=${SUITE_AT:-none} retargeted=${RETARGET_AT:-never} left-draft=${READY_AT:-never}"

reviews() { # completed Copilot reviews: GITHUB-COPILOT.md defines no other state as a response
  gh api --paginate "repos/${REPO}/pulls/${NUM}/reviews" \
    --jq "[.[] | select(.user.login == \"${BOT}\" and (.state == \"COMMENTED\" or .state == \"APPROVED\"))]" \
    | jq -s 'add // []'
}
# A review request or a review counts only when it follows both the head's publication and the
# last retarget: an earlier one belongs to the diff against the old base. Timeline timestamps have
# one-second precision, so a request in the same second as the retarget does not count either.
FLOOR_AT="$(printf '%s\n' "${HEAD_AT}" "${RETARGET_AT}" | sort | tail -1)"
requested_after_head() { # when Copilot was first requested at or after the floor, or empty
  gh api --paginate "repos/${REPO}/issues/${NUM}/timeline" \
    --jq ".[] | select(.event == \"review_requested\" and .requested_reviewer.login == \"Copilot\"
      and .created_at >= \"${FLOOR_AT}\" and .created_at > \"${RETARGET_AT}\") | .created_at" | sort | sed -n 1p
}
head_still() { # exit 3 when the head or the base moved since the script started
  local now h b
  now="$(gh pr view "${NUM}" --repo "${REPO}" --json headRefOid,baseRefName \
    -q '"\(.headRefOid) \(.baseRefName)"')" || observe "head and base"
  h="${now%% *}"
  b="${now#* }"
  [[ -n "${h}" ]] && [[ "${h}" != null ]] || observe "empty head"
  [[ "${h}" == "${HEAD}" ]] || {
    echo "head changed: ${h}"
    exit 3
  }
  [[ -n "${b}" ]] && [[ "${b}" != null ]] || observe "empty base"
  [[ "${b}" == "${BASE}" ]] || {
    echo "base changed: ${b}"
    exit 3
  }
}
finish() {
  head_still
  exit "$1"
} # every terminal classification re-reads the head and the base
# After a retarget, a review of the head counts only when it was submitted after a request that
# itself followed the retarget: a review requested earlier started on the diff against the old
# base, and a later request does not change what that review covered.
head_review() { # the last review of the head that counts
  jq -c --arg h "${HEAD}" --arg r "${RETARGET_AT}" --arg req "${REQ}" \
    '[.[] | select(.commit_id == $h and ($r == "" or ($req != "" and .submitted_at >= $req)))]
      | last // empty' <<<"$1"
}
stale_review_at() { # when the last review of the head was submitted, if no review of it counts
  [[ -n "${RETARGET_AT}" ]] && [[ -z "$(head_review "$1")" ]] || return 0
  jq -r --arg h "${HEAD}" '[.[] | select(.commit_id == $h)] | last | .submitted_at // empty' <<<"$1"
}
acked() { [[ -n "$(head_review "${R}")" ]] || [[ -n "${REQ}" ]]; }
poll_ack() {
  sleep "${INTERVAL}"
  head_still
  R="$(reviews)" || observe "reviews"
  REQ="$(requested_after_head)" || observe "timeline"
}
window_left() { # seconds until ACK_POLLS intervals have passed since the head reached the branch
  jq -n --arg t "${PUSHED_AT}" --argjson w "$((ACK_POLLS * INTERVAL))" \
    '($t | fromdateiso8601) + $w - now | floor' 2>/dev/null || echo 0
}

R="$(reviews)" || observe "reviews"
REQ="$(requested_after_head)" || observe "timeline"
LAST_REVIEWED="$(jq -r 'last | .commit_id // ""' <<<"${R}")"

if ! acked; then
  RULES="$(gh api --paginate "repos/${REPO}/rules/branches/${BASE}" \
    --jq '.[] | select(.type == "copilot_code_review") | .parameters // {}')" \
    || observe "rules for ${BASE}"
  expected=no
  why="no copilot_code_review rule applies to ${BASE}"
  if [[ -n "${RULES}" ]]; then
    on_push="$(jq -s 'any(.[]; .review_on_push == true)' <<<"${RULES}")" || observe "rule parameters"
    on_draft="$(jq -s 'any(.[]; .review_draft_pull_requests == true)' <<<"${RULES}")" || observe "rule parameters"
    if [[ "${DRAFT}" == true ]] && [[ "${on_draft}" != true ]]; then
      why="no copilot_code_review rule for ${BASE} reviews draft pull requests"
    elif [[ -n "${READY_AT}" ]] && [[ ! "${HEAD_AT}" > "${READY_AT}" ]]; then
      expected=yes
      why="the pull request first left draft at ${READY_AT} with this head"
    elif [[ -n "${RETARGET_AT}" ]] && [[ "${on_push}" == true ]] && [[ -z "${SUITE_AT}" ]] \
      && [[ ! "${PUSHED_AT}" > "${RETARGET_AT}" ]]; then
      expected=yes
      why="cannot tell whether ${HEAD} was pushed after the retarget at ${RETARGET_AT}:"
      why="${why} it has no check suite on ${BRANCH}"
    elif [[ -n "${RETARGET_AT}" ]] && { [[ "${on_push}" != true ]] || [[ ! "${PUSHED_AT}" > "${RETARGET_AT}" ]]; }; then
      why="the pull request was retargeted to ${BASE} at ${RETARGET_AT}, and the rules review only heads"
      why="${why} pushed after that, under review_on_push (review_on_push=${on_push})"
    elif [[ -n "${LAST_REVIEWED}" ]] && [[ "${on_push}" != true ]]; then
      why="no copilot_code_review rule for ${BASE} sets review_on_push"
    else
      expected=yes
      why="configuration reviews this head"
    fi
  fi
  if [[ "${expected}" == no ]]; then
    echo "${why}; waiting out the acknowledgment window for a review the rules do not show"
    while ! acked && [[ "$(window_left)" -gt 0 ]]; do poll_ack; done
  else
    echo "${why}; waiting ${ACK_POLLS} interval(s) for acknowledgment"
    for _ in $(seq 1 "${ACK_POLLS}"); do
      poll_ack
      acked && break
    done
  fi
  if ! acked; then
    STALE_AT="$(stale_review_at "${R}")"
    if [[ -n "${STALE_AT}" ]]; then
      echo "the review of ${HEAD} submitted at ${STALE_AT} was requested before the retarget at ${RETARGET_AT}"
      finish 9
    fi
    if [[ "${expected}" == yes ]]; then
      echo "no acknowledgment of ${HEAD} within ${ACK_POLLS} interval(s)"
      finish 4
    fi
    if [[ -z "${LAST_REVIEWED}" ]]; then
      echo "not configured: ${why}; Copilot never reviewed this pull request"
      finish 7
    fi
    echo "no follow-up review: ${why}; last reviewed head=${LAST_REVIEWED}"
    finish 8
  fi
fi

echo "acknowledged; waiting for a review of ${HEAD}"
n=0
while [[ -z "$(head_review "${R}")" ]]; do
  n=$((n + 1))
  [[ "${n}" -gt "${MAX}" ]] && {
    echo "max polls reached"
    finish 5
  }
  sleep "${INTERVAL}"
  head_still
  R="$(reviews)" || observe "reviews"
done
REV="$(head_review "${R}")"
echo "review id=$(jq -r .id <<<"${REV}") state=$(jq -r .state <<<"${REV}") submitted=$(jq -r .submitted_at <<<"${REV}")"
echo "--- review body"
jq -r .body <<<"${REV}"
# Only the quota refusal skips Copilot. A completed review can discuss the same message.
if jq -e '.body | test("^\\s*Copilot was unable to review this pull request because the user who requested the review has insufficient remaining quota\\.?\\s*$"; "i")' \
  <<<"${REV}" >/dev/null; then
  finish 10
fi
# A body that opens by saying Copilot could not review replaces the review. A note about the
# selected tier followed by a review overview does not match.
# `[\u0027\u2019]` matches a straight or a curly apostrophe.
if jq -e '.body | test("^\\s*Copilot\\b[^\\n.]{0,80}\\b(unable to|could not|couldn[\u0027\u2019]t|wasn[\u0027\u2019]t able to) review|^\\s*Copilot encountered an error\\b"; "i")' \
  <<<"${REV}" >/dev/null; then
  echo "Copilot could not review this head"
  finish 2
fi
# shellcheck disable=SC2016 # $owner, $name, $num, and $endCursor are GraphQL variables.
THREADS="$(gh api graphql --paginate -F owner="${REPO%/*}" -F name="${REPO#*/}" -F num="${NUM}" -f query='
  query($owner:String!,$name:String!,$num:Int!,$endCursor:String){ repository(owner:$owner,name:$name){
    pullRequest(number:$num){ reviewThreads(first:100, after:$endCursor){
      pageInfo{ hasNextPage endCursor }
      nodes{ id isResolved comments(first:100){ totalCount nodes{ author{login} path line body } } } } } } }' \
  --jq '.data.repository.pullRequest.reviewThreads.nodes[]
    | select(.isResolved | not) | select(.comments.nodes[0].author.login == "copilot-pull-request-reviewer")')" \
  || observe "review threads"
if [[ -n "${THREADS}" ]]; then
  echo "--- unresolved Copilot threads"
  jq . <<<"${THREADS}"
  jq -r 'select(.comments.totalCount > (.comments.nodes | length))
    | "truncated: thread \(.id) has \(.comments.totalCount) comments; the dump shows the first \(.comments.nodes | length)"' \
    <<<"${THREADS}"
  finish 1
fi
echo "no unresolved Copilot threads"
finish 0
