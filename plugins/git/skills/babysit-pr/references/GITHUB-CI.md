# GitHub required CI

Use this reference when a required check on the current source head is pending, failed, errored, or
cancelled. Attribute each failure before acting, and repair only failures the change request caused.

## Observe

Prefer agent-host check-inspection and watcher tools as
[FORGE-TOOLS.md](../../../references/FORGE-TOOLS.md) directs. Otherwise inspect required checks
unsandboxed (`gh` reads credentials from the keyring) using the canonical pull-request URL:

```text
gh pr checks <pr-url> --required --json bucket,completedAt,description,link,name,startedAt,state,workflow
```

When `gh pr checks` reports that the repository requires no check, drop `--required` and treat every
check on the head as required.

- `bucket=pass` or `bucket=skipping`: no action needed.
- `bucket=pending`: wait through an agent-host watcher when available, or poll while a job, step,
  log, or state advances. When polling, after ten minutes without progress, return the CI gate
  `blocked` as timed out and name the pending checks.
- `bucket=fail`: go to Attribute.
- `bucket=cancel`: if it is a GitHub Actions job this invocation has not rerun, rerun once (prefer
  an agent-host CI rerun tool; otherwise run `gh run rerun <run-id>`, where Attribute defines
  `<run-id>`) and re-observe. Otherwise return the CI gate `blocked` and name the cancelled check.

## Attribute

Read the failing log first using an agent-host CI logs tool, or fall back to
`gh run view <run-id> --log-failed` for a GitHub Actions job or the check's `link`. In fallback
commands: `<run-id>` is the number after `/actions/runs/` in `link`, `<check-name>` is `name`, and
`<owner>/<repo>` and `<base-branch>` are the forge-side base repository and target branch. Take the
first case that applies:

1. The same check fails on the base branch's latest completed run: the failure predates the change
   request. Return the CI gate `blocked`, report both runs, and repair nothing. When agent-host
   tools cannot query base-branch check runs, find that run with, for example:

   ```text
   gh api "repos/<owner>/<repo>/commits/<base-branch>/check-runs?check_name=<check-name>&status=completed"
   ```

2. The log shows a deterministic failure in a file or behavior the change request changes (such as a
   lint error on a changed line): go to Repair.
3. The check is a GitHub Actions job this invocation has not rerun: rerun once (prefer an agent-host
   CI rerun tool; otherwise run `gh run rerun <run-id> --failed`) and re-observe. If the rerun
   passes, the failure was flaky: report both runs and repair nothing.
4. The check passes on the base branch's latest completed run: go to Repair.
5. Otherwise the failure is unattributed (such as a check with no completed run on the base branch
   and a log that names nothing the change request changes): return the CI gate `blocked` with the
   failing log excerpt.

## Repair

1. If the log shows the cause, fix it; otherwise apply `engineering:diagnose` to find it.
2. Keep the fix within the change request's own surface and tests. If it requires changes outside
   that surface (such as CI configuration or an untouched dependency), return the CI gate `blocked`
   with the cause and proposed fix as a user decision.
3. When the repository defines a local script for the check, run it and require it to pass before
   pushing.
4. Hand the fix to the round's push as `3. Triage and respond` directs, and observe the new head.

## Stop

If the same check still fails after two repair pushes in one invocation, return the CI gate
`blocked` with both attempts and the current log excerpt.
