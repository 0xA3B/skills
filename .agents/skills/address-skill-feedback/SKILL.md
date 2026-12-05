---
name: address-skill-feedback
description: >-
  Triage and address skill feedback from marketplace issues or private files under
  `.local/feedback/`: verify each item against its run evidence, find its owner, disposition it,
  apply the approved changes, and leave a record on each source.
disable-model-invocation: true
argument-hint: "[issue-number-or-path ...]"
---

# Address skill feedback

Triage selected feedback from public marketplace issues or private `.local/feedback/` files.
Submission screens evidence and attribution; this workflow is the decision gate. Done when every
atomic item is dispositioned as `encode`, `reroute`, `discretion`, `wait` (with a reconsideration
trigger), or `reject`, with a durable record a future reader can rely on.

## Select feedback

1. If the invocation named issues or local files, use them. Otherwise list open issues labeled
   `feedback` and files directly under `.local/feedback/`, narrowed to a plugin if the user names
   one. Unless the user includes them, leave files whose status line is
   `Draft for manual submission` to manual submission and ignore feedback stored elsewhere under
   `.local/`.
2. Read each source's `Plugin`, `Skill`, version, and previous-name metadata; use that metadata
   rather than the filename to resolve renamed skills and aliases.
3. Split a source with multiple independent recommendations into atomic items — one source can
   produce different dispositions. Treat any evaluation-scenario list as validation input for "Apply
   and re-evaluate", not as a feedback item.
4. Read the current target skill and the cited instruction or gap without assuming the named skill
   is the right owner.
5. Read each item's evidence line: `observed` carries a real run moment; `speculative` is a noticed
   risk (when it only enumerates a state, location, or transition, the Provenance test below decides
   what it can earn).
6. Check each item against earlier records:
   - If a new issue references closed feedback, read the earlier disposition and its change to judge
     whether the behavior regressed, the earlier remedy missed the new context, or the earlier
     resolution missed the mechanism.
   - If a selected issue already carries a `wait` disposition, test its recorded trigger against
     evidence since that disposition; include it only if the trigger fired.
   - If a new item matches a `wait` record on an open issue or in `.local/feedback-deferred/`:
     - When the new item is a public issue and the record is private, promote the public issue to
       the `wait` record (carrying the prior disposition, trigger, and recurrence evidence), set
       `Status: Promoted to <issue-url>` on the private file, move the private file to
       `.local/feedback-archive/`, and test the trigger against the combined evidence.
     - Otherwise, append the new item's evidence to the existing `wait` record as a recurrence,
       reject the new item as a duplicate of that record by link, and test the record's trigger the
       same way.
   - If an item has a pending `encode` (an open change request cross-referenced on the issue
     timeline or recorded in the private source), leave it out of this pass until that change lands.

## Reconstruct the feedback

Reconstruct the actual run before judging the proposed change:

- Identify the skill activation, cited instruction or gap, resulting decision or artifact,
  correction or workaround, and downstream outcome.
- Compare the item with the current skill text — later revisions may already address it or change
  the surrounding contract — and distinguish the version that produced the evidence from the version
  under review.
- Separate **observation**, **contract**, and **remedy**: confirm the behavior occurred, identify
  the authoritative requirement it violated, and evaluate the proposed remedy independently. A real
  observation is not a skill defect when the assumed contract is wrong.
- Preserve useful behavior the run demonstrated; a failed edge does not make the whole workflow a
  failure.
- Treat a maintainer preference or feature idea separately: it can authorize a change, but it is not
  evidence of a skill failure unless the run also violated an established contract.

If an `observed` item's run evidence is missing or cannot support its causal claim, disposition it
`wait` or `reject` rather than inferring failure from the source's confidence. For a `speculative`
item, judge whether the claimed mechanism and risk are credible without presenting them as observed
behavior.

## Find the owner

Failure timing does not establish ownership. Assign each failure to the surface with the authority
and information needed to prevent it:

- Wrong implicit activation: the skill description and trigger fixtures.
- Wrong decision inside the selected workflow: that skill body or its relevant reference.
- Failure between review, editing, validation, and completion: the orchestrating workflow, not a
  supporting discipline that returns one stage's result.
- Problem in a README, comment, issue, prompt, or other artifact: the skill that owns that artifact
  type.
- Command, transport, authentication, or external-mutation failure: the relevant tool or integration
  workflow.
- Repository convention outside the marketplace skill's domain: repository instructions,
  configuration, or tooling.
- Recoverable case a capable model can resolve from visible state: agent discretion.

Keep one source of truth per rule: when another skill or workflow is the owner, reroute the feedback
instead of copying a defensive rule into whichever skill happened to be active.

## Test portability and value

Judge the mechanism separately from the example that exposed it. Answer these six tests for each
item in the disposition you present in "Apply and re-evaluate" step 1, using judgment rather than a
numeric score:

