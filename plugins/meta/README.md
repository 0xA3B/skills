# Meta

Maintenance skills for this marketplace repository; they operate on the marketplace's own skills and
repository rather than on a user's project.

## Requirements

Public feedback submission requires the `gh` CLI on `PATH`, authenticated to `github.com` with
issue-create access to this repository. Private-source feedback stays in ignored local records and
requires no forge access.

## Skills

- [`submit-skill-feedback`](./skills/submit-skill-feedback/SKILL.md) (manual-only): reviews actual
  runs of marketplace skills in the current session or in sessions you name, files qualified
  public-source feedback as labeled GitHub issues or recurrence comments, and keeps private-source
  feedback as ignored local records. Invoke it explicitly as `/meta:submit-skill-feedback` in
  Antigravity and Claude Code, or `$meta:submit-skill-feedback` in Codex.

## Quickstart

After running a marketplace skill that misbehaved or hit friction, invoke
`/meta:submit-skill-feedback` (or `$meta:submit-skill-feedback` in Codex) to inspect the run and
draft or file qualified feedback.

## Feedback labels

The marketplace repository maintains the label taxonomy by hand: one `feedback` label plus one
`plugin:<plugin-name>` label per plugin. For public submissions, `submit-skill-feedback` applies
labels but never creates them.

## Installation

See the [repository README](../../README.md#install) for installation instructions.
