---
name: review-changes
description: >-
  Use when asked, alone or as one step of a larger request, to review changes in this checkout that
  are not yet published for review: the worktree, staged edits, or the branch's commits, including
  changed documentation and agent-instruction files. Also use when asked to run one review lane,
  such as test quality or prose, over those changes. Do not use for someone else's branch, PR, or
  MR; for a diff or file the user pastes; or for existing review feedback
  (engineering:receiving-feedback).
license: MIT
argument-hint: "[path|lane]"
---

# Review changes

Review unpublished changes in this checkout through focused lanes run by independent reviewers, then
triage, fix, and validate. This workflow owns scope, depth, lane selection, fix policy, and
completion.

## Outcome

Find and fix valid, in-scope issues in the unpublished changes, or report them where the session
lacks authoring context, and leave review evidence current for the settled revision.

## Scope

Default to the unpublished changes in this checkout: staged, unstaged, and untracked non-ignored
files, plus the branch's commits that no change request contains yet. Diff those commits from the
change request's head when the branch has one, and otherwise from their merge base with the target
branch. If the user or invoking workflow names a path, a lane, or a narrower target, review only
that target.

If the checkout holds no unpublished changes, say so and ask for a specific commit range. If the
target is work someone else published, such as another person's branch, PR, or MR, stop and say so.

The session holds **authoring context** for changes it made or inherited with their decisions
through a compaction summary or handoff document. It holds no authoring context for a branch handed
over only to commit and push, or for edits the user made beside its own. Authoring context decides
who triages a finding, not whether lanes run (see Triage and fixes).

## Review depth

Choose the deepest tier whose conditions the change meets, and recompute when accepted fixes add
surface the first choice did not cover (Verify fixes and rerun lanes governs re-reviewing the fixes
themselves):

- **Lightweight (main thread):** for a small, low-risk diff (wording, comments, metadata text, or
  narrow configuration), inspect the exact diff, check obvious behavior and policy risks, run the
  smallest relevant validation, and report concisely.
- **Targeted (independent):** for a change beyond lightweight whose failure cost stays within one
  function or module (a bug fix with a known cause, a follow-up at an established test seam, a
  rewritten instruction section, or a small diff that adds a decision record), run only the lanes
  Lane selection selects for the changed content, plus test review when the change adds or
  materially changes behavior-focused tests. A narrow change still needs an independent reviewer to
  counter authorship bias, not extra lanes.
- **Full (independent):** use the full lane workflow when the change introduces non-trivial control
  flow, changes a consequential external contract, crosses components, has failure cost beyond one
  function or module, affects security or release behavior, or is explicitly requested as a full
  review.

## Lane selection

Choose lanes by the primary question and remedy, and read a lane reference only when its lane is
selected:

- [CODE-REVIEW.md](references/CODE-REVIEW.md): behavior could be wrong, unsafe, unreliable, or
  incompatible, and the remedy is a corrected result or removing dead surface.
- [CODEBASE-DESIGN.md](references/CODEBASE-DESIGN.md): the remedy moves responsibility, changes
  module depth, relocates a seam, removes an unwarranted abstraction or decision record, or restores
  repository-convention fit.
- [API-SEAM.md](references/API-SEAM.md): the remedy changes what callers must know about a new or
  materially changed caller-facing interface.
- [TEST-REVIEW.md](references/TEST-REVIEW.md): the remedy improves how meaningful test changes or
  high-risk behavior are proved.
- [SPEC-ADHERENCE.md](references/SPEC-ADHERENCE.md): the remedy reconciles the implementation with
  an available spec, issue, PRD, acceptance criteria, or equivalent intended-behavior source.
- [PROSE-REVIEW.md](references/PROSE-REVIEW.md): the remedy improves how changed agent-instruction
  files or human-facing documentation read against their writing standard.

Two lanes are content-owning: `code review` owns changed code, configuration, schemas, and other
behavior-affecting surface; `prose review` owns meaningfully changed agent-instruction files and
human-facing documentation. A full review runs each content-owning lane whose content changed and
skips any whose content did not (so a prose-only diff skips `code review`). Whenever the diff adds a
decision record, select `codebase-design` (if no code changed, scope it to the record's gates and
repository fit).

Two lanes carry extra selection conditions:

- Select spec adherence only when the user or invoking workflow supplies an intent source
  independent of the implementation's author and effort (a self-authored spec mostly re-checks
  self-consistency).
- Select prose review only when the diff meaningfully changes prose (new or rewritten sections, not
  mechanical or incidental wording edits) and the `writing` plugin's skills are available. When
  warranted but unavailable, skip it and note in the final report that prose review was skipped
  because the `writing` plugin is not installed.

Resolve a borderline conditional trigger by the review moment: toward skipping the lane for an
incremental pre-commit check, toward selecting it when this review gates a PR or merge. Do not add
lanes to increase reviewer count; each selected lane needs a distinct question that the required
lanes would otherwise overload.

