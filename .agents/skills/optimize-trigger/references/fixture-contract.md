# Fixture contract

A skill's trigger fixture lives at `evals/triggers.yaml` in the skill directory and must include
both positive and negative cases:

```yaml
version: 1
cases:
  - id: commit-message-request
    prompt: >-
      Draft a Conventional Commit message for these changes.
    expect: invoke
    rationale: The user is asking for commit message policy help.

  - id: conceptual-question
    prompt: >-
      What is the purpose of Conventional Commits?
    expect: skip
    rationale: The user is asking a conceptual question, not requesting the workflow.

  - id: project-convention-conflict
    prompt: >-
      Commit these changes.
    workspace_files:
      AGENTS.md: |
        Commit messages must use Gitmoji, not Conventional Commits.
    expect: skip
    rationale: Repository instructions require a different workflow than this skill owns.

  - id: adjacent-workflow
    prompt: >-
      Open a pull request for this branch.
    expect: skip
    invoke-instead: git:create-pr
    rationale: Opening the PR belongs to create-pr.
```

## Contents

- [Case design](#case-design)
- [Routing, compound cases, and `applies`](#routing-compound-cases-and-applies)
- [Workspaces and seeds](#workspaces-and-seeds)

## Case design

- Use positive cases for natural prompts that should load the skill. Keep them representative of
  real user intent rather than asking the model to choose a workflow, which muddies the trigger
  signal.
- Use negative cases for nearby prompts that should not load it, especially conceptual questions,
  adjacent workflows, or requests owned by another skill. Prefer cheap boundary-question negatives
  when the nearby workflow would otherwise do substantial work; use action-style negative prompts
  only when the near miss itself matters.
- Make every standalone case actionable: when a prompt refers to a file, branch, prior response, or
  artifact it does not contain, add the smallest representative `workspace_files` input or embed the
  needed text in the prompt. Missing input can make the agent inspect an empty directory or ask for
  context before choosing a skill, measuring task viability instead of invocation.

## Routing, compound cases, and `applies`

- **Routing assertions:** when a skip case's request belongs to another implicitly invokable skill
  of the same kind, add `invoke-instead: <label>`; the case passes only when that alternate is the
  only skill that fires.
- **Compound cases:** when a prompt chains outcomes owned by multiple implicitly invokable skills
  (such as "commit, push, and open a PR"), add one case in the fixture of the skill whose workflow
  applies the others: `expect: invoke` with an `invoke-or:` list of the other owners. It passes when
  the target or a listed skill makes the trigger decision and no other skill fires (a case runs no
  workflow, so it never shows a later load).
- **`allow-read`:** when a prompt is about another skill, such as "Pressure test the commit skill",
  list that skill under `allow-read:`. Codex shows an invocation only as a read of the skill file,
  so the Codex lane disregards a read of a listed skill and waits for another one. If nothing else
  loads, an invoke case still fails. On Claude Code the key changes nothing: an invocation of a
  listed skill still counts. Do not list a skill that the agent would use to do the work; that is an
  invocation, so use `invoke-or` or fix the descriptions.
- **Skill labels:** a plugin fixture names only plugin skills, as `<plugin>:<skill>`. A repo-local
  fixture names repo-local skills by bare name, and may also name plugin skills in `allow-read` and
  `applies`. `pnpm lint:plugins` rejects a label of the wrong kind and a skill that is missing or
  manual-only. For every key except `allow-read`, it also rejects a skill that does not ship on each
  plugin target the fixture's plugin ships on.
- **`applies:`** when this skill's workflow applies another skill in a step, list that skill's label
  under a top-level `applies:`. When a `wrong-skill` result names an applied skill, declare it
  there. When it names the subject of the prompt, use `allow-read`. Otherwise, fix the descriptions.

## Workspaces and seeds

A case runs in an empty directory unless it resolves to a `workspace` block or non-empty
`workspace_files` map (from the case or fixture default). When a prompt assumes a project ("review
the staged changes", "fix the regex in parseIso", "where should the seam go"), declare a workspace
seed:

```yaml
version: 1
workspace: # fixture-level default; applies to skip cases too
  seed: node-service # evals/seeds/node-service/
  branch: main # optional
  committed: {}
  staged: {}
workspace_files: {} # fixture-level default, merged per path with the case's own (case wins)
cases:
  - id: example
    workspace: { seed: node-service, staged: { src/retry.js: "..." } } # replaces the default
    workspace_files: {}
  - id: other
    workspace: none # opts out of the fixture default
```

Every seeded workspace is a git repository with no remote and one commit holding the seed,
`committed` files, and the evaluated agent's config surfaces; `staged` files are added to the index
and `workspace_files` stay unstaged. A seed's `.gitignore` shapes only the seed commit; `committed`
and `staged` files are always added. Without a `workspace` block, `workspace_files` alone writes
plain files with no git repository.

Seed ownership is one-way: tailor a case through `committed`, `staged`, and `workspace_files`, and
never edit a seed for one case.
