# Git

![Git plugin logo](assets/logo.png)

These skills create Conventional Commits and drive GitHub or GitLab change requests from operational
preparation through review feedback, CI repair, and verified merge cleanup.

`babysit-pr` requires the `engineering` plugin so it can apply `engineering:receiving-feedback`, and
`ship` requires it for `engineering:review-changes` and the `babysit-pr` loop. When that plugin is
installed and the session made the unpublished changes or inherited their decisions, `create-pr`
also applies `engineering:review-changes` before it publishes them, unless a review already covered
them or the user asks to skip it.

An agent can invoke every skill except `ship` implicitly. Each of those skills stops at a hand off
that recommends the next workflow, and the agent continues into that workflow only when the user's
request already asked for that outcome, or for a later outcome that requires it, so `merge-pr`
merges only when the user's request asks to merge the change request.

`tidy-history` rewrites a topic branch and publishes it with `--force-with-lease` without asking, so
`create-pr` and `babysit-pr` keep history tidy as they push. On `main`, the remote's default branch,
or the change request's target, it only reports its plan.

Conflict resolution is intentionally outside these lifecycle skills; `create-pr` and `merge-pr` stop
and report when a merge or a rebase would require it.

## Skills

- `commit`: Inspect, partition, stage, and commit current changes with Conventional Commit messages,
  and commit corrections to the topic branch's own commits as `fixup!` commits that `tidy-history`
  folds. Detailed specification notes live in `skills/commit/references/`.
- `tidy-history`: Fold, split, reorder, and reword a topic branch's commits without changing its
  final tree, then force-push the result with `--force-with-lease`.
- `create-pr`: Prepare a branch operationally, create or refresh its pull request or merge request,
  and observe initial CI.
- `babysit-pr`: Drive a pull request to a merge-ready state: automated-review adapters at approval
  or a reported exception, required CI repaired when the pull request broke it, and every review
  thread resolved or held for the user's decision. A reply to a person, or to a bot with no active
  adapter, waits for the user's approval unless it reports a permitted fix.
- `merge-pr`: Enforce forge-native merge gates, select a merge method, verify the remote merge, and
  clean up local and remote branch state and the change request's leftover working files.
- `ship`: Manual-only. Take the work from its current stage to a merge-ready change request, or to a
  merged one on request, by chaining the skills above with `engineering:tdd` and
  `engineering:review-changes`. An invocation authorizes the delivery up to the chosen end point;
  every failure, checkpoint, or decision a chained skill stops for is a blocker that `ship` reports
  and waits on. Invoke it as `/git:ship` in Antigravity or Claude Code, or `$git:ship` in Codex,
  with an optional intent source and an optional request to merge.
