# Codebase design lane

Ask whether the change fits the repository's architecture and improves or degrades module depth,
seam placement, locality, leverage, and testability.

Apply `engineering:codebase-design` and inspect repository conventions, nearby modules, callers,
tests, and `AGENTS.md ## Ubiquitous language`.

Look for:

- responsibility placed in the wrong module or duplicated across callers;
- shallow modules that expose nearly as much complexity as they hide;
- seams introduced without real variation, or missing at genuine external boundaries;
- new abstractions, wrappers, options, or scope additions that existing surfaces already cover —
  recommend deleting or inlining them rather than reshaping them;
- architecture that conflicts with established repository patterns without evidence;
- changes that scatter one concept, force shotgun edits, or make behavior harder to test through an
  interface;
- materially better shapes the change should consider before the current design hardens.

Read [FOWLER-SMELLS.md](FOWLER-SMELLS.md).

Check each new or changed interface against **Interface comment** in
[COMMENTS.md](../../../references/COMMENTS.md): a missing interface comment and one that describes
the implementation are findings, reported as its Review section directs.

Before flagging a structure as misplaced, shallow, or unnecessary, read the comments, docs, and
terminology that govern it; restating a pre-existing constraint or decision record back as a defect
is noise, whereas a comment that merely excuses an avoidable workaround in code the project owns is
evidence of the defect, not a defense of it.

When the change adds a decision record, check it against the gates and exclusions in the supplied
`engineering:decision-records` skill. When the record fails any gate or hits an exclusion, report a
finding recommending deleting it and moving any useful local rationale to a code comment or the
commit message.

Do not turn every local cleanup into an architecture finding. Require concrete repository evidence
and a structural or removal remedy.
