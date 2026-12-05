# GitHub pull requests

Use this reference only after selecting a GitHub remote.

Prefer agent-host forge tools as [FORGE-TOOLS.md](../../../references/FORGE-TOOLS.md) directs.
Commands and fields below are fallback exemplars of the stated invariants; if an agent-host tool or
installed CLI lacks one, use an equivalent path that preserves the invariant and report any
deviation. `<base-repo>` is the target repository as `OWNER/REPO`; `<topic>` is the topic branch;
`<head>` is `<head-owner>:<topic>` for a fork or `<topic>` when both branches share a repository.
After resolving or creating the pull request, use its canonical `<pr-url>` for every later command.

## Inspect

- Follow loaded account-routing guidance before identity-sensitive or mutating `gh` operations.
- Resolve repository defaults and enabled merge methods from `<base-repo>`, not the current
  checkout.
- Check `<base-repo>` for an existing pull request by source head before creating one. For a fork
  head, use the GitHub pulls API's owner-qualified `head` filter (`gh pr list --head` rejects
  `owner:branch`). Apply the core target-mismatch rules using `html_url` and `base.ref`, then
  refetch the canonical URL with `gh pr view <pr-url> --json` including `url`, `state`, `isDraft`,
  `headRefName`, `headRefOid`, `baseRefName`, `mergeable`, `mergeStateStatus`, and
  `statusCheckRollup`.
- Treat `headRefOid` as the published source-head identity.

## Create or refresh

Prefer an agent-host pull-request creation tool when it supports the target repository and branch
(preserving the authored title, description, and draft choice). Otherwise — including for
cross-repository fork heads when the host tool does not support them — push the branch explicitly
before running `gh pr create`; do not rely on interactive push or fork prompts.

Discover repository pull-request templates before composing the description. Fallback command:

```text
gh pr create --repo <base-repo> --base <target> --head <head> --title <title> --body-file <body-file>
```

Never pass `--fill` (deriving from commits bypasses the authored content model and can replace
templates). Pass `--draft` only when requested.

GitHub links one issue per closing keyword; write one keyword per issue, each on its own line:

```text
Closes #123
Closes #124
```

A comma-separated list (`Closes #123, #124`) closes only the first issue.

When lookup finds an open pull request, compare `baseRefName` with the resolved target. To refresh,
prefer an agent-host update tool or run
`gh pr edit <pr-url> --title <title> --body-file <body-file>`. To retarget when authorized by the
core workflow, use an agent-host update tool if supported or run
`gh pr edit <pr-url> --base <target>`, then refetch and reassess. Reuse its URL only once targets
match; never create a duplicate.

## Initial CI

Prefer an agent-host check-inspection tool and watcher as
[FORGE-TOOLS.md](../../../references/FORGE-TOOLS.md) directs. Fallback command:

```text
gh pr checks <pr-url> --required --json bucket,completedAt,description,link,name,startedAt,state,workflow
```

Poll only as needed for the core inactivity rule: `bucket=fail` or `bucket=cancel` is terminal;
`bucket=pending` needs progress evidence before extending the wait.

## GitHub merge semantics

GitHub pull requests do not support true fast-forward merges. GitHub rebase merges always create new
commit SHAs and update committer metadata, even when the topic already contains the base. Use a
merge commit when exact topic commit identity must survive.
