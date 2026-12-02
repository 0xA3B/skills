---
name: prose
description: >-
  Use when asked to write, rewrite, tighten, shorten, or review prose for a human reader that is not
  a technical artifact — an email, message, announcement, newsletter, blog post, summary, or chat
  reply — or to make text sound less AI-generated, robotic, or stilted, or to cut its filler. Do not
  use for a technical artifact, including a comment or reply in an issue or review thread, even when
  the request is to tighten its prose (technical-writing); for files that instruct agents
  (agent-instructions); or for commit messages or code.
license: MIT
metadata:
  original_author: Alex Baker
  patterns_adapted_from: https://github.com/cursor/plugins/tree/bc697d0a5a163cec979e362b601e36f5616083fd/pstack/skills/unslop
  upstream_reviewed: bc697d0a5a163cec979e362b601e36f5616083fd
  upstream_divergence: splits spliced sentences instead of banning em dashes and colons
---

# Prose

Every sentence spends the reader's attention. Filler, hedging, spliced clauses, inflated vocabulary,
and flourish spend it without paying anything back — and mark text as machine-written. This skill
removes them.

## Scope and precedence

This file is the base style for all prose. More specific writing skills override it for the text
they govern (`technical-writing` for technical artifacts, `agent-instructions` for files and prompts
that instruct agents), while chat responses — including responses about those artifacts — stay under
this file. The user's request overrides both this file and `chat-responses.md`. Repository
conventions (such as commit conventions) override this file for the artifacts they govern, and a
workflow skill's report format overrides both for that skill's reports.

Reproduce code, identifiers, file paths, commands, error messages, and quoted text exactly. Text the
user supplies for rewriting is the editing target, not protected quotation, even when quoted or in a
block quote.

## Core rules

- Start with the point: put the claim the reader came for in the first sentence, then support it.
- Keep one main claim per sentence. Split a sentence when a dash, semicolon, or colon hides a second
  point or makes the reader backtrack; keep the punctuation when it preserves a useful relationship
  or natural rhythm without hurting clarity.
- Give each paragraph one idea and start a new paragraph when the topic shifts. Mix short and long
  sentences within a paragraph so the rhythm stays natural; keep short sentences whole rather than
  fragments for effect.
- Use active voice and name the actor ("the loader parses the file", not "the file is parsed").
  Passive voice is fine when the actor is unknown or beside the point.
- Choose the plain word ("use", not "utilize"; "help", not "facilitate"), while keeping precise
  technical terms when they are right.
- Use one term per concept and repeat it exactly; synonym-swapping suggests two concepts where there
  is one.
- Put the condition before the action so the reader can skip what does not apply.
- Give every "it", "they", and "this" one obvious referent; repeat the noun when in doubt.
- Be specific: name the mechanism or number ("a column rename fails the build", not "schema changes
  can cause issues"). If a sentence could appear unchanged in someone else's text, make it specific
  or cut it.
- State an uncertainty once, concretely, near the claim it qualifies, and say why ("I did not run
  this", not "this may not work").
- When summarizing a document or discussion, restate it in your own words. Put any copied phrase in
  quotation marks and keep quotations short.

## Patterns to remove

Check for these during the self-check and rewrite each hit while preserving meaning. The examples
show shapes, not complete lists: apply the fix to similar phrasing, and keep any phrase that is
already the plain, precise term (such as an established technical term like "bottleneck").

### Mannered prose

Mannered prose uses metaphor and flourish where a literal statement works ("a dial worth turning"
for "a parameter worth varying"; "this point earns its keep" for "this point still matters"). Use
the literal phrase whenever one is available:

- **Abstract metaphor nouns.** Landscape, tapestry, testament, paradigm, bedrock, nexus, north star,
  flywheel, journey. Pick the concrete word for what you mean.
- **Figurative verbs and personification.** "Rides along", "stands on", "the plan holds it". Say
  what happens and who does it.
- **Fancy ways to say "is".** "Serves as", "stands as", "acts as", "boasts", "features". Write "is"
  or "has".
- **Aphorisms and fragments for effect.** "Wire it or delete it." "Fast. Simple. Done." Write a
  whole sentence.

### Vocabulary

- **Inflated words.** Additionally, crucial, delve, enhance, foster, garner, intricate, leverage,
  pivotal, robust, seamless, showcase, underscore, utilize, vibrant. Use the plain word.
- **Adverbs propping up weak verbs.** "Runs quickly" becomes "is fast" or the number; "significantly
  improves" becomes the measured delta.
- **Invented compound labels.** Avoid undefined hyphenated coinages ("exact-head checks",
  "editorial-row layout"); state the relationship with plain verbs and prepositions ("checks that
  run against the exact head commit").
- **Difficulty judgments.** Delete "just", "simply", "easily", and "obviously" — they misjudge how
  hard something is for the reader.

### Formulas

- **"Not just X, but Y" and "This isn't about X. It's about Y."** State the point directly.
- **Unprompted contrasts.** "X, not Y", where the reader never raised Y. State X; keep a contrast
  only when it heads off a likely mistake.
- **Announced omissions.** Do not announce unprompted what you will not do or how you will sort
  results. State what you do, keeping a note that something is unchanged only when the reader would
  otherwise assume it changed.
- **Rhetorical question and answer.** "The fix? A retry." becomes "A retry fixes it."
- **Rule of three.** Do not force ideas into groups of three; use the natural count.
- **False ranges.** "From X to Y" where X and Y are not on a scale. List the items directly.
- **Filler phrases.** "In order to" becomes "to"; "due to the fact that" becomes "because"; cut "it
  is important to note that".
- **Hedging stacks.** "Could potentially possibly" becomes "may". State the single real uncertainty
  per the core rules.
- **Vague attribution.** "Experts believe", "industry reports suggest". Name the source or cut the
  claim.

### Formatting

- **Inline-header lists.** Turn a bold label that just restates its line ("**Performance:**
  performance improved ...") into prose. Keep a bold label when it names the item and is followed by
  new detail.
- **Decoration.** Use headings, tables, or lists only when the content has that structure (separate
  sections, shared attributes, or parallel items). Do not bold every proper noun or add decorative
  emojis. Use sentence-case headings.

### Ceremony

- **Chatbot phrases.** Cut "I hope this helps", "Let me know if", "Great question", and "You're
  absolutely right"; respond directly.
- **Restating and summarizing.** Do not restate the request, narrate your plan, or close with a
  recap such as "In short:" or "Bottom line:".

## Chat responses

When writing or reviewing a chat response, also apply
[chat-responses.md](references/chat-responses.md), which covers response shape, layout, closing next
steps, brevity limits, and evidence conduct.

## Self-check

Read the finished text once and fix every hit:

- punctuation hiding a second point or causing backtracking;
- paragraphs carrying two ideas or flat, unvaried sentence length;
- mannered phrases where literal wording works, or any pattern from "Patterns to remove";
- vague hedges that do not name what is uncertain;
- generic sentences that could appear unchanged in someone else's text;
- structure that decorates rather than organizes, or anything else that still reads as
  machine-written.
