# Git

Skills for Conventional Commits and GitHub or GitLab change-request lifecycles, from branch
preparation through automated review, CI repair, and verified merge cleanup.

## Workflow overview

The diagram below shows the append-only delivery chain orchestrated by `ship`, which starts with
`engineering:tdd` when settled work still needs implementation and applies
`engineering:review-changes` before publishing. Every skill stops at a hand off that recommends the
next step and continues automatically only when your request already asked for that outcome or for a
later outcome that requires it (so `merge-pr` merges only when asked to merge).

```mermaid
flowchart LR
  subgraph chain["ship (phrase-triggered)"]
    tdd["engineering:tdd"] -.-> commit --> create["create-pr"] --> babysit["babysit-pr (GitHub)"] --> merge["merge-pr"]
  end
  tidy["tidy-history (manual-only): rewrite with --force-with-lease"] -.-> create
  rev["engineering:review-changes"] -.-> create
  fb["engineering:receiving-feedback"] -.-> babysit
```

Topic branches stay append-only during normal work: `create-pr` and `babysit-pr` add ordinary
commits and push without force. Only an explicit invocation of `tidy-history` rewrites topic history
and publishes with `--force-with-lease`; on `main`, the remote's default branch, or a change
request's target, `tidy-history` only reports its plan. Conflict resolution stays outside these
skills — `create-pr` and `merge-pr` stop and report when a merge or rebase would conflict.

## Requirements

- `babysit-pr` requires the [`engineering`](../engineering/README.md) plugin for
  `engineering:receiving-feedback`.
- `ship` requires `engineering` for `engineering:review-changes` and the `babysit-pr` review loop.
- `create-pr` applies `engineering:review-changes` before publishing when `engineering` is
  installed, the session holds authoring context for the unpublished changes, and no earlier review
  or user skip covers them.

## Skills

Invoke manual-only skills explicitly as `/git:<skill>` in Antigravity and Claude Code, or
`$git:<skill>` in Codex:

| Skill                                            | Invocation       | Purpose                                                                                                             |
| ------------------------------------------------ | ---------------- | ------------------------------------------------------------------------------------------------------------------- |
| [`commit`](./skills/commit/SKILL.md)             | Implicit         | Partition, stage, and create Conventional Commits.                                                                  |
| [`create-pr`](./skills/create-pr/SKILL.md)       | Implicit         | Validate a branch, open or refresh its pull request or merge request, and watch initial CI.                         |
| [`babysit-pr`](./skills/babysit-pr/SKILL.md)     | Implicit         | Poll GitHub review adapters, triage findings, repair PR-caused CI failures, and resolve threads.                    |
| [`merge-pr`](./skills/merge-pr/SKILL.md)         | Implicit         | Enforce merge gates, merge with a head-SHA guard, verify remote state, and clean up.                                |
| [`ship`](./skills/ship/SKILL.md)                 | Phrase-triggered | Chain `engineering:tdd`, `engineering:review-changes`, and the delivery skills to merge-ready or merged.            |
| [`tidy-history`](./skills/tidy-history/SKILL.md) | Manual-only      | Fold, split, reorder, or reword topic commits without changing the tree, then force-push with `--force-with-lease`. |

In `babysit-pr`, replies to a person or to a bot with no active adapter wait for user approval
unless they report a permitted fix. Detailed Conventional Commit notes live in
`skills/commit/references/`.

## Quickstart

- **Commit current work:** ask `"Commit these changes"` to trigger `commit`.
- **Open a PR:** ask `"Commit, push, and open a PR"` to run `create-pr` (with local review when
  `engineering` is installed).
- **Stop at merge-ready:** say “ship it” or “ship it full stop” to leave the change request open.
- **Merge and clean up:** say “ship and merge it” or “ship it full send” to merge once CI and
  reviews pass.
- **Clean up branch commits before review:** invoke `/git:tidy-history` (or `$git:tidy-history` in
  Codex).

You can say or type the phrase anywhere in a request, as in “Fix the date parser and ship it.” A
clear instruction authorizes delivery without a second confirmation. You can also invoke `/git:ship`
(or `$git:ship` in Codex) and append `merge` to include the merge and cleanup.

## Installation

See the [repository README](../../README.md#install) for installation instructions.
