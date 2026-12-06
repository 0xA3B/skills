# Merge method selection

Shared policy for `create-pr` and `merge-pr`; `tidy-history` applies only its durable-SHA search.
Select the expected merge method in this order:

1. repository-enforced policy (forge-allowed merge methods, branch rulesets, or written repository
   instructions);
2. explicit user choice within allowed forge methods;
3. target history convention over the last 20 first-parent commits on `<remote>/<target>` (skip this
   step when the window shows no evidence of prior merged change requests, such as a repository's
   initial commits before its first merged change request):
   - **merge commit** when any commit in that window is a merge commit and merge commits are
     allowed;
   - **squash** when history is linear, at least one commit subject in that window ends with a
     change-request reference (such as `(#123)`), and commit identity is disposable;
   - **true fast-forward** when history is linear, no commit subject in that window ends with a
     change-request reference, prior merged change requests confirm a fast-forward convention, and
     the forge supports it;
   - **rebase** when history is linear, no commit subject in that window ends with a change-request
     reference, prior merged change requests confirm a rebase convention, fast-forward is
     unsupported, and commit identity is disposable;
4. **squash** by default when allowed and commit identity is disposable, or **merge commit**
   otherwise to preserve the reviewed topic commits and their identities.

Inspect target history with `git rev-list --first-parent --parents -n 20 <remote>/<target>` (a line
with more than one parent is a merge commit) and
`git log --first-parent --format=%s -n 20 <remote>/<target>` for change-request references. Commit
identity is disposable when the durable-SHA search below finds no match that requires stable
identity.

## Durable SHA search

Before selecting rebase or squash, search changed files and likely durable tracked or non-ignored
text for exact full or unambiguous abbreviated topic SHAs that the rewrite would invalidate. Include
known forge-hosted references named by the user, an issue, or a hand-off artifact; do not crawl the
forge.

A forge-hosted reference requires stable commit identity only when the SHA must remain in target
history or the forge cannot guarantee a resolvable ref to the original commit; a retained
change-request head ref suffices otherwise.

If a durable match requires stable commit identity and a higher-precedence repository policy or
explicit user choice selects a rewriting method, stop for a user decision. Otherwise select a merge
commit when policy permits it, or stop when it does not.
