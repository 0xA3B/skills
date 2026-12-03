# Review rules

Apply these rules whenever reviewing a change or triaging review findings in this repository
(whether as a review bot, a review lane, or a triage agent).

## All changes

- Rate each finding by the consequence of leaving it unfixed; when the failure is loud or
  recoverable, name the bounding signal or recovery path.
- When reporting a failure path, state whether an observed run reached it (real use of the changed
  workflow or tool) or you derived it by enumerating states, inputs, or configurations. Report an
  enumerated path as a finding only when it causes a silent failure (a passing status over a wrong
  result), escapes a filesystem or repository boundary (such as symlink traversal or writing outside
  the target root), leaks secrets, writes malformed output into shipped content, or changes or leaks
  state outside the run; otherwise put it in the review summary as a note.
- In repository tooling (`scripts/`, `src/`, `.agents/skills/*/scripts/` — not scripts bundled under
  `plugins/`, which are shipped content), report an observed or enumerated defect as a finding only
  when it passes the enumerated-path test above, breaks normal use, or violates a documented CLI or
  diagnostic contract (such as an unhandled rejection where a command promises an exit code, or a
  malformed diagnostic pointer). Report every other defect as a note — including speculative
  concurrency races and partial writes from loud OS failures recoverable from git when they do not
  violate a documented contract.
- When a tooling change reproduces external state (such as a repository copy) and a finding covers
  an unsupported case, recommend refusing it with a visible error rather than reproducing it, and
  state whether the finding asks for refusal or reproduction.
- When reporting one case of a mechanism, list every sibling case in the same finding so one round
  fixes the set (for a record's lifecycle: every state, storage location, and transition).
- Prefer remedies that delete code or text, narrow an absolute, or delegate to the mechanism's owner
  over adding a special case beside the code or rule under review.
- When a finding's only evidence is the previous round's fix, say so and ask to reshape that fix
  instead of reporting a new case beside it.

## Changes under `src/` or `tests/`

- In the Codex skill-read classifier (`src/trigger-evals/lanes/skill-reads.ts`), report a shell form
  as a finding only when a recorded Codex run used it; report any form derived from shell syntax as
  a note, even if its failure would be silent (observed Codex commands set the classifier's scope).
