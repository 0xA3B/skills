# Change descriptions

Use this reference for pull request and merge request descriptions. Follow the repository's template
when one exists, preserving its required headings and fields. Treat the items below as content
checks, not a mandatory template:

- Start with why the change exists: the problem, need, or intended outcome.
- Explain the solution at the design level and why you chose it; skip file, commit, or diff
  inventories apparent in review. When structure is the point (call flow, file layout, state
  change), add a short diff, tree, or diagram next to the sentence it supports.
- Name intentional boundaries so reviewers distinguish excluded work from omissions.
- Call out reviewer-sensitive risks: hard-to-reverse changes (migrations, destructive actions),
  blast radius outside touched code, rollout steps, compatibility constraints, and areas needing
  close attention.
- Link related issues or tickets. Use the forge's closing syntax only when the change fully resolves
  the issue and targets a branch that auto-closes issues (normally the default branch); otherwise
  use a non-closing reference.
- Report validation evidence that required CI does not show: before-and-after command output for
  behavior changes, a previously failing test that now passes, screenshots for visual changes,
  relevant manual and local checks, material unrun checks, and known failures. Omit checklists
  repeating visible CI.
- List follow-up work that should not block merging.

Keep the description aligned with the effective diff and readable in under a minute: remove planned
work that did not land, and link logs, commit lists, and metric tables instead of pasting them.
