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

Run one independent reviewer per selected lane whenever cross-model delegation or subagents are
available, so one review intent does not anchor another (the prose lane may split into one reviewer
per writing standard when a diff spans more than one). Keep reviewers independent even if the user
asks to save time or to have the main thread handle every lane.

- If the user explicitly requested a model or agent runtime that is unavailable, stop and report the
  unavailability instead of substituting another reviewer.
- When the agent host provides cross-model delegation tools, read
  [CROSS-MODEL-REVIEWERS.md](references/CROSS-MODEL-REVIEWERS.md) to select and dispatch reviewers;
  otherwise run one independent same-model subagent per lane.
- When neither cross-model delegation nor subagents are available, run the strongest local review
  possible and report that the lanes were not independent.

For code review and test review, follow
[REVIEW-WORKSPACES.md](../../references/REVIEW-WORKSPACES.md) to run the workspace helper before
dispatch, including for local reviews, fix verification and fresh reruns. You own setup and cleanup.
Give each reviewer a separate verified workspace or specify static review and the reason. Keep all
other lanes read-only.

Provide every lane reviewer (inlining applied skill bodies because some agents prevent isolated
reviewers from loading skills):

- the exact review target and diff command;
- relevant repository guidance and intent sources, including `## Code Review Rules` from the root
  `AGENTS.md` and the `AGENTS.md` nearest each changed file, when present, plus any file those
  sections route to;
- the assigned lane reference, plus [FOWLER-SMELLS.md](references/FOWLER-SMELLS.md) for
  codebase-design, and [COMMENTS.md](../../references/COMMENTS.md) for code-review and
  codebase-design;
- `engineering:codebase-design` for codebase-design and API/seam;
- `engineering:decision-records` for codebase-design when the diff adds a decision record, and for
  prose-review when the diff adds or edits a decision record;
- `writing:agent-instructions` (plus its review checklist reference when instruction files are in
  scope) or `writing:technical-writing` matching each reviewed file type for prose-review;
- the full Finding contract below, including the lane's ID prefix and evidence requirements, plus
  [review-finding.schema.json](references/review-finding.schema.json) when structured output is
  available;
- a prohibition on adding lanes, spawning nested reviewers, expanding scope, triaging user
  decisions, applying fixes, or editing the checkout under review. Only reviewers with an assigned
  workspace may run experiments or make temporary edits. Include the **Reviewer instructions** from
  the workspace reference for both code and test review.

Keep lane-specific rules in the assigned lane reference. Beyond the materials above, add only
run-specific details to the brief.

## Finding contract

Each lane returns the object defined by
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

For findings on changes the session holds no authoring context for, report them with their evidence
and leave triage and fixes to the user; the rest of this section and Verify fixes and rerun lanes
cover findings with authoring context.

Apply `engineering:receiving-feedback`: merge converging findings across lanes, verify before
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
depth: any lane newly selected runs as an initial review on the settled surface. For each lane that
already ran whose findings were fixed or whose reviewed assumptions changed, choose one:

- **Fix verification (default):** return to the lane's original reviewer (or a fresh reviewer with
  the same brief when resuming is unsupported) with the accepted or auto-accepted findings, the
  reproduction steps, the fixes, any changed assumptions, and adjacent regression risk. Ask it to
  confirm each finding is resolved and report only unresolved findings or regressions introduced by
  the fixes.
- **Fresh rerun:** replace verification with a fresh lane rerun on the settled diff only when a fix
  changes what the lane reviewed rather than how one finding was resolved — the interface, boundary,
  transition, requirement reading, tests, or prose backing its findings and `verified_sound`. A
  change confined to lines a finding named resolves that finding for the reporting lane, but counts
  as a changed assumption for every other lane that relied on that interface, boundary, transition,
  or reading regardless of which lines changed.
- **Local verification:** skip both independent passes and verify locally only when a direct local
  check establishes resolution and every accepted fix for the lane is either mechanical (typo,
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

End with scope, lanes and reviewers, fixes applied, post-fix verification per lane (fix
verification, fresh rerun, or local verification, with the reason and the direct check behind each
local verification), deferred or rejected findings with rationale, validation commands and results,
and remaining decisions.
