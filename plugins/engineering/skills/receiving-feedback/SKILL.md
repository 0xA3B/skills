---
name: receiving-feedback
description: >-
  Use whenever the session handles feedback that evaluates completed work, before it replies or
  changes anything: reviewer or bot comments and threads on a PR or MR, findings from a sub-agent or
  review agent, or a user's correction of an earlier response. Do not use for a message that extends
  the active task, such as accepting a recommendation or adding a requirement, or for a request to
  produce a new review (engineering:review-changes).
user-invocable: false
---

# Receiving feedback

Triage feedback from reviewers before acting. Feedback is evidence to evaluate, not an order to
follow. This skill supplies the feedback-handling discipline; the invoking workflow or user decides
whether accepted findings may be edited immediately.

## Status taxonomy

Classify each feedback item before acting:

- `accepted`: valid, in scope, and the remedy is obvious; fix it when the invoking workflow permits
  edits, otherwise report it for approval.
- `auto-accepted`: valid, low-risk, and the invoking workflow permits fixing without user review.
- `needs-clarification`: plausible but unclear; ask the reviewer or user before deciding.
- `gated`: valid or plausible, but the remedy needs a user decision. Gate a fix that changes
  intended behavior, a public interface, a data model, a migration, a dependency, security policy,
  broad architecture, or prior user direction whose premise still stands (see Triage rules), that
  falls outside the requested scope, or whose remedy adds new behavior (see Evaluate each item).
- `deferred`: valid but outside current scope or not worth fixing now.
- `rejected`: invalid, duplicate, already addressed, or based on wrong context.

## Evaluate each item

Run the three steps in order on every item, stopping at the first step that assigns a status, and
classify an item `accepted` or `auto-accepted` only when all three hold:

1. Confirm the reported behavior or mechanism exists in the repository or runtime.
2. Identify the authoritative contract, requirement, or prior decision that makes the behavior
   incorrect. A real observation is not a defect when the assumed contract is wrong. When the
   governing contract is unknown, classify the item `needs-clarification`.
3. Judge the proposed remedy on its own. Accepting a defect does not accept the reviewer's fix:
   choose the smallest change that satisfies the governing authority, fit it to the surrounding
   sentence, list, function, or section, and confirm that context still reads one way. A verbatim
   reviewer fix is still the author's remedy.
   - **New behavior is a gated change.** A remedy that adds a new concurrent path, subprocess,
     persisted field, or external call is a change request whatever the reviewer labeled it:
     classify it `gated`. After explicit agreement, give it its own tests and review pass rather
     than absorbing it into the current fix budget. Judge by the remedy, not the severity: "this can
     deadlock" is a fix; "add a reader thread so it cannot deadlock" is a change.
   - **Hardening on project-authored inputs.** When a remedy hardens a consumer of a committed
     fixture, seed, or config file against an input outside the contract from step 2 (malformed,
     unsupported, or adversarial) and the failure is loud (the command fails or an error names the
     input), classify it `deferred` and record it through Decision capture. Fixing the invalid input
     itself is a fix, a supported input that a change broke is a regression however loud it fails,
     and a silent failure (wrong result under a passing status) stays a defect whatever the input's
     origin. Example: a fixture left out of a commit under a clean `git status` is a defect;
     crashing on a NUL byte in a committed fixture key is hardening to defer.
   - **Fix sibling cases together.** When a remedy touches a validator, ordering rule, or state
     classification, name the mechanism and list its sibling cases (other layers, opposite
     direction, other input classes) before editing, then fix the set with one test per case or
     record each excluded case as a deliberate limit through Decision capture. An instruction-file
     lifecycle or storage rule is a state classification whose siblings are every state, storage
     location, and transition: define an action for every case whose failure is silent or mutates
     external state, and cover the rest with a stated default or recorded limit. "Smallest change"
     bounds the remedy within the mechanism, not the cases it covers.

## Rate the consequence

A reviewer's severity label is a claim about consequence made without the authoring context. Rate
each `accepted` or `auto-accepted` item by the consequence the defect has when it stays unfixed, and
carry that rating into the report and into any reply, alongside the reviewer's label when the two
differ:

- top tier: a silent wrong result, data loss, an external mutation, or a crossed authority boundary;
- below the top tier: any other failure that is loud or has a recovery path, and noise, a defect
  with no effect on any result, such as a typo, a naming inconsistency, or a redundant check.

A top-tier consequence keeps its tier whatever the reviewer's label. A rating below the reviewer's
label names the loud signal or the recovery path that bounds the consequence, or the result the
defect leaves unaffected; without one, keep the reviewer's tier.

## Triage rules

- Merge items from independent sources — separate review lanes, a PR bot, CI, the user — that
  converge on one mechanism or remedy, and record every corroborating source on the merged item so
  the corroboration survives into the report. Independent convergence is strong validity evidence,
  not duplication; treat as duplicate only repeats from the same source.
- Push back with technical evidence when feedback is wrong, under-evidenced, or conflicts with
  established project decisions.
- If feedback conflicts with user direction or durable project guidance, stop and ask the user. If
  this change intentionally invalidated the direction's stated premise within requested scope, the
  direction is superseded: when durable guidance decides the remedy, classify the item `accepted`
  and report the override with the changed premise; otherwise stop and ask the user as for a
  conflict. Accidental premise removal is a regression to fix, not a superseding change.
- Clarify unclear multi-item feedback before implementing any item that may depend on the unclear
  part.
- When a new item's mechanism is a fix applied for an earlier item, reopen the earlier item: its fix
  had the wrong shape. Re-judge that remedy under step 3 and replace the earlier fix with the
  reshaped one instead of adding a second fix beside it.
- When edits are permitted, fix one mechanism at a time — its items and sibling cases together —
  then validate with the smallest relevant command.

## Decision capture

When you reject or defer a finding using context only this session holds, capture that context so
future readers can understand the decision without reopening the finding or silently undoing the
choice:

- When a rejection rests on a deliberate decision, accepted tradeoff, or intentional limitation the
  code does not show, record the why in the strongest surface the next actor will hit: a code
  comment for a local constraint, a test asserting the deliberate behavior by name for behavioral
  intent, or durable project instructions for a project-wide convention.
- Give a valid deferred finding a TODO comment that names its trigger condition — what would make
  the deferred work due — not just the gap.
- State the constraint, not the review history: "X is intentionally unsupported because Y", never
  "reviewer suggested X and we declined".
- Capture nothing for findings the code already refutes or findings rejected as low-severity or
  low-value; annotating every wrong or minor finding is comment bloat.
- A capture is an edit under the same authority as fixes: write it directly only when the invoking
  workflow permits the edit, and otherwise propose it for approval alongside the finding's
  disposition.

## User decisions

When feedback needs human input, present one decision at a time in natural language, unless the user
asks for a summary of everything. Include:

- the finding;
- evidence and impact;
- your recommended approach;
- the exact decision needed.

## Output

Report concise status by item or group:

- accepted or auto-accepted fixes and validation;
- gated decisions and outcomes;
- clarification asked or received;
- deferred and rejected findings with short rationale;
- remaining decisions, if any.
