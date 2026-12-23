# Line mechanics

Mechanics for the lines inside an instruction document: completion criteria, formatting, leading
words, and pruning. Sentence-level rules live in `SKILL.md`, and
[document-mechanics.md](document-mechanics.md) covers document-level structure.

## Completion criteria

Two properties make a completion criterion effective:

- **Clarity** — whether the agent can tell done from not-done. A vague criterion ("understanding
  reached") invites **premature completion**: ending a step early because later steps pull attention
  forward.
- **Demand** — how much the criterion requires. Demand applies beyond step sequences: "every rule
  applied" binds a flat reference set the same way "every step done" binds a workflow.

## Formatting

Form carries meaning for an agent; match form to intent:

- Use a numbered list when order matters and bullets otherwise. Numbered items read as a sequence to
  execute; bullets read as rules that all apply.
- Keep list items parallel in structure; models continue the pattern they see.
- Use sentence case in headings and do not skip heading levels, matching `technical-writing` so both
  file families read alike.
- For uniform entries with shared attributes, prefer a structured list
  (`- **Term**: definition. Aliases to avoid: alias.`) over a Markdown table. Formatted tables pad
  columns to their widest cell, costing extra tokens on every load. If a table fits the content
  better, keep it compact (and disable column-padding where the project's formatter supports it).
  This covers the document's own structure; when specifying output the agent should produce, specify
  the form that output needs.
- Make every command block runnable as pasted: use one consistent placeholder form and define each
  placeholder near its first use.

## Leading words

A leading word, repeated as a token rather than a sentence, anchors behavior in minimal tokens by
recruiting priors the model already holds. Coined terms recruit no priors — you pay definition
tokens for what a known word gives free.

Leading words work twice: in the body they steer consistent execution, and in pointers they connect
user prompts, docs, and code so the agent reaches the right material reliably. Look for repeated
phrases a leading word can retire — a triad spelled out at three sites ("fast, deterministic,
low-overhead" → a _tight_ loop) or a fuzzy gate that becomes binary ("a loop you believe in" → the
loop goes _red_ on the bug, or it does not).

## Pruning

- Check each line for **relevance**: does it still bear on the document's job? Cut lines that never
  applied or went stale. Without active pruning, instruction files accumulate **sediment** because
  adding feels safe while removing feels risky.
- Watch for the **recency trap**. Would a rule prompted by one session help on similar tasks, or
  does it encode an incidental detail of that session? Keep safeguards for rare, costly mistakes
  even if none has happened.
- Look for **patch accretion**. When several exceptions qualify one rule, ask what distinguishes the
  cases. Try stating that distinction once and check it against the cases the exceptions cover. Keep
  exceptions that still change the decision.
- Hunt **no-ops**. Cut instructions the target models already follow by default unless they serve as
  **anchor rules** (see "What not to optimize or remove" in `SKILL.md`). A workaround that one model
  has outgrown may still matter to another.
