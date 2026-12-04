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

The session holds **authoring context** for a change it made, or inherited together with its
decisions through a compaction summary or a handoff document. A session that was handed a branch and
asked only to commit and push it has the changes without the decisions, so it holds no authoring
context for them, and neither does it for edits the user made beside its own. Authoring context
decides who triages a finding, not whether the lanes run: see Triage and fixes.

## Review depth

Choose one of three depths, the deepest whose conditions the change meets, and recompute the choice
when accepted fixes add surface the first choice did not cover; Verify fixes and rerun lanes governs
re-review of the fixes themselves. The three depths:

- For a small, low-risk diff such as wording, comments, metadata text, or narrow configuration, do a
  lightweight main-thread review: inspect the exact diff, check obvious behavior and policy risks,
  run the smallest relevant validation, and report concisely.
- For a change beyond the lightweight tier whose failure cost stays within one function or module —
  a bug fix with a known cause, a follow-up at an established test seam, or a rewritten instruction
  section — run a targeted independent review: the lanes Lane selection selects for the changed
  content, plus test review when the change introduces or materially changes behavior-focused tests,
  and no lane beyond those. A narrow change still warrants an independent reviewer to counter
  authorship bias; it does not warrant more lanes.
- Use the full lane workflow when the change introduces non-trivial control flow, changes a
  consequential external contract, crosses components, has a failure cost that reaches beyond the
  changed function or module, affects security or release behavior, or is explicitly requested as a
  full review.

## Lane selection

Choose lanes by the primary question and remedy, and read a lane reference only when its lane is
selected:

- [CODE-REVIEW.md](references/CODE-REVIEW.md): behavior could be wrong, unsafe, unreliable, or
  incompatible, and the remedy is a corrected result.
- [SIMPLIFICATION.md](references/SIMPLIFICATION.md): the remedy is a smaller local expression with
  unchanged architecture and public behavior.
- [CODEBASE-DESIGN.md](references/CODEBASE-DESIGN.md): the remedy moves responsibility, changes
  module depth, relocates a seam, or restores repository-convention fit.
- [API-SEAM.md](references/API-SEAM.md): the remedy changes what callers must know about a new or
  materially changed caller-facing interface.
- [TEST-REVIEW.md](references/TEST-REVIEW.md): the remedy improves how meaningful test changes or
  high-risk behavior are proved.
- [SPEC-ADHERENCE.md](references/SPEC-ADHERENCE.md): the remedy reconciles the implementation with
  an available spec, issue, PRD, acceptance criteria, or equivalent intended-behavior source.
- [PROSE-REVIEW.md](references/PROSE-REVIEW.md): the remedy improves how changed agent-instruction
  files, documentation, or other human-facing prose read against their writing standard.

Two lanes are content-owning: `code review` owns changed code, configuration, schemas, and other
behavior-affecting surface; `prose review` owns meaningfully changed agent-instruction files,
documentation, and other human-facing prose. A full review requires each content-owning lane whose
content the diff changes and no content-owning lane for content the diff does not touch, so a
prose-only diff runs without the `code review` lane.

Three lanes carry extra selection conditions:

- Select simplification only when the user or invoking workflow names size, duplication, or
  expression bloat as a concern for the target; it is not a default lane.
- Select spec adherence only when the user or invoking workflow supplies an intent source that is
  independent of the implementation's author and effort; a spec written by the same author in the
  same effort mostly re-checks the author's consistency with themselves.
- Select prose review only when the diff meaningfully changes prose — new or rewritten sections, not
  mechanical or incidental wording edits — and only when the `writing` plugin's skills are
  available. When the diff warrants the lane but the writing skills are absent, skip the lane and
  state in the final report that prose review was skipped because the `writing` plugin is not
  installed.

Resolve a borderline conditional trigger by the review moment: toward skipping the lane for an
incremental pre-commit check, toward selecting it when this review gates a PR or merge. Do not add
lanes to increase reviewer count; each selected lane needs a distinct question that the required
lanes would otherwise overload.

When a finding crosses lanes, keep it in the lane that owns the primary remedy and add cross-lane
context in the evidence.

## Reviewers

Run one independent reviewer per selected lane when cross-model delegation or subagents are
available, so one review intent does not anchor another. If the user explicitly requested a model or
agent runtime that is unavailable, stop and report the unavailability instead of substituting
another reviewer. When the agent host provides delegation tools that can target another agent
runtime or model family, read [CROSS-MODEL-REVIEWERS.md](references/CROSS-MODEL-REVIEWERS.md) to
select and dispatch reviewers; otherwise run one independent same-model subagent per lane. The prose
lane may run one reviewer per writing standard when the diff spans more than one. Keep independent
reviewers even when the user asks to save time or to have the main agent handle every lane; when
neither cross-model delegation nor subagents are available, run the strongest local review possible
and report that the lanes were not independent.

Provide every lane reviewer:

- the exact review target and diff command;
- relevant repository guidance and intent sources, including the `## Code Review Rules` section of
  the repository's root `AGENTS.md` and of the `AGENTS.md` nearest each changed file, when present,
  and each file such a section routes to;
- the assigned lane reference, plus [FOWLER-SMELLS.md](references/FOWLER-SMELLS.md) for the
  simplification and codebase-design lanes, and [COMMENTS.md](../../references/COMMENTS.md) for the
  code-review and codebase-design lanes;
- the `engineering:codebase-design` skill body for the codebase-design and API/seam lanes, because
  some agents do not let an isolated reviewer load another skill;
