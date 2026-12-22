# Retired skills

Skills — and individual references removed from an active skill — removed from distribution but kept
readable for later review. Nothing here ships: the directories carry no plugin manifest and no
marketplace entry, so no agent loads them, and no linter or trigger-eval run covers them even where
historical fixtures remain. To use a retired skill temporarily, symlink its directory into your
agent's user-level skills directory for the session, after checking the entry for dependencies that
no longer ship.

A retired skill keeps its files as they were at retirement. Each entry below is the record; the git
history holds the rest.

## Index

### engineering-workflows/build

- Retired: 2026-09-04, last shipped in engineering-workflows 1.8.1.
- Reason: unused since at least 2026-07. Its two rationales are absorbed elsewhere. Interface
  instability is handled inside `tdd` by putting the first tests at the outermost stable surface;
  dependency preferences are user-level conventions. Keeping it as the exit from `tdd`'s discipline
  checks gave the loop a rationalization escape.
- Absorbed by: `engineering:tdd` for implementation, `engineering:prototype` for disposable
  evidence.
- Revisit when: a greenfield implementation under `tdd` produces test churn that the frontier
  refactor pass and the outermost-stable-surface rule do not contain.

### engineering-workflows/review-branch

- Retired: 2026-09-05, last shipped in engineering-workflows 1.8.1.
- Reason: it existed for one case, a branch the user authored in an earlier session, which the
  user's workflow does not produce. Reviewing another person's branch, PR, or MR was already outside
  its contract.
- Absorbed by: `engineering:review-changes` for session-authored work of any git shape.
- Depends on: `engineering-workflows:reviewing-code`, merged into `review-changes` the same day; the
  retired body still applies it by name.
- Revisit when: designing a peer-review skill for branches, PRs, and MRs the session did not author.
  The "Decision first, edits second" section and the base-resolution order are the raw material for
  that skill's interactive, decision-first posture.

### engineering-workflows/visualize

- Retired: 2026-09-05, last shipped in engineering-workflows 1.9.0.
- Reason: unused since it was created. It changed presentation only, and most of its body handled
  agent-host-specific presentation surfaces (in-app browser, loopback server, hosted artifacts) that
  drift with each agent host release.
- Absorbed by: no skill in this marketplace. A plain request for a diagram or HTML report, plus the
  agent host's own artifact and preview surfaces, covers the cases it named.
- Revisit when: a session needs the same report shape more than once, an HTML page with Mermaid
  diagrams that puts the decision payload first, and the agent host has no native surface for it.

### claude-in-codex/adversarial-review and claude-in-codex/using-claude-cli

- Retired: 2026-11-09, last shipped in claude-in-codex 1.3.2. The whole plugin was retired with its
  two skills.
- Reason: the maintainer no longer installs the plugin and plans to rewrite most of it, so the open
  feedback against it (#171, #172, #173, and #174) was closed instead of applied.
- Absorbed by: no skill in this marketplace.
- Depends on: `adversarial-review` applies `using-claude-cli` by name.
- Revisit when: the rewrite that #145 plans starts. These skills hold the Claude Code CLI recipes,
  the review output schema, and the copyable Codex subagent definition that the rewrite can start
  from.

### codex-in-claude/adversarial-review and codex-in-claude/using-codex-cli

- Retired: 2026-11-09, last shipped in codex-in-claude 1.1.1. The whole plugin was retired with its
  two skills and its `codex` subagent, kept at `retired/codex-in-claude/agents/codex.md`.
- Reason: the same as for `claude-in-codex` above.
- Absorbed by: no skill in this marketplace.
- Depends on: `adversarial-review` and the `codex` subagent apply `using-codex-cli` by name.
- Revisit when: the rewrite that #145 plans starts.

### writing/prose

- Retired: 2026-12-07, last shipped in writing 1.11.11.
- Reason: general human-facing prose (announcements, newsletters, emails) went unused in practice.
  `writing:agent-instructions` already overrode it completely, and `writing:technical-writing` only
  borrowed its anti-slop patterns. Chat style applies to every response in a session, so it fits an
  always-on rule better than a task-triggered skill.
- Absorbed by: `plugins/writing/rules/chat.md` (and its derived copies `output-styles/chat.md` and
  `chatbot-instructions.md`) for chat responses, and `writing:technical-writing` for the remaining
  anti-slop wording rules.
- Revisit when: sessions regularly draft or review non-technical human-facing prose (such as emails,
  newsletters, or announcements) that does not belong to `writing:technical-writing`.

### engineering/review-changes (simplification lane reference only)

- Retired: 2026-12-22, last shipped in engineering 3.8.1. Only the simplification lane reference
  (`retired/engineering/review-changes/references/SIMPLIFICATION.md`) was retired;
  `engineering:review-changes` remains active.
- Reason: across three months of review transcripts (October–December 2026), the opt-in
  simplification lane ran twice. One run reported a single stale-docstring nit (`code-review` scope
  via `COMMENTS.md`); the other reported five low-severity findings that either were a correctness
  divergence (`code-review` scope) or overlapped `codebase-design` and `api/seam` findings from the
  same pass. Deferring smells from `code-review` to an opt-in lane that rarely ran risked dropping
  local dead-code and divergent-duplication findings.
- Absorbed by: `code-review` for local dead code and divergent duplicate logic, and
  `codebase-design` for structural duplication and Fowler smells.
- Revisit when: routine code and codebase-design reviews repeatedly miss local expression bloat that
  does not warrant a design change.
