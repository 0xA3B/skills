---
name: decision-records
description: >-
  Use when the session records, amends, or supersedes an architecture decision record (ADR), a
  design decision, or the reason an alternative was rejected; when a workflow settles a
  hard-to-reverse choice; or when the user asks to check the records that touch an area before a
  change. Do not use for domain terms or glossary entries (engineering:ubiquitous-language).
license: MIT
argument-hint: "[decision]"
---

# Decision records

A decision record captures one choice a future reader cannot recover from the code: what was
decided, in what context, and why. Records travel with the repository, land in the same change as
the code they explain, and stay readable without access to an issue tracker.

## Gates

Write a record only when all three hold:

1. **Hard to reverse.** Changing the choice later costs real migration, rewrite, or renegotiation. A
   choice that one change can undo with nothing else built on it, such as restoring deleted code
   from history or swapping a tool in an afternoon, fails this gate.
2. **Surprising without context.** A reader of the code would ask why it was done this way.
3. **A real trade-off.** Genuine alternatives existed and one was chosen for specific reasons.

A choice that fails any gate gets no record; when a local surprise fails a gate and its reason fits
at the site, put it in a code comment. Regardless of the gates, write no record for a choice whose
reason an always-loaded instruction file already states, and leave review-only rationale to the
commit message. Choices that pass include an architectural shape, an integration pattern between
contexts, a technology whose replacement would take months, a boundary or ownership rule, a
deliberate deviation from the obvious path, a constraint invisible in the code, and a rejected
alternative whose rejection is not obvious.

Deferred candidates, open questions, specs, and tickets are pending work, not decisions; leave them
where the invoking workflow already puts pending work.

## Location

- If the repository has an ADR directory, such as `docs/adr/` or a directory its instructions name,
  use it. If that directory has a naming scheme, a template, a status vocabulary, or an index,
  follow them over the rules below.
- Otherwise create `docs/adr/` when the first record is written.
- Name each new file `NNNN-slug.md`, taking the highest existing number plus one.
- Keep `README.md` in the ADR directory as its index: a short paragraph on what the records are and
  when to read them, followed by one line per record linking its number and title plus its `status`
  when set. Create the index with the first record (or from existing records if missing), and update
  it in the same change as every record added, retitled, or given a status.

## Format

A record is a title and one to three sentences covering context, decision, and reason. Add `status`
frontmatter only when the record is revisited, using `proposed`, `accepted`, `deprecated`, or
`superseded by ADR-NNNN`. Add a **Considered options** section only when the rejected alternatives
are worth remembering, and a **Consequences** section only when a downstream effect is not obvious.
Apply `writing:technical-writing` to the body when that skill is available.

```md
# Ordering and Billing communicate through domain events

Billing needs order state but must keep working while Ordering deploys. Ordering publishes domain
events and Billing projects them, instead of Billing calling Ordering over HTTP, so a deploy in one
context never blocks the other. Billing's view of an order can lag by the event delivery delay.
```

## Point from the code

When writing or superseding a record for a decision that surfaces in code, add a comment at each
site where a reader first meets it with one sentence stating the decision and why, plus the record's
path — no more. If the invoking workflow excludes source edits, list those sites in the report
instead.

## Read before proposing

Before proposing a change to an area, list the ADR directory. If it is absent, continue without
comment; otherwise read every record (excluding the index) whose title names a module, boundary, or
technology in scope, or names none (an unscoped rule may apply anywhere).

If the proposal contradicts a record, either drop the proposal or present it with the record cited
and the friction that justifies reopening it. If the user reopens the decision, write a new record
that states the new decision, and set the old record's `status` to `superseded by ADR-NNNN`.

## Ubiquitous language

If a decision introduces or renames a durable domain term, apply `engineering:ubiquitous-language`
for the term. The record names the term; the term's entry cites the record.

## Completion

Stop when the record is written in the ADR directory, passes every gate, and is listed in the index,
or when the proposal has been checked against every record that Read before proposing selects, and
each contradiction is cited. Report each record written or superseded by path.
