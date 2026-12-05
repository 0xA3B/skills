# Skills

This repository holds my reusable skills and workflows for AI agents, packaged as plugins for
Antigravity, Claude Code, and Codex. Every plugin is also an
[Agent Plugins](https://agent-plugins.org/) 1.0.0 package, so any client that reads that standard
can load it. Use them directly, or explore them for inspiration.

## Install

You can install plugins from this repository in Antigravity, Claude Code, and Codex. Every plugin is
available to every supported plugin target unless its section below says otherwise.

### Antigravity

Antigravity installs catalog plugins only from Google's curated marketplaces, so install plugins
from a local clone of this repository:

```bash
git clone https://github.com/0xA3B/skills.git
cd skills
agy plugin install ./plugins/git
agy plugin install ./plugins/engineering
agy plugin install ./plugins/writing
agy plugin install ./plugins/meta
```

To update later, run `git pull` in the clone and rerun the `agy plugin install` commands.

To load every plugin directly from a local checkout without reinstalling after pulls, add an
absolute path to `<clone>/plugins` in `~/.gemini/config/plugins.json`. Antigravity discovers any
directory with a root `plugin.json` under that path even when it omits an Antigravity extension, so
list plugin directory names under `exclude` inside the entry to skip specific plugins:

```json
{
  "entries": [
    {
      "path": "/absolute/path/to/skills/plugins",
      "exclude": ["meta"]
    }
  ]
}
```

### Codex

Add the marketplace to Codex:

```bash
codex plugin marketplace add 0xA3B/skills
```

Upgrade the marketplace later:

```bash
codex plugin marketplace upgrade 0xa3b-marketplace
```

After you add or upgrade the marketplace, install the plugins that you want from Codex.

### Claude Code

Add the marketplace inside Claude Code:

```text
/plugin marketplace add 0xA3B/skills
```

Then install the plugins that you want:

```text
/plugin install git@0xa3b-marketplace
/plugin install engineering@0xa3b-marketplace
/plugin install writing@0xa3b-marketplace
/plugin install meta@0xa3b-marketplace
```

Update the marketplace later with `/plugin marketplace update 0xa3b-marketplace`.

## Plugins

### `git`

These skills create Conventional Commits and drive GitHub or GitLab change requests from operational
preparation through review feedback, CI repair, and verified merge cleanup.

`babysit-pr` requires the `engineering` plugin so it can apply the shared `receiving-feedback`
discipline, and `ship` requires it for `review-changes` and the `babysit-pr` loop.

- [`git:commit`](./plugins/git/skills/commit/): Reviews current changes, stages logical units, and
  creates git commits with Conventional Commit messages.
- [`git:tidy-history`](./plugins/git/skills/tidy-history/): Folds, splits, reorders, and rewords a
  topic branch's commits without changing its final tree, then force-pushes the result with
  `--force-with-lease` without asking; on `main`, the remote's default branch, or the change
  request's target it only reports its plan.
- [`git:create-pr`](./plugins/git/skills/create-pr/): Prepares a branch, creates or refreshes its
  pull request or merge request, and observes initial CI.
- [`git:babysit-pr`](./plugins/git/skills/babysit-pr/): Drives a pull request to a merge-ready
  state: automated review at approval or a reported exception, required CI repaired when the pull
  request broke it, and every review thread resolved or held for the user's decision.
- [`git:merge-pr`](./plugins/git/skills/merge-pr/): Verifies merge gates, merges synchronously, and
  cleans up verified local and remote branch state.
- [`git:ship`](./plugins/git/skills/ship/): Manual-only. Takes the work from its current stage to a
  merge-ready change request, or to a merged one on request, and reports each blocker a chained
  skill raises.

### `engineering`

These skills cover the engineering loop from decision mapping and design review through
implementation, diagnosis, code review, and session handoff. Some skills adapt material from Matt
Pocock's MIT-licensed [`mattpocock/skills`](https://github.com/mattpocock/skills) repository and
Caldo's MIT-licensed [`caldoai/skills`](https://github.com/caldoai/skills) repository; the plugin's
[`THIRD_PARTY_NOTICES.md`](./plugins/engineering/THIRD_PARTY_NOTICES.md) lists each adapted skill
and its source, with each source's license notice.

The typical implementation flow starts with `wayfinder`, which maps a loose idea into decision-sized
chunks. `grill-me` resolves a selected direction, and `prototype` answers questions that need
executable evidence and loads on its own for prototype and spike requests. `tdd` implements
observable behavior through a red-green-refactor loop over a frontier of behaviors, and loads on its
own for implementation requests. `review-changes` reviews the unpublished changes in the checkout
through focused lanes, fixes accepted findings, and reruns the lanes those fixes invalidated; `tdd`
applies it at completion, and `git:create-pr` applies it before publishing. `codebase-design`
provides shared background discipline, and `decision-records` both backs the other workflows and
loads on its own for requests to record or check a decision. Use `handoff` when another agent
session should continue from an ignored local context document.

- [`engineering:brief`](./plugins/engineering/skills/brief/): Keeps a local working brief of the
  decisions, plan, and state of settled work through implementation.
- [`engineering:codebase-design`](./plugins/engineering/skills/codebase-design/): Applies shared
  deep-module and interface-design discipline.
- [`engineering:decision-records`](./plugins/engineering/skills/decision-records/): Records,
  updates, or supersedes architecture decision records, and reads the records that touch an area
  before a change there.
- [`engineering:dependency-maintenance`](./plugins/engineering/skills/dependency-maintenance/):
  Reviews dependency update PRs, merges ready ones, syncs local state, refreshes repo-pinned
  tooling, and files linked follow-up issues.
- [`engineering:dependency-policy`](./plugins/engineering/skills/dependency-policy/): Applies
  default rules for choosing, bounding, overriding, and locking dependencies and toolchain versions
  where the repository states none.
- [`engineering:diagnose`](./plugins/engineering/skills/diagnose/): Runs a disciplined diagnosis
  loop for bugs, flaky behavior, and performance regressions.
- [`engineering:grill-me`](./plugins/engineering/skills/grill-me/): Stress-tests a plan, decision,
  idea, or design through adversarial questioning.
- [`engineering:handoff`](./plugins/engineering/skills/handoff/): Saves a compact local continuation
  document for another agent session.
- [`engineering:improve-codebase-architecture`](./plugins/engineering/skills/improve-codebase-architecture/):
  Finds focused, evidence-backed module deepening opportunities.
- [`engineering:improve-codebase-tests`](./plugins/engineering/skills/improve-codebase-tests/):
  Finds evidence-backed test-suite improvement opportunities.
- [`engineering:prototype`](./plugins/engineering/skills/prototype/): Creates disposable exploratory
  code to answer a design question.
- [`engineering:retro`](./plugins/engineering/skills/retro/): Reviews agent sessions for
  improvements to the agent's environment and reports findings in severity order.
- [`engineering:review-changes`](./plugins/engineering/skills/review-changes/): Reviews changes
  authored in the current session through focused lanes, fixes accepted findings, and reruns
  invalidated lanes.
- [`engineering:receiving-feedback`](./plugins/engineering/skills/receiving-feedback/): Triages and
  responds to existing review feedback.
- [`engineering:tdd`](./plugins/engineering/skills/tdd/): Builds features or fixes with a
  red-green-refactor loop.
- [`engineering:ubiquitous-language`](./plugins/engineering/skills/ubiquitous-language/): Creates,
  updates, or reviews the project's ubiquitous language.
- [`engineering:wayfinder`](./plugins/engineering/skills/wayfinder/): Maps a loose idea into
  decisions, dependencies, frontier, fog, and excluded scope.

### `meta`

This plugin maintains the marketplace itself; its skills operate on the marketplace's own skills and
repository rather than on a user's project.

- [`meta:submit-skill-feedback`](./plugins/meta/skills/submit-skill-feedback/): Captures qualified
  feedback from actual marketplace-skill runs, in the current session or in sessions you name. It
  files public-source feedback as GitHub issues or recurrence comments and preserves private-source
  feedback as ignored local records.

### `writing`

These skills govern the prose agents produce, from chat responses to documentation to instruction
files. The document-mechanics and line-mechanics guidance comes from Matt Pocock's MIT-licensed
[`mattpocock/skills`](https://github.com/mattpocock/skills) repository, and the slop-pattern catalog
and document-mode layers are adapted from Cursor's
[`cursor/plugins`](https://github.com/cursor/plugins) repository. The plugin's
[`THIRD_PARTY_NOTICES.md`](./plugins/writing/THIRD_PARTY_NOTICES.md) lists each adapted skill and
its source, with the source's license notice.

- [`writing:prose`](./plugins/writing/skills/prose/): Base style for all prose — plain wording, one
  main claim per sentence, and a slop-pattern catalog — with a chat-responses reference for
  conversational replies.
- [`writing:technical-writing`](./plugins/writing/skills/technical-writing/): Diátaxis document
  modes, STE-inspired wording, optional controlled-language limits, and Google developer style
  formatting for technical artifacts — READMEs, guides, runbooks, reference prose, release notes,
  change descriptions, issue and ticket descriptions, and collaborative comments.
- [`writing:agent-instructions`](./plugins/writing/skills/agent-instructions/): House style and
  document mechanics for files and prompts that instruct agents — `AGENTS.md`, `CLAUDE.md`,
  `SKILL.md`, agent definitions, system-prompt fragments, and sub-agent task prompts — and for the
  scripts a skill bundles.

The writing plugin also ships a `chat` output style for Claude Code that applies the `prose` skill's
chat-response guidance from the system prompt on every turn. For chat apps without access to
installed skills, such as claude.ai and ChatGPT, paste
[`chatbot-instructions.md`](./plugins/writing/chatbot-instructions.md) into the app's persistent
instructions; see the plugin README for details.

## License

This repository is under the MIT license. See [LICENSE](./LICENSE), and see each plugin's
`THIRD_PARTY_NOTICES.md` for adapted content.
