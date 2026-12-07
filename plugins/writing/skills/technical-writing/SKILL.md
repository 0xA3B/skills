---
name: technical-writing
description: >-
  Use whenever the session writes, edits, or reviews a technical artifact for other readers, even as
  a small edit or as one step of a larger task: a README, guide, runbook, knowledge-base page, API
  reference, design document, or release notes; a pull request, issue, or ticket description; or a
  comment or reply in an issue or review thread. This includes a draft to publish later and text
  made clearer for non-native English readers. Do not use to review documentation changed in this
  checkout (engineering:review-changes); to decide what unresolved review feedback requires
  (engineering:receiving-feedback); for decision records (engineering:decision-records); for files
  that instruct agents (agent-instructions); for code comments; or for scratch notes nobody will
  publish.
license: MIT
---

# Technical writing

A technical artifact is read many times by readers who cannot ask follow-up questions; an ambiguous
sentence costs each reader an experiment to resolve. Three layers split the work: Diátaxis picks the
document mode ([document-modes.md](references/document-modes.md)), the wording rules below make each
sentence read one way, and Google developer style governs formatting and layout
([formatting.md](references/formatting.md)).

## Scope and precedence

This skill governs technical artifacts: documentation, runbooks, reference prose, release notes,
change descriptions, issue and ticket descriptions, and collaborative technical comments.
Agent-instruction files belong to `agent-instructions`; commit messages follow the repository's
commit convention.

For a collaborative comment, start only after its technical substance and disposition are settled;
verifying or triaging feedback is outside this skill's scope.

The project's style guide, templates, and neighboring-file conventions win over this skill. When
editing an existing artifact, make the smallest change that satisfies the request, preserve its
established voice, and leave unrelated prose alone. The wording rules below are STE-inspired
defaults, not strict controlled language.

## Before you write

1. Check for a project style guide, documentation template, or conventions in neighboring files.
2. When creating or restructuring a document — or unsure which kind of text you are writing — read
   [document-modes.md](references/document-modes.md) and pick one dominant mode. Skip Diátaxis for
   change descriptions, issue and ticket descriptions, and collaborative comments; they still take
   every other layer.
3. Decide whether the text is a **procedure** (the reader performs steps) or a **description** (the
   reader learns how something works), as their structure and ordering rules differ.

Read the matching references for the artifact you are working on:

- **README:** [readme.md](references/readme.md) for the gateway content model.
- **Multi-page docs, wiki, or knowledge base:** [knowledge-bases.md](references/knowledge-bases.md)
  before choosing pages when creating, splitting, merging, restructuring, or reviewing the set. For
  an edit to one non-gateway page that keeps its audience and reader task and touches no mutable
  facts, read only the publishing representation, executable examples, and rendered review sections.
- **Runbook or operational procedure:** [runbooks.md](references/runbooks.md).
- **Pull request or merge request description:**
  [change-descriptions.md](references/change-descriptions.md).
- **Issue or ticket description** (bug report, feature request, or work item in GitHub, Jira, or
  another tracker): [issue-descriptions.md](references/issue-descriptions.md).
- **Document structure, layout, or visuals** (creating a document, changing headings, lists, tables,
  code samples, or diagrams, or reviewing layout or rendering):
  [formatting.md](references/formatting.md). Sentence-level edits to existing prose need only this
  file.
- **Comment or reply on an issue, Jira ticket, pull request, or merge request:**
  [collaborative-comments.md](references/collaborative-comments.md).
- **Strict controlled language or translation-oriented writing:**
  [controlled-language.md](references/controlled-language.md).

## Rules

Preserve technical meaning, conditions, exceptions, and executable detail above every wording rule
below. If a wording rule makes a sentence less precise or obscures behavior or relationships between
facts, fix it another way or leave it alone.

### Words

- Use one word per meaning and one meaning per word: repeat the same term for a concept and do not
  reuse it for another.
- Keep precise technical names and verbs ("cache", "deserialize", "idempotent", "quorum"); these
  rules cut vague words, not precise ones.
- Spell out a term before using its abbreviation, unless the abbreviation is standard for the
  audience (such as HTTP, JSON, or CLI).
- Prefer the shortest common word with the exact meaning ("before", not "prior to"; "use", not
  "utilize").
- Delete difficulty judgments ("just", "simply", "easily", "obviously") because they misjudge how
  hard a step is for the reader.
- Cut rhetorical contrast formulas ("not just X, but Y", and "X, not Y" when the reader never raised
  Y and the contrast heads off no likely mistake) and filler phrases ("in order to", "due to the
  fact that", "it is important to note that").

### Verbs

- Use active voice and name the actor ("the compiler checks", not "is checked"); passive voice is
  acceptable only when the actor is unknown or beside the point.
- Use "must" for a requirement, "should" for a recommendation with valid exceptions, and "can" for a
  possibility; do not use "shall" or "should" for a requirement.

### Ambiguity

- Keep "only" and "not" next to the word they modify ("only fails on growth" vs. "fails only on
  growth").
- Make every "it", "they", and "this" point to one obvious noun; repeat the noun when in doubt, and
  do not point "this" or "which" at an entire clause.
- Break ambiguous noun clusters with a preposition ("the default retry limit for request timeouts",
  not "the default request timeout retry limit").
- Keep articles and small structural words that make a sentence parse one way ("Open the file", not
  "Open file"; keep "that" in "make sure that the switch is off").
- Clarify grouping around "and" or "or" when two readings exist ("both ... and", "either ... or",
  "if ... then").
- Avoid slashes for alternatives and "(s)" for plurals; write "a, b, or both".
- Do not put necessary information in parentheses.
- Avoid decorative idioms and culturally specific metaphors; keep established technical terms and
  defined domain language when they are the clearest precise terms.

### Procedures

- Put one instruction per sentence (two simultaneous actions may share a sentence), starting with
  the command verb.
- Put conditions and prerequisites before the command they govern ("If the build fails, examine the
  log.").
- Put warnings and cautions before the step they apply to, starting with a command ("Do not run this
  against production.").
- State how the reader confirms a non-obvious step succeeded (expected output or state change) and
  what to do on common failure.

### Paragraphs

- Put the topic sentence first in each paragraph.
- Split separate ideas into separate sentences instead of splicing them with dashes, semicolons, or
  colons. Keep the punctuation and a longer sentence when it carries one idea with its condition or
  consequence.

## What these rules do not govern

Reproduce these exactly:

- Code blocks, identifiers, file paths, commands, and configuration keys.
- Command output, log lines, and error messages.
- Names of tools, standards, APIs, and products.
- Quoted text from a person or specification.

Text the user supplies for rewriting is the editing target, not protected quotation, even when
quoted or in a block quote.

## Example

Before:

> Prior to running `db-migrate up`, you'll want to make sure you've got a recent backup — the
> migration tooling is doing a lot of in-place rewriting, and recovering from a failed run without
> one can be pretty painful.

After:

> WARNING: Make a backup before you start the migration. The migration tool rewrites the data in
> place. You cannot recover from a failed migration without a backup.
>
> To start the migration, run `db-migrate up`.

## Checklist

Read the finished text once and verify:

- Every condition, threshold, exception, and edge case from the source survives intact.
- For any added or changed command, default, path, link, example, or behavior claim, run practical
  checks: verify commands against help or task definitions, defaults against code or schemas, paths
  and links against the repository, and examples and behavior claims against tests or executable
  behavior.
- Every added or changed sentence follows "Rules" above.
- Created or restructured documents keep one dominant mode
  ([document-modes.md](references/document-modes.md)).
- Structural, layout, or visual changes follow [formatting.md](references/formatting.md).
