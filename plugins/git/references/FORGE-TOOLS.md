# Forge tools and waiting

Shared policy for `create-pr`, `babysit-pr`, and `merge-pr`. Each skill's forge lane still defines
the required invariants and fallback commands (`gh` for GitHub, `glab` for GitLab).

## Tool selection

When the agent host provides dedicated change-request, review-thread, or CI tools (such as built-in
host integrations or MCP tools), prefer them per operation over shelling out to `gh` or `glab`
whenever they support the operation and preserve the workflow's invariants:

- **Use the agent-host tool** when it accepts the required parameters, enforces the required safety
  guards (such as a head-SHA match guard on merge or complete pagination on review threads), and —
  for read-only operations — returns the required fields.
- **Fall back to `gh` or `glab` (or a bundled script)** before a mutating operation when no
  agent-host tool exists or when the agent-host tool cannot accept the required inputs or enforce
  the required guards — for example, retargeting a base branch, creating a cross-repository fork
  change request, setting a custom squash commit message, or applying an authorized administrative
  bypass. For read-only operations (or when a mutating agent-host call already succeeded but omitted
  a required return field), use a read-only `gh` or `glab` query (or bundled script) to fetch the
  missing fields or signals — such as base-branch check runs, forge-specific reactions, timeline
  events, or branch rulesets — never re-run a succeeded mutation through the CLI.
- **Keep host bookkeeping intact.** When falling back to `gh` or `glab` for an operation the agent
  host tracks (such as creating or pushing to a change request), still run any linking or state sync
  tool the agent host requires.

## Waiting

When the agent host provides an event-driven change-request watcher (for example, a tool that
subscribes to check, review, conflict, or merge events and wakes the session):

- **Prefer the watcher** for waiting on required CI checks, merge queues, and standard review or
  comment events, instead of running shell sleep loops or CLI watch flags.
- **Cancel active watches before handing back.** When a watch stays active across turns, cancel or
  unwatch it when the workflow stops at a blocker, completes without further waiting, or hands off
  to the user.
- **Fall back to bounded polling** (through the forge lane or an adapter's bundled polling script)
  when no watcher exists, or when an awaited protocol depends on signals or timeouts the watcher
  cannot observe — such as issue reactions, in-place comment edits, branch-ruleset checks, or an
  acknowledgment window.