When a finding crosses lanes, keep it in the lane that owns the primary remedy and add cross-lane
context in the evidence.

## Reviewers

When cross-model delegation or subagents are available, give each selected lane its own independent
reviewer. Keep reviewers independent even if the user asks to save time or to have the main thread
handle every lane.

Split a lane only when substantial parts can be reviewed separately and one reviewer would struggle
to cover them in depth. For example, split prose by writing standard or code by independently
reviewable behavior. Keep tightly coupled changes together. Give each reviewer a distinct assignment
and the context to trace dependencies. Assign each interaction between parts to one of those
reviewers.

Resolve reviewer routing, model and reasoning or thinking effort separately for each lane. For each
setting, use the first applicable instruction from the current user request, repository review rules
or instruction files, then user-level agent instructions. Apply these defaults to unspecified
settings:

- When the agent host provides cross-model delegation, follow
  [CROSS-MODEL-REVIEWERS.md](references/CROSS-MODEL-REVIEWERS.md) for cross-model reviewers.
- For native subagents, including fallback from cross-model delegation, match the main agent's model
  and effort. Set each selected value explicitly when possible unless the agent runtime guarantees
  that value for the chosen dispatch mode. An empty-context subagent may have different defaults.
- Without either capability, run the strongest local review possible and report that the lanes were
  not independent.

Compare dispatch metadata with the selected settings when available. If the request or applicable
instructions require an agent runtime, model or effort that is unavailable or was not honored, stop
and report it. For a mismatch with a default or an unverifiable setting, preserve reviewer
independence and report the limitation.

For code review and test review, follow
[REVIEW-WORKSPACES.md](../../references/REVIEW-WORKSPACES.md) to run the workspace helper before
dispatch, including for local reviews, fix verification and fresh reruns. You own setup and cleanup.
Give each reviewer a separate verified workspace or specify static review and the reason. Keep all
other lanes read-only.

## Reviewer briefs

For each independent reviewer, run `"<plugin>/scripts/review-brief.py" <lane> "<directory>"` with uv
and local Python 3.12 or newer on macOS or Linux. Use the absolute engineering plugin root for
`<plugin>` and the lane reference filename without `.md` for `<lane>` (such as `CODE-REVIEW`). For
`<directory>`, use or create a private scratch directory. Keep it outside the checkout unless
`git check-ignore` confirms Git ignores it. Choose flags for each reviewer's assignment:

- For `CODEBASE-DESIGN`, add `--decision-record` for a new decision record.
- For `PROSE-REVIEW`, pass `--writing "<writing>"` with the absolute writing plugin root and combine
  `--instructions` for agent instructions, `--docs` for human-facing documentation and
  `--decision-record` for new or edited decision records.

On exit 0, give the reviewer the printed absolute path and require it to read the entire file before
reviewing, in chunks if needed. If the reviewer cannot access it, inline the complete contents.
Never summarize the instructions. After review, even on failure or cancellation, remove only the
briefs you generated and report any path you could not clean up.

On any nonzero exit or missing tools, correct the inputs or supply the same materials verbatim
without installing anything. For local review, apply the materials directly. The brief includes the
lane reference, Finding contract, ID prefix and [schema](references/review-finding.schema.json),
plus:

- **Code and test** — Reviewer instructions from the workspace reference, even for static review.
- **Code and codebase design** — [COMMENTS.md](../../references/COMMENTS.md).
- **Codebase design and API/seam** — `engineering:codebase-design`, plus
  [FOWLER-SMELLS.md](references/FOWLER-SMELLS.md) for codebase design only.
- **Prose** — the matching `writing:agent-instructions` body and review checklist or
  `writing:technical-writing` body, or both. Decision records require technical writing.
- **Both lanes using `--decision-record`** — `engineering:decision-records`.

Add only run-specific details to the dispatch. Give the assignment, exact target and diff command,
intent sources, relevant repository guidance (including Code Review Rules in the root and nearest
`AGENTS.md` files and any files they route to), and the workspace assignment or static limitation
for code and test. Keep the shared checkout as the read-only source of unpublished changes.

The helper bundles fixed materials. Before dispatch, check which conditional references the applied
skills require for this assignment (for example, the README guide for a README review). Resolve
links from the original files and supply any required text missing from the bundle verbatim. If the
reviewer reports a gap, supply the material and resume the review. If you cannot supply it, report
the lane as incomplete.

## Finding contract

Stay in the assigned lane and scope. Do not spawn reviewers, triage user decisions, apply fixes or
edit the source checkout. With an assigned code or test review workspace, follow the supplied
workspace instructions for experiments. Otherwise use read-only inspection only and never execute
the reviewed code, run tests or create files, even in a temporary directory.

Relative links in the brief refer to the original plugin files. If a required reference or other
material is missing, inaccessible or truncated, name it and report the review as incomplete.
Withhold your verdict until you have reviewed the missing material.

