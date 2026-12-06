# Topic branches stay append-only, squash is the default merge, and tidy-history is manual-only

ADR 0002 had `git:create-pr` and `git:babysit-pr` invoke `git:tidy-history` automatically and
force-push rewritten topic branches on every review round to preserve multi-commit merge history
without invalidating reviewed heads. Most change requests in this workflow squash-merge cleanly into
one commit on the target branch, so routine mid-review force pushes added rebase complexity, broke
incremental human review diffs, and conflicted with stacked change requests. `git:tidy-history` is
now manual-only, the lifecycle skills (`git:commit`, `git:create-pr`, `git:babysit-pr`,
`git:merge-pr`, and `git:ship`) append ordinary commits and push normally without rewriting
published history, and `MERGE-METHOD.md` treats squash-and-merge as the default when a repository
does not enforce or show evidence of another merge convention.

## Considered options

- **Keep `git:tidy-history` model-invoked and skip it only on squash repositories.** That avoids
  force pushes on squash repositories, but keeps history-rewriting trigger text in always-loaded
  context and lets ambiguous prose requests trigger autonomous force pushes with
  `--force-with-lease` when rewriting is now a deliberate manual step.
- **Keep the previous merge-method order (fast-forward, rebase, then merge commit, with squash as an
  exception).** That order misclassified linear squash-merged repositories as rebase targets and
  pushed new repositories with no merge history toward multi-commit merges even though most change
  requests represent one logical unit on the target branch.

## Consequences

- `git:commit` creates ordinary commits instead of `fixup!` commits, and `git:babysit-pr` appends
  review fixes with normal pushes.
- On a repository whose selected merge method is not squash (merge commit, rebase, or true
  fast-forward), `git:merge-pr` checks for unfinished `fixup!`, `squash!`, or `amend!` subjects and
  hands off to an explicit invocation of `git:tidy-history` instead of running it automatically.
- Review fixes appended to a parent branch in a stack no longer hit the `git:tidy-history` rewrite
  refusal noted in ADR 0007; updating a published child branch onto the parent's new head remains a
  blocker until the user authorizes it.
