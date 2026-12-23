# Cross-model reviewers

Use this reference when the agent host provides delegation tools that can target another agent
runtime or model family. It governs reviewer selection, fallback, and cross-runtime dispatch for
`engineering:review-changes`.

When the agent host exposes configured cross-model delegation tools, dispatching the review target
to an eligible cross-model reviewer is authorized without a separate confirmation unless the user or
repository instructions restrict it.

## Precedence

Apply reviewer routing in this order, stopping at the first source that covers the lane:

1. Explicit user instructions in the current request (such as naming a model, an agent runtime, or
   same-model subagents).
2. Repository guidance in `## Code Review Rules` or the repository's instruction files.
3. User-level agent instructions.
4. The defaults below.

## Profiles

Query the agent host's live model catalog before dispatching reviewers. Resolve each profile to the
newest matching model line in that catalog, at `high` reasoning or thinking effort mapped to the
effort option the catalog declares for that model:

- **Codex**: standard newest `GPT Sol`; deep newest `GPT Astra`.
- **Claude**: standard and deep newest `Claude Opus`.
- **Gemini**: standard and deep newest `Gemini Neon`.

## Lane routing

A profile is **eligible** when at least one of its configured model lines is available in the host
catalog and its model family differs from the authoring session's model family. Use the deep tier
only for `code review` and `test review` at `full` review depth; use the standard tier for every
other lane and for `targeted` depth. For each selected lane, pick the first eligible profile:

- `code review`: Codex, else Claude.
- `test review`: Claude, else Gemini.
- `prose review`: Gemini, else Claude.
- `spec adherence`: Codex, else Gemini.
- All other lanes (`codebase design`, `api/seam`): Claude, else Gemini.

## Availability and fallback

- If the chosen eligible profile's deep-tier model is unavailable in the host catalog, drop to that
  same profile's standard model.
- If neither the primary nor the secondary profile is eligible, pick any other eligible configured
  profile (`Codex`, `Claude`, or `Gemini`). If no configured profile is eligible, fall back to the
  same-model subagent or local-review path in `SKILL.md`.

## Cross-runtime dispatch

- **Inspect the shared checkout.** Keep the shared checkout as the read-only source of the diff,
  including unpublished edits that a fresh worktree would omit. Pass the separate experiment path or
  static review instruction from `SKILL.md` to code and test reviewers on every dispatch.
- **Inline plugin-bundled files.** Include the contents of each plugin-bundled reference, schema,
  and applied skill body that `SKILL.md` › Reviewers lists for the lane rather than passing paths
  outside the workspace, because another agent runtime's sandbox may not read the authoring
  runtime's plugin directory. Pass repository files (`AGENTS.md`, `REVIEW.md`, and reviewed files)
  by workspace path.
- **Keep fix verification on the same reviewer target.** When resuming a cross-model reviewer is
  unsupported or disallowed by the agent host, dispatch a fresh verification reviewer on the same
  agent runtime, model, and effort that produced the original findings, applying the fallback rules
  above if that model is no longer available.
- **Report actual reviewers.** In the final report's `lanes and reviewers` summary, name the agent
  runtime, model, and effort that ran each lane, plus any tier or reviewer fallback.