- the `writing:agent-instructions` or `writing:technical-writing` skill body matching each reviewed
  file type for the prose-review lane, plus the agent-instructions review checklist reference when
  instruction files are in scope, for the same reason;
- the `writing:prose` skill body for other human-facing prose and alongside the technical-writing
  body, which applies the prose skill's "Patterns to remove" section that an isolated reviewer
  cannot load;
- [review-finding.schema.json](references/review-finding.schema.json) when structured output is
  available;
- a prohibition on editing files, adding lanes, spawning nested reviewers, expanding scope, triaging
  user decisions, or applying fixes.

The assigned lane reference is the reviewer's complete lane instruction. Keep the brief to
run-specific content: target, diff command, scope, intent sources, repository guidance, and
prohibitions. When a lane needs sharper review instructions, edit its lane reference so every future
run inherits the change, instead of adding lane instructions to one run's brief.

## Finding contract

Each lane returns the object defined by
[review-finding.schema.json](references/review-finding.schema.json): `lane`, `verdict`, `summary`,
`findings`, and `verified_sound`. Form each finding ID as the lane prefix — `CR`, `SIM`, `CBD`,
`API`, `TEST`, `SPEC`, or `PROSE` — a hyphen, and a number, as in `TEST-1`. When structured output
is unavailable, report the same fields in prose.

Ground findings in executed evidence: when a cheap check can demonstrate the failure — a mutation, a
targeted test run, a command — run it and put the output, with counts and names, in `evidence`.
Reserve reasoning-only evidence for findings no cheap check can demonstrate. Anchor each finding on
its enclosing symbol name in `symbol`; line numbers go stale as the target changes and are
secondary.

List in `verified_sound` the checks the lane ran or considered and declined to report. The
enumerated checks bound the finding set and make an empty findings list informative.

Keep a finding whose failure state is realistic but unproven — a race, a rare error path, a boundary
the code does not exclude — at reduced confidence instead of dropping it. Drop a finding only when
the code refutes it: cite the line, invariant, or guard that makes the failure impossible.

Report no findings when the lane passes. Do not invent low-value style comments to justify a lane.

## Triage and fixes

For a finding on a change the session holds no authoring context for, report the finding with its
evidence and leave its triage and fix to the user; the rest of this section and Verify fixes and
rerun lanes cover the other findings.

Apply `engineering:receiving-feedback` to the returned findings: merge findings that converge across
lanes by its triage rules, verify before accepting, and classify each with its status taxonomy.

Judge findings against the decisions and constraints the session carries and the review rules the
lanes received, and triage autonomously instead of replaying findings to the user. Report every
rejection with its rationale; autonomy covers judging findings, not discarding them silently.

Automatically apply accepted or auto-accepted behavior-preserving fixes within the changed surface
or directly adjacent tests and docs. Apply dependent fixes in dependency order and let the affected
surface settle before re-reviewing. Ask about one gated finding at a time; gate by the
`receiving-feedback` taxonomy, not by finding size alone. Defer unrelated cleanup rather than
expanding the worktree. Record a deferred suite-level finding from the test-review lane through the
write step in [CANDIDATES.md](../../references/CANDIDATES.md), kind `tests`; the manual-only skill
`engineering:improve-codebase-tests` starts from those records.

## Verify fixes and rerun lanes

Lane results describe one revision. After accepted fixes settle, recompute the review depth as
Review depth directs; a lane that recomputation selects for the first time reviews the settled
surface as an initial run, and verification and rerun apply only to lanes that already ran. Then
identify each lane that already ran whose findings the fixes addressed or whose reviewed assumptions
the fixes changed, and choose one pass per lane. The default is fix verification: return to the
lane's original reviewer with the accepted or auto-accepted findings, the fix, the assumptions the
fix changed, and the adjacent regression risk, and ask it to confirm each finding is resolved and to
report only regressions the fixes introduced or findings not resolved. When the agent cannot resume
a reviewer, dispatch a fresh reviewer with that same verification brief. A rerun of the lane against
the settled diff with a fresh reviewer replaces verification only when a fix changes what the lane
reviewed rather than how one finding was resolved: the interface, boundary, transition, requirement
reading, tests, or prose that the lane's findings and `verified_sound` list rest on. For the lane
that reported the finding, a change confined to the lines the finding named resolves the finding;
for every other lane that relied on the changed interface, boundary, transition, or reading, the
same change is a changed assumption whatever lines it touched.

Triage findings from either pass as new feedback through the same gate. Repeat until a pass applies
no material fix. A typo fix, mechanical rename, formatting change, or test-expectation update that
leaves a lane's assumptions intact needs neither pass; a focused regression test added for an
accepted finding needs verification by the test lane's reviewer when that lane already ran, not a
rerun of the test lane. A verification pass whose findings sit only in the wording or shape it
recommended on the previous pass is a diminishing-returns signal. Apply without a further pass the
findings whose fix leaves every rule condition, code path, named artifact, command, and reported
status unchanged; triage the rest as ordinary findings. State which lanes were verified, which were
rerun, and why.

## Validation and output

Run cheap validation, such as formatting, linting, and unit tests, before dispatching the lanes so
reviewers work from executed evidence, and hold a slow or costly gate the project names, such as an
eval suite or an integration run, until the lanes and their fixes settle, including when an invoking
workflow would otherwise run it first, so review fixes do not force a second costly run. Run the
smallest relevant fresh validation for applied fixes. Add or update behavior-focused tests when a
fix changes behavior and a stable test seam exists.

End with scope, lanes and reviewers, fixes applied, lanes verified or rerun and why, deferred or
rejected findings with rationale, validation commands and results, and remaining decisions.
