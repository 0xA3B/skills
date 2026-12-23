# Code review lane

Ask whether the change could behave incorrectly or unsafely.

When a concrete bug hypothesis is cheap and safe to check in your assigned workspace, try to
reproduce it against the changed code. Start with a boundary input or a focused test. For a wider
input space, consider a bounded, seeded property check or fuzz run against a known invariant.
Minimize any failing input and replay it without instrumentation. A failure that requires changing
the implementation does not demonstrate a bug in the reviewed code.

Look for:

- correctness bugs, edge cases, regressions, and removed behavior;
- error handling, ordering, state-transition, and concurrency failures;
- reliability, compatibility, migration, security, privacy, or data-safety risks;
- missing validation for changed behavior when the absence creates material risk;
- assumptions contradicted by callers, configuration, or runtime behavior;
- unused or obsolete surface introduced or stranded by the change: options, exports, helpers,
  fallbacks, or branches with no caller or serving only a removed or superseded path — recommend
  deleting them.

Trace rather than skim:

- Read the enclosing function of each changed hunk; a defect on an unchanged line of a touched
  function is in scope because the change re-exposes or fails to fix it.
- For every deleted or replaced line, name the invariant or behavior it enforced, then find where
  the new code re-establishes it. An invariant with no new home is a finding.
- For each changed function, check callers and callees for a new precondition, changed return shape,
  new failure mode, or ordering dependency the change introduces.

Check the comments the change adds, edits, or leaves stale against every rule in
[COMMENTS.md](../../../references/COMMENTS.md) except **Interface comment**, which the
codebase-design lane owns; report each comment finding as that file's Review section directs.

Use repository guidance and relevant tests as evidence. When a finding rests on repository guidance,
quote the rule and the line that violates it; do not report spirit-of-the-guidance inferences. Avoid
generic style feedback, speculative architecture redesign, and unrelated codebase audits. Report a
Fowler smell here only when it creates a correctness, safety, or dead-surface problem, such as dead
code or duplicate logic that already diverges; otherwise leave it to codebase design. When proposing
a fix, prefer deleting dead or redundant code, narrowing a contract, or delegating to the owner over
adding a special case or workaround.
