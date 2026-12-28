# Skill mechanics

Guidance specific to `SKILL.md` files: invocation posture, composing skills, trigger contracts,
splitting by mode or invocation, and router skills. General writing and document rules live in
`SKILL.md`, [document-mechanics.md](document-mechanics.md), and
[line-mechanics.md](line-mechanics.md).

## Invocation

Two postures trade context load against cognitive load:

- **Model-invoked** — keeps an always-loaded description so agents can load it autonomously and
  other skills can direct the model to it (users can still invoke it explicitly). This pays
  permanent context load for discoverability, and lets an all-reference skill serve as shared
  reference.
- **Manual-only** — reached only by explicit user invocation. Zero context load, but the user must
  remember it exists. Reference it from other documents only as a hand off that names it as a
  manual-only skill and recommends an explicit user invocation, without agent-specific command
  prefixes or skill-list wording; naming the manual-only posture keeps an agent that does not see
  the skill in its loaded context from reporting the pointer as broken.

Make a skill manual-only unless the agent or another skill needs to reach it autonomously or the
user wants to invoke it with a designated phrase. Keep shared reference needed by two manual-only
skills in a plain file outside both skills.

Invocation posture sets the description's form:

- For a **model-invoked** skill, write the description as a trigger contract (see "Trigger
  contracts" below).
- For a **manual-only** skill, no agent reads the description for triggering; users read it in a
  command menu. Summarize what the skill does and produces in one or two sentences without "Use
  when" or "Do not use" clauses.

When switching a skill's invocation posture, rewrite its description in the matching form in the
same change.

## Composing skills

When one skill applies another model-invoked skill within a workflow, split ownership cleanly:

- The **orchestrating skill** owns the authority envelope, workflow sequence, and terminal outcome.
- The **supporting skill** owns producing and verifying its artifact, or applying its discipline,
  within that envelope.

Pass the supporting skill task inputs, repository constraints, and the required outcome; point to
its instructions rather than copying them. If the supporting skill may be absent, stop with a hand
off or keep only the minimal fallback needed to reach a terminal outcome.

## Trigger contracts

A model-invoked skill's description is its trigger contract. Apply "Write pointers as routing
predicates" (`SKILL.md`) and "Pointers" ([document-mechanics.md](document-mechanics.md)), and
front-load the words users type when requesting the work.

For a **phrase-triggered skill**, a model-invoked skill the user wants to start with specific words,
list the exact phrases and the context in which the user must give them as an instruction. Neither a
paraphrase nor a hand off substitutes for the phrase. If invocation grants authority, check the
user's instruction in the body before acting. A clear phrase grants the same authority as an
explicit invocation without a second confirmation.

For other model-invoked skills, write the predicate over the **work**. When a skill governs
artifacts the session produces, write "Use whenever the session writes ..." and name shapes it must
still catch (such as small edits or one step of a larger task); "Use when asked to write ..." misses
requests that name an outcome rather than the artifact. When always-loaded guidance already governs
the session's own output, scope the predicate to the request instead. Drop exclusions that the
predicate already rules out unless a trigger test fails without them.

When the repository has trigger tooling, run positive and negative cases on every supported agent
and treat a description change as done once all cases pass; otherwise treat it as done once it meets
the pointer rules above.

## Splitting by mode

When a skill handles mutually exclusive modes per run (create vs. update vs. review) and each mode
has substantial exclusive instructions — its own steps, formats, and output shape — move each mode
into a reference file, keep shared rules in `SKILL.md`, and route with per-mode trigger pointers. If
one mode can flow into another, end its reference with a pointer to the next mode's file.

Keep modes that share one workflow spine and differ only by stopping point, parameter, or small
delta inline as branch rules; splitting them duplicates the spine or creates thin references that do
not justify the extra hop.

## Splitting by invocation

When a distinct leading word users type should trigger part of a skill independently, or another
skill must invoke that part alone, split it into its own model-invoked skill.

## Router skills

When users lose track of which manual-only skill to run, add one manual-only **router skill** that
lists the others and when to choose each, reducing cognitive load to one entry point.