- **Portability:** Would the rule change decisions across plausible repositories, languages, tools,
  models, or agent runtimes in the skill's scope? Keep local layouts, hook behavior, names, and
  deployment conventions local when they do not define the skill's domain.
- **Failure cost:** Rate the miss by the consequence tiers in `engineering:receiving-feedback`;
  treat the source's own severity framing as a claim to judge. A top-tier miss needs less recurrence
  to earn an instruction.
- **Provenance:** Did an observed run reach this path, or did the item only enumerate a state,
  location, or transition? Judge an enumerated item by the skill authoring baseline in
  `plugins/AGENTS.md`: it earns `encode` only when its failure is silent or mutates external state.
  Otherwise, when its failure is loud and recoverable, disposition it `discretion`; when it is not,
  disposition it `wait` with the trigger "an observed run reaches this path".
- **Recoverability:** Can a capable model diagnose and repair the miss cheaply from visible state? A
  recoverable one-off execution error usually remains evidence rather than a new rule.
- **Model discretion:** Would a fixed rule improve a required invariant, or constrain safe
  approaches a capable model can pick from context? Preserve discretion when the invariant is clear
  and the procedure is state-dependent.
- **Turn reduction:** Even when recovery is safe, would one portable instruction avoid substantial
  rediscovery, repeated tool calls, or context use across future runs?

Count recurrence only across distinct contexts (different repositories, stacks, or causes). Two runs
on two agents hitting one repository and one cause are repetition, and repetition where the model
handled the context correctly is evidence for `discretion`, not `encode`. Ask whether the
instruction would change default model behavior; restating what a capable model already does fails
to earn the attention budget.

## Disposition taxonomy

Disposition every atomic item as exactly one of:

- **encode**: the named skill or one of its references is the right owner, and changing instructions
  is more reliable than discretion — for external facts undiscoverable in time, safety and authority
  boundaries, top-tier failures, or demonstrated judgment failures portable guidance can prevent.
- **reroute**: the feedback is useful, but another skill, workflow, integration, agent runtime,
  agent host, repository instruction, or tool owns it. Preserve the evidence and send it to that
  owner.
- **discretion**: a real situation best decided by a capable model from visible state; a fixed rule
  would overfit one repository, tool, or implementation or constrain sound approaches.
- **wait**: plausible, but evidence or portability is too weak to encode or reject. Keep it open
  with the exact recurrence, cost, or cross-context evidence that would trigger reconsideration.
- **reject**: the reported mechanism did not occur, the claimed contract is wrong, the issue is
  already addressed, or no actionable feedback remains after correcting its evidence or context.

## Encoding rules

Apply `writing:agent-instructions` to every skill edit, holding these rules in particular:

- Prefer replacing the sentence that caused the failure over appending a new one. Judgment
  calibration items should resolve as replace-or-delete more often than append; removing rigidity (a
  hard cap, an over-specified sequence) is often the best encoding.
- Prefer one portable decision rule over a catalog of project examples. Valid encodings include
  deleting redundant guidance, narrowing an absolute, moving conditional mechanics behind a pointer,
  or recalibrating a safeguard's threshold.
- If triage finds a skill's whole job absorbed by other skills or user-level conventions, the
  encoding can retire the skill through the repository's retirement process.
- If an encode touches a lifecycle, storage, ordering, or state-classification rule, apply the
  sibling-cases rule in `engineering:receiving-feedback` before editing.
- While encoding, merge or delete duplicate statements in the same file when the deletion pays for
  an addition, labeling each in the disposition summary as a maintainer edit rather than a feedback
  item. Hold cross-file restructures or section reorderings for their own change unless a feedback
  item names load or ordering as the failure.

When "Find the owner" selects a skill, choose the smaller surface: `SKILL.md` for guidance every
invocation needs, and a routed reference for mode-, artifact-, or protocol-specific guidance.

State the mechanism and boundary, not the repository example that exposed it, and preserve adjacent
behavior that worked. If the proposed encoding changes the skill's intended scope or conflicts with
prior maintainer direction, present the decision and recommendation before editing. Follow
`plugins/AGENTS.md` for plugin versioning and required validation surfaces.

## Apply and re-evaluate

1. Present every atomic disposition and proposed owning surface before editing. Group items only
   when they share one mechanism and remedy, keeping independent corroborating sources distinct.
   When one source mixes terminal and `wait` items, note which stay deferred so the closing record
   can be prepared alongside the change.
2. After approval, create a working branch if the checkout is on the default branch, then implement
   the smallest coherent batch. Yield to project instructions, templates, configuration, and tooling
   instead of copying their discoverable rules into a skill.
3. Re-read the original feedback against the diff to confirm the change addresses the mechanism,
   preserves the named boundary, and leaves no stale pointer, example, metadata, or neighboring
   rule.
