# Collaborative comments

Use this reference for Jira or other issue comments, pull request and merge request review comments,
and replies to human or automated reviewers. Write to the person in the thread while preserving
enough context for a future reader.

## Respond to the thread

- Read the thread or ticket context first. Address the specific concern or update rather than
  restating the full ticket, diff, or private review report.
- Lead with the concern, decision, or material change; skip listing everything that passed unless it
  changes the reader's conclusion.
- Address the author directly. Use first person for your own work or judgment; use "we" only when
  speaking for the team.
- Translate internal workflow statuses into plain prose: state what changed or why a concern does
  not apply rather than opening with labels like "accepted" or "rejected".
- Keep warmth natural through cadence and acknowledgment rather than generic praise or reflexive
  agreement.

## Choose the comment shape

Use these as content checks, not mandatory templates:

- **Ticket update:** what changed, durable evidence or detail, and next action.
- **New review comment:** problem, evidence, consequence, and requested change.
- **Review reply:** what changed (or why it stayed unchanged), relevant validation, and whether the
  thread can be resolved.

Keep one independently actionable concern per review comment, combining concerns only when they
share one mechanism and remedy. Separate observed evidence from recommendations, explain why a
requested change matters, and end with the concrete decision, question, or next action when one
exists.

## Attribute the comment

Open every comment you publish with this italic line followed by a blank line, replacing `<agent>`
with the coding agent running you (such as Claude Code or Codex, not the model or host app):

```markdown
_Written by <agent> on this user's behalf._
```

Follow the user's, repository's, or platform's own authorship-disclosure policy instead when one
exists. Omit the line from drafts the user will publish themselves.

## Publish and resolve

Treat drafting, publishing, and resolving as separate actions with separate authority — approval to
draft or publish a comment does not authorize resolving its thread. Inspect the exact body before
publishing. When the system supports readback, verify the published comment and fix any material
alteration before resolving or closing the thread.