For a completed assignment, return the object defined by
[review-finding.schema.json](references/review-finding.schema.json): `lane`, `verdict`, `summary`,
`findings`, and `verified_sound`. Form each finding ID as the lane prefix — `CR`, `CBD`, `API`,
`TEST`, `SPEC`, or `PROSE` — a hyphen, and a number, as in `TEST-1`. When structured output is
unavailable, report the same fields in prose.

When a cheap check within the lane's permissions can demonstrate a failure, run it. In `evidence`,
distinguish observations from inference. Give the smallest reproduction, including command, input or
temporary change, seed when relevant, and expected and actual results with test names and counts.
For unexecuted checks, explain the limitation. Anchor each finding on its enclosing symbol name in
`symbol`; line numbers go stale as the target changes and are secondary.

List in `verified_sound` the checks the lane ran or considered and declined to report, including
material hypotheses an experiment ruled out. The enumerated checks bound the finding set and make an
empty findings list informative.

Keep a finding whose failure state is realistic but unproven — a race, a rare error path, a boundary
the code does not exclude — at reduced confidence instead of dropping it. Drop a finding only when
the code refutes it: cite the line, invariant, or guard that makes the failure impossible.

Report no findings when the lane passes. Do not invent low-value style comments to justify a lane.

## Triage and fixes

For a split lane, collect every reviewer's result before declaring the lane complete. Keep each
finding ID paired with its reviewer because IDs can repeat within a lane.

For findings on changes the session holds no authoring context for, report them with their evidence
and leave triage and fixes to the user; the rest of this section and Verify fixes and rerun lanes
cover findings with authoring context.

Apply `engineering:receiving-feedback`: merge converging findings across reviewers, verify before
accepting, and classify each with its status taxonomy. Judge findings autonomously against session
decisions, constraints, and the review rules instead of replaying them to the user, and report every
rejection with its rationale.

Automatically apply accepted or auto-accepted behavior-preserving fixes within the changed surface
or directly adjacent tests and docs, in dependency order, letting the surface settle before
re-review. Ask about gated findings one at a time (gate by the `receiving-feedback` taxonomy, not
size alone). Defer unrelated cleanup rather than expanding the worktree, and record any suite-level
test-review finding set aside as a candidate through the write step in
[CANDIDATES.md](../../references/CANDIDATES.md), kind `tests`, for the manual-only skill
`engineering:improve-codebase-tests`.

## Verify fixes and rerun lanes

Lane results cover one revision. After accepted fixes settle, recompute review depth per Review
depth: any lane newly selected runs as an initial review on the settled surface. For each assignment
whose findings were fixed or whose reviewed assumptions changed, choose one:

- **Fix verification (default):** return to the original reviewer (or a fresh reviewer with the same
  brief when resuming is unsupported) with the accepted or auto-accepted findings, the reproduction
  steps, the fixes, any changed assumptions, and adjacent regression risk. Ask it to confirm each
  finding is resolved and report only unresolved findings or regressions introduced by the fixes.
- **Fresh rerun:** rerun the assignment on the settled diff only when a fix changes what the
  reviewer assessed — the interface, boundary, transition, requirement reading, tests, or prose
  backing the findings and `verified_sound`. Treat a fix confined to the lines a finding named as
  resolving that finding for the reporting reviewer. Recheck assumptions for every other reviewer
  who relied on the changed behavior or wording, even within the same lane.
- **Local verification:** skip both independent passes and verify locally only when a direct local
  check establishes resolution and every accepted fix for the assignment is either mechanical (typo,
  mechanical rename, formatting edit, or test-expectation update) or a straightforward nonbehavioral
  correction (wording, comments, links, examples, or metadata text) that leaves every code path,
  meaningful test, rule condition, authority boundary, named artifact, command, reported status, and
  lane assumption intact. When a fix adds a focused regression test for an accepted finding and the
  test lane already ran, send it to the test lane for fix verification rather than a fresh rerun.

Triage findings from fix verification or reruns through the same gate, repeating until a pass
applies no material fix. When a fix verification pass reports findings only in wording or shape it
recommended on the previous pass (diminishing returns), apply through local verification without
another pass any fix that leaves the Local verification invariants intact, and triage the rest
normally.

## Validation and output

Run cheap validation (formatting, linting, unit tests) before dispatching lanes so reviewers work
from executed evidence. Hold any slow or costly gate the project names (such as an eval suite or
integration run) until lanes and fixes settle — even when an invoking workflow would otherwise run
it first — so review fixes do not force a second costly run. Run the smallest relevant fresh
validation for applied fixes, and add or update behavior-focused tests when a fix changes behavior
and a stable test seam exists.

For each reviewer, including local review and subsequent passes, report the actual agent runtime,
model and effort, plus any fallback or mismatch. Label settings you cannot confirm as unverified and
distinguish them from what you requested.

End with scope, lanes and reviewers, fixes applied, post-fix verification per assignment (fix
verification, fresh rerun, or local verification, with the reason and the direct check behind each
local verification), deferred or rejected findings with rationale, validation commands and results,
and remaining decisions.