4. Triage findings from self-review, review lanes, or any other reviewer through this same gate — a
   later reviewer finding is new evidence, not an automatic addition to the batch.
5. Validate the owning layer:
   - For a trigger-contract change, run the target skill's fixtures with its dependent cases on
     every supported agent. When the campaign changes more descriptions, defer adjacent and
     marketplace-wide runs to one pass after the last description change. Because fresh eval
     sessions have no prior turns, give any fixture that corrects earlier work the corrected text
     inline.
   - Run `pressure-test-skill` on each workflow rule that realistic shortcut pressure can test, and
     run its comparison on each changed skill whose change edits artifact-shaping content. In the
     report, name the rule or skill tested (or why nothing in the batch qualified), and treat any
     edit either run proposes as a step 4 finding.
   - Run targeted repository checks, then the full gate before declaring the batch complete.
6. If validation exposes an eval-runner, fixture, runtime, or repository failure, reroute that
   failure rather than weakening the skill change to make invalid evidence pass.

## Close with a record

User approval of the dispositions in step 1 of "Apply and re-evaluate" authorizes the comments and
closures below once their conditions hold. Before any other issue mutation — including creating an
issue or posting a comment whose content the approved disposition does not determine — show the
exact text and obtain explicit user confirmation. Read back every public mutation and correct any
material publication alteration.

When reporting a change request ready to merge, include:

- for each `wait` item on an open `feedback` issue or in `.local/feedback-deferred/` whose recorded
  trigger the change fires: the fired trigger, proposed disposition, and exact text to post or
  write;
- every trigger eval or pressure test step 5 of "Apply and re-evaluate" calls for that did not run
  after the last change within its scope, plus each skill whose fixtures step 5 calls for that no
  post-change run covered (such as a repo-local skill omitted from a marketplace selection and not
  rerun on its own).

For every dispositioned GitHub issue, record each item's disposition as below. Close the issue only
when every item on it is terminal and every encoded change has landed; any `wait` item or unlanded
`encode` keeps it open.

- **encode**: reference the issue in the fix commit and change request description (the issue
  timeline cross-reference is the pending-change record), and comment the landed commit on the
  issue.
- **reroute**: keep discussion history by link, not by retitling or relabeling the original:
  - Another skill in this marketplace: open a replacement issue labeled `feedback` and
    `plugin:<owning-plugin>` linking the original, and link it back on the original (if a label is
    missing, create the issue without it and name the missing label in the report).
  - This repository's eval runner, linter, tooling, or instructions: open a `bug` or `enhancement`
    issue linking the original, and link it back on the original.
  - Owner outside this repository: comment the owner and a link to the record the user filed there,
    or note that no durable record exists.
- **discretion**: comment the rationale.
- **wait**: comment the disposition and the evidence that would trigger reconsideration.
- **reject**: comment the evidence that disproves the mechanism, contract, or attribution.
- **Mixed terminal and `wait` items**: record the terminal items on the original, and open a focused
  issue labeled `feedback` and `plugin:<plugin>` carrying only the `wait` items, their triggers, and
  a link to the original so the original can close.

For private local feedback, preserve the same evidence under these gitignored directories without
publishing it:

- Keep untriaged and active sources in `.local/feedback/`. Write each decided item's disposition,
  rationale, owner, and pending commit or change request into the source, matching public issues.
- Put `wait` items in `.local/feedback-deferred/` with the exact recurrence, cost, or cross-context
  evidence that would trigger reconsideration.
- For a rerouted item owned by a marketplace skill, save a redacted record for that skill in
  `.local/feedback/` before archiving the source. For any other owner, note in the archived file the
  record the user filed with that owner, or its absence.
- Once every item in a source reaches a terminal disposition and any encoded change lands, record
  the landed commit, replace the status line, and move the source to `.local/feedback-archive/`.
  Move a `.local/feedback-deferred/` record there once its items reach a terminal disposition.
- When a source mixes terminal and deferred items, archive the original and create one focused file
  in `.local/feedback-deferred/` containing only the unresolved items and their reconsideration
  triggers.
- Only when the user separately authorizes publishing a record from `.local/feedback/` or
  `.local/feedback-deferred/`, submit each atomic item through the recurrence and submission steps
  of `meta:submit-skill-feedback` (which own format, labels, and redaction), skipping its
  qualification gate because the record passed at capture, and carrying every recorded disposition,
  rationale, reconsideration trigger, and pending or landed commit. Then set the source's status
  line to `Status: Promoted to <issue-urls>` and move the source to `.local/feedback-archive/`. From
  then on, the created issues are the primary records under the public lifecycle above — including
  closure once every item is terminal and landed, naming any pre-promotion landed commit on the
  issue in place of the encode cross-reference. An archived record is history: keep it local and
  never promote it.
