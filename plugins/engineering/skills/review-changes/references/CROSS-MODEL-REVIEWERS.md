# Cross-model reviewers

Use this reference when the agent host provides delegation tools that can target another agent
runtime or model family. It governs reviewer selection, fallback, and fix verification for
`engineering:review-changes`.

When the agent host exposes configured cross-model delegation tools, dispatching the review target
to an eligible cross-model reviewer is authorized without a separate confirmation unless the user or
repository instructions restrict it.

Apply the precedence in `SKILL.md` › Reviewers before using these defaults.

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
  native subagent or local-review path in `SKILL.md`.

## Fix verification

When resuming a cross-model reviewer is unsupported or disallowed by the agent host, dispatch a
fresh verification reviewer on the same agent runtime, model and effort that produced the original
findings. Apply the fallback rules above if that model is no longer available.
