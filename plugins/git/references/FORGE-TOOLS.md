# Forge tools and waiting

Shared policy for `create-pr`, `babysit-pr`, and `merge-pr`. Each skill's forge lane still defines
the required invariants and fallback commands (`gh` for GitHub, `glab` for GitLab).

## Tool selection

When the agent host provides dedicated change-request, review-thread, or CI tools (built-in host
integrations or MCP tools), prefer them per operation over `gh` or `glab` whenever they support the
operation and preserve workflow invariants:

- **Use the agent-host tool** when it accepts the required parameters, enforces required safety
  guards (such as a head-SHA match guard on merge or complete pagination on review threads), and —
  for read-only operations — returns the required fields.
- **Fall back to `gh`, `glab`, or a bundled script for mutations** when no agent-host tool exists or
  the host tool lacks required inputs or safety guards — for example, retargeting a base branch,
  creating a cross-repository fork change request, setting a custom squash commit message, or
  applying an authorized administrative bypass. Never re-run a succeeded mutation through the CLI.
- **Fall back to read-only `gh` or `glab` queries (or bundled scripts)** when no suitable agent-host
  tool exists for a read, or when a read-only host tool or succeeded mutating host call omits
  required fields or signals — such as base-branch check runs, forge-specific reactions, timeline
  events, or branch rulesets.
- **Keep host bookkeeping intact.** When falling back to `gh` or `glab` for an operation the agent
  host tracks (such as creating or pushing to a change request), still run any linking or state-sync
  tool the host requires.

## Waiting

- **Prefer an event-driven watcher** when the agent host provides one (subscribing to check, review,
  conflict, or merge events and waking the session) for required CI checks, merge queues, and
  standard review or comment events instead of shell sleep loops or CLI watch flags.
- **Cancel active watches before handing back.** Cancel or unwatch any watch that stays active
  across turns before stopping at a blocker, completing without further waiting, or handing off to
  the user.
- **Fall back to bounded polling** (through the forge lane or an adapter's bundled polling script)
  when no watcher exists, or when an awaited protocol depends on signals or timeouts the watcher
  cannot observe — such as issue reactions, in-place comment edits, branch-ruleset checks, or an
  acknowledgment window.
