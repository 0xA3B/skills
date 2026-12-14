# Skills

Reusable skills and workflow guidance for AI coding agents, packaged under
[Agent Plugins 1.0.0](https://agent-plugins.org/) for Antigravity, Claude Code, and Codex.

This is a personal, opinionated repository published open source as a reference. Install individual
plugins directly, or adapt the skills for your own workflow; the marketplace does not accept
third-party plugin submissions.

## How the plugins fit together

The diagram below shows how the four plugins connect across a development cycle: `engineering`
handles planning, implementation, and local review; `git` handles commits, change requests,
automated review loops, and verified merges; `writing` governs chat responses, documentation, and
agent instructions throughout; and `meta` feeds session findings back into this marketplace.

```mermaid
flowchart LR
  subgraph core["Delivery loop"]
    eng["engineering: plan, build, review"] --> git["git: commit, PR, babysit, merge"]
  end
  writing["writing: chat rules, technical docs, agent instructions"] -.-> eng
  writing -.-> git
  git -.-> meta["meta: skill feedback"]
  eng -.-> meta
```

## Plugins

Each plugin README owns its full skill list, workflow details, and target-specific setup:

| Plugin                                           | Scope                                                                                                  | Requires                                    | Main entry points                                            |
| ------------------------------------------------ | ------------------------------------------------------------------------------------------------------ | ------------------------------------------- | ------------------------------------------------------------ |
| [`engineering`](./plugins/engineering/README.md) | Decision mapping, design review, TDD, diagnosis, local code review, ADRs, and handoffs                 | None                                        | `wayfinder`, `grill-me`, `tdd`, `diagnose`, `review-changes` |
| [`git`](./plugins/git/README.md)                 | Conventional Commits, pull request or merge request creation, review and CI loops, and verified merges | `engineering` (for `babysit-pr` and `ship`) | `commit`, `create-pr`, `babysit-pr`, `merge-pr`, `ship`      |
| [`writing`](./plugins/writing/README.md)         | Chat response rules and output styles, technical documentation, and agent instructions                 | None                                        | `technical-writing`, `agent-instructions`                    |
| [`meta`](./plugins/meta/README.md)               | Marketplace maintenance and qualified skill-run feedback                                               | `gh` CLI (public filing)                    | `submit-skill-feedback`                                      |

## Install

Every plugin targets Claude Code, Antigravity, and Codex unless a plugin README notes an exception.

### Claude Code

Add the marketplace inside Claude Code:

```text
/plugin marketplace add 0xA3B/skills
```

Install the plugins you want:

```text
/plugin install engineering@0xa3b-marketplace
/plugin install git@0xa3b-marketplace
/plugin install writing@0xa3b-marketplace
/plugin install meta@0xa3b-marketplace
```

To update the marketplace later, run `/plugin marketplace update 0xa3b-marketplace`.

### Antigravity

Install plugins directly from GitHub with `agy`:

```bash
agy plugin install https://github.com/0xA3B/skills/tree/main/plugins/engineering
agy plugin install https://github.com/0xA3B/skills/tree/main/plugins/git
agy plugin install https://github.com/0xA3B/skills/tree/main/plugins/writing
agy plugin install https://github.com/0xA3B/skills/tree/main/plugins/meta
```

To update later, rerun those `agy plugin install` commands.

#### Local checkout

To load plugins directly from a local clone without reinstalling after pulls, add the absolute path
to `<clone>/plugins` in `~/.gemini/config/plugins.json` (replace `/absolute/path/to/skills` with
your clone path). Antigravity discovers every directory containing a root `plugin.json` under that
path even when it omits an Antigravity extension, so use `exclude` to skip specific plugins:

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

Install the plugins you want:

```bash
codex plugin add engineering@0xa3b-marketplace
codex plugin add git@0xa3b-marketplace
codex plugin add writing@0xa3b-marketplace
codex plugin add meta@0xa3b-marketplace
```

For `writing`, review and trust the
[chat response hook](./plugins/writing/README.md#chat-response-instructions) in `/hooks` to load the
rules in new sessions.

To upgrade the marketplace later, run:

```bash
codex plugin marketplace upgrade 0xa3b-marketplace
```

## Quickstart

Agents load most skills implicitly from plain requests. Manual-only skills require an explicit
invocation: `/<plugin>:<skill>` in Antigravity and Claude Code, or `$<plugin>:<skill>` in Codex.

- **Commit current work:** ask `"Commit these changes"` to run `git:commit` (see the
  [`git` README](./plugins/git/README.md)).
- **Ship a branch end to end:** invoke `/git:ship merge` (or `$git:ship merge` in Codex) to drive
  settled work through implementation, review, change request, automated checks, and merge using the
  repository's merge method (see the [`git` README](./plugins/git/README.md)).
- **Tighten documentation:** ask
  `"Rewrite this README so an engineer can follow it on the first read"` to apply
  `writing:technical-writing` (see the [`writing` README](./plugins/writing/README.md)).

## Repository documentation and license

See [Work on the repository commands](./docs/effect.md) for TypeScript 7, Effect v4, and local
checks.

- [Architecture decision records](./docs/adr/README.md): recorded design choices for this
  repository.
- [Retired skills](./retired/README.md): skills removed from distribution and kept readable for
  reference.
- [Project instructions](./AGENTS.md): repository conventions, ubiquitous language, and local
  validation (`pnpm run check`).
- [MIT License](./LICENSE): repository license; see `THIRD_PARTY_NOTICES.md` in
  [`engineering`](./plugins/engineering/THIRD_PARTY_NOTICES.md) and
  [`writing`](./plugins/writing/THIRD_PARTY_NOTICES.md) for adapted upstream skills.
