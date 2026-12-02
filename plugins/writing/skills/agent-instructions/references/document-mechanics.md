# Document mechanics

Structural mechanics for documents agents consume: the two loads, pointers, the information
hierarchy, derived instruction copies, and splitting. Sentence-level rules live in `SKILL.md`, and
[line-mechanics.md](line-mechanics.md) covers lines inside a document.

## The two loads

Every document and pointer spends one of two budgets:

- **Context load** — always-loaded material in the agent's window (`AGENTS.md` lines, skill
  descriptions) that costs tokens and attention on every turn whether or not it fires.
- **Cognitive load** — the human cost of knowing which documents exist and when to reach for each.
  Cognitive load is not always a cost to minimize — it is the price of human agency. Spend cognitive
  load where reaching the material is a decision only the user can make; elsewhere, remove it with a
  pointer.

Material behind a pointer trades full context load for the pointer's own line. Material with no
pointer rides entirely on cognitive load.

## Pointers

A pointer sits in context and names material outside it (a skill description or a reference line in
`AGENTS.md`). It names what the material covers and the **branches** — distinct cases handled across
different runs — that should trigger reading it. Because an always-loaded pointer taxes every turn,
prune it harder than the body it points to:

- Front-load the leading word where it triggers lookup.
- Collapse synonyms that rename the same branch into one trigger.
- Cut identity or background the target document already carries.

## Information hierarchy

Instruction documents typically mix **steps** (ordered actions) with **supporting material** —
orienting prose, rules, definitions, and examples. Place each piece on the rung matching how
immediately the agent needs it:

1. **In-file step** — what the agent executes in order.
2. **In-file reference** — material consulted on demand inside the same file (brief orienting prose
   stays inline at the top; examples co-locate with the rule or step they illustrate; a flat peer
   set such as review rules on one level is fine, not a smell).
3. **Disclosed reference** — a separate file behind a pointer, loaded only when the pointer fires.

Keep too much at the top and the file bloats; push too much down and needed rules hide. When a
document has steps, large blocks of in-file reference that belong behind pointers bury the steps and
make attending to them unreliable.

- **Co-location:** keep a concept's definition, rules, and caveats under one heading so reading one
  part brings its neighbors. Scattering fragments one meaning across places; duplication repeats it
  — both resolve in a one-source-of-truth pass.
- **Sprawl:** a document that is too long even when every line is live and unique thins attention.
  Cure sprawl by disclosing branch-specific reference behind pointers and splitting by branch or
  sequence.

## Derived instruction copies

When a target cannot load the authoritative instructions (such as a standalone prompt for a chat
app), treat the copy as a derived artifact rather than a second source of truth:

- Name the authoritative source and the target constraint in the derived artifact or its governing
  instruction file.
- Copy only behavior whose trigger can occur on that target.
- In the same place, define when edits to the source require updating the copy and any measurable
  target limit (such as a character cap).
- Prefer an existing formatter, generator, or check to enforce the sync over a manual reminder.

## Splitting

Splitting one document into two spends context or cognitive load. Keep a document whole unless one
of these grounds applies:

- **By sequence** — if premature completion persists on a step after sharpening its completion
  criterion, split the workflow across a real context boundary (a hand off or sub-agent dispatch).
  An inline reference keeps later steps in context and clears nothing.
- **By invocation** — skill-specific; see [skill-mechanics.md](skill-mechanics.md).
- **By length** — aim to keep a disclosed reference at or under 100 lines, because agents often read
  longer files in partial previews or chunks. Trim first; if it stays longer and serves distinct
  branches, split along those branches with pointers from the entry document. If it stays whole
  (because every reader needs it, or because core mechanics fit in the first 100 lines with
  task-specific sections below), open it with a contents list in heading order.
