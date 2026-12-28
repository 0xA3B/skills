# Plugin development

## Plugin rules

- Plugin names use lowercase kebab-case and match the directory, portable manifest, target
  extensions, and marketplace entries.
- Every plugin ships an Agent Plugins 1.0.0 portable manifest (`plugin.json`); the schema is closed,
  so client-specific data goes under `extensions`, and fields duplicated by a target extension must
  match the portable manifest exactly.
- Plugins target every plugin target this repository supports (Antigravity, Claude Code, and Codex)
  by default. To omit a plugin target's support declaration, omit its target extension and, when
  that target uses a repository marketplace catalog, its marketplace entry (`pnpm lint:plugins`
  rejects a catalog-backed extension without its marketplace entry, or an entry without its
  extension). For Antigravity, omitting the extension leaves root `plugin.json` discoverable if a
  user loads the whole `plugins/` directory without `exclude` in `plugins.json`.
- Keep Codex settings — including the required `interface` block — in the Codex extension only; do
  not create `.codex-plugin/`.
- Keep Antigravity presentation metadata (`displayName`, `logo`, `suggestedPrompts`) in the
  Antigravity extension; `pnpm lint:plugins` enforces its schema and this repository's stricter
  rules (required `$schema` and `displayName`, canonical camelCase keys, object `author` aligned
  with `plugin.json`, bundled local `logo` files, and no `extensions`).
- Keep skills under `skills/` at the plugin root and leave `skills` unset in every target extension
  (every plugin target auto-discovers `skills/`, and the field adds extra paths instead of replacing
  the default).
- When a plugin skill adapts an upstream skill, record the adaptation in `docs/upstream.yaml` and
  run `pnpm notices:generate` to render `plugins/<plugin>/THIRD_PARTY_NOTICES.md` (per plugin,
  because a marketplace install copies only `plugins/<plugin>/`). Keep attribution and sync state
  out of skill frontmatter (enforced by the plugin linter as `repo/skill-attribution-metadata`), so
  a sync that only moves a cursor changes no shipped content.
- When adding a plugin, manually create its `plugin:<plugin-name>` label in this repository's issue
  tracker; `meta:submit-skill-feedback` applies feedback labels without creating them.

## Default prompt policy

- Keep plugin-level default prompts (`interface.defaultPrompt` in the Codex extension and
  `suggestedPrompts` in the Antigravity extension) to three prompts or fewer (each target UI
  surfaces at most three), spending them on the most useful entry points rather than every skill.
- Word every default prompt as a concise action that fits a UI prompt card.
- For a manual-only skill, include an explicit invocation callout in each target's syntax:
  `$plugin-name:skill-name` in Codex `interface.defaultPrompt` and skill-level
  `interface.default_prompt`, and `/plugin-name:skill-name` in Antigravity `suggestedPrompts`. For
  an implicitly invokable skill with a clear trigger contract, use natural language and add the
  callout only when it improves determinism.

## Plugin version policy

- Bump at least the patch version for every change to a plugin's shipped content (Claude Code ships
  updates to existing installs only when the manifest version changes). `pnpm lint:plugin-versions`
  (in `pnpm check`) enforces that a bump exists; size it by the test below.
- **Size test:** does a user — or a skill that names this one — get something new to use, need to
  act differently, or see a new side effect? If no, bump patch; if yes, bump minor unless the major
  rule applies.
  - **Patch:** wording fixes, tightened steps, script bug fixes, new or expanded references, README
    copy, display metadata (display names, default prompts, keywords), adding a plugin target to an
    existing plugin (existing installs see no change), and description tuning that fixes a misfire
    shown by a trigger fixture case within the skill's already-documented scope.
  - **Minor:** a new skill; a new mode, argument, report field, required input, or side effect; an
    invocation-policy change; a deliberate change to documented skill scope; or removing a behavior.
  - **Major:** renaming, removing, or retiring a skill — even when another skill absorbs it —
    because explicit invocations, hand offs, applied-skill references, and instruction files break.
    Reserve other major bumps for maintainer discretion when compatibility, trust boundaries, or
    packaging change significantly.
- Apply at most one bump per plugin per branch: if the branch already bumps the plugin relative to
  the merge base, fold later changes into that bump and upgrade its size when needed instead of
  stacking bumps. Group planned skill renames, removals, or retirements for one plugin on one branch
  so they share one major bump.
- Update the version in the portable manifest and every shipped file-based target extension (such as
  `.claude-plugin/plugin.json` and `.antigravity-plugin/plugin.json`) in the same change.

## Skill rules

- Skill names use lowercase kebab-case matching the directory name and must stand alone without the
  plugin prefix (plugin targets differ on displaying `plugin-name:skill-name`; when the two readings
  conflict, the bare name wins).
- Name user-run workflow skills with an imperative verb phrase (`commit`, `diagnose`), or a compact
  workflow name (`handoff`, `wayfinder`) that cannot read as a background discipline; adapted
  upstream skills may keep their upstream name.
- Name discipline skills for the artifact class or practice they govern (`agent-instructions`,
  `receiving-feedback`); invocation posture lives in frontmatter, not the name, and a discipline
  skill may remain user-invocable.
- Put runtime instructions and Agent Skills frontmatter in `SKILL.md`. Claude Code frontmatter keys
  (`disable-model-invocation`, `user-invocable`, `when_to_use`, `argument-hint`, and the rest of the
  official reference) are allowed because other plugin targets ignore keys they do not support; keep
  the body below frontmatter agent-agnostic and put target-specific behavior in metadata surfaces.
- Keep `allowed-tools`, `disallowed-tools`, and `paths` as space- or comma-delimited strings, not
  YAML lists, so frontmatter stays portable across Agent Skills consumers.
- Handle skill arguments in prose rather than the Claude-only `arguments` frontmatter key (rejected
  by the plugin linter as `repo/skill-arguments`).
- When a skill takes meaningful arguments on invocation, add `argument-hint`; omit it for zero-arg
  skills rather than writing filler hints.
- Use `when_to_use` only when Claude Code needs different trigger tuning from `description` (Claude
  appends it to `description` under a 1,536-character listing cap and hides it on manual-only
  skills).
- Set `user-invocable: false` only for background-discipline skills users should not invoke as
  commands (never paired with `disable-model-invocation: true`, rejected as
  `claude-skill/uninvocable`).
- For Codex-targeted plugins, put Codex UI metadata and invocation policy in `agents/openai.yaml`,
  not in `SKILL.md` frontmatter.
- For manual-only skills, set `policy.allow_implicit_invocation: false` in `agents/openai.yaml` and
  `disable-model-invocation: true` in `SKILL.md`; omit `disable-model-invocation` on implicitly
  invokable skills (enforced as `repo/invocation-policy-parity`).
- Direct the model to apply another skill only when that skill is implicitly invokable
  (`disable-model-invocation` blocks model invocation on Antigravity and Claude Code even on prose
  requests). Reference a manual-only skill only as a hand off that labels it manual-only and
  recommends an explicit user invocation, using the agent-agnostic `plugin:skill` form without
  command prefixes or agent-specific skill-list wording (so an agent that does not see the skill in
  loaded context does not treat the pointer as missing or broken).
- For a phrase-triggered skill, name the phrases and their intended context in the trigger contract.
  Include near misses with the same intent in different words and the same words used for another
  purpose in its trigger fixture.

## Requirements between plugins

Each plugin installs alone, so every instruction in a skill body or its references that applies a
skill of another plugin takes one of two forms (a mere mention, such as a `description` exclusion or
a hand off, takes neither):

- **Soft requirement (default).** Condition the step on the other skill being available (for
  example, "apply `writing:technical-writing` to the description when available") so work continues
  without it. If the report would otherwise imply the skipped work ran, also state the fallback and
  report the omission (as the prose lane of `engineering:review-changes` does).
- **Hard requirement.** Use only when no safe fallback exists — when omitting the other skill would
  take a side effect outside the checkout (such as a merge or a recorded review verdict) on a
  decision the other skill supplies; wording guidance has a safe fallback and stays soft. Before the
  first side effect, confirm the required plugin is available through one of its skills that the
  applying skill applies (one check covers the whole plugin); if absent, stop and name the plugin to
  install or enable. If the applying skill relies on behavior introduced in a specific version, name
  that version, check for the behavior, and stop with an update message when missing
  (`git:babysit-pr` is the model).

## Retiring a skill

- To retire a skill whose job is absorbed by other skills or user-level conventions: move its
  directory unchanged to `retired/<plugin>/<skill>/`; add an entry to `retired/README.md` with the
  date, last shipped plugin version, reason, absorbing surfaces, and revisit trigger; remove any
  `docs/upstream.yaml` entry for it and run `pnpm notices:generate` so `THIRD_PARTY_NOTICES.md`
  stays current; and remove every hand off, README line, manifest description, and keyword that
  named it.
- A skill whose body and references fold into another skill of the same plugin is merged, not
  retired: its content still ships, so it gets no `retired/` copy or index entry.
- To retire a reference from a skill that still ships, move the file unchanged to the same relative
  path under `retired/<plugin>/<skill>/`, remove every pointer to it, and add an entry to
  `retired/README.md` with the same fields as a retired skill's, naming the reference and saying the
  skill remains active.
- To retire a whole plugin, retire each skill as above, move any other file a retired skill names
  (such as an agent definition) to the matching path under `retired/<plugin>/`, and delete the
  plugin directory, marketplace entries, and README section. Keep the `plugin:<plugin-name>` issue
  label because closed issues carry it.
- Nothing under `retired/` ships or runs through the plugin linter or trigger evals.

## Skill authoring baseline

- For plugin skills, use repository-local workflows and the plugin linter — not generic skill
  scaffolding or external linters: `add-skill` to create a skill, `writing:agent-instructions` for
  body quality, `pressure-test-skill` for non-trivial behavior shaping, `optimize-trigger` for
  implicit invocation, and `pnpm lint:plugins` for validation. Keep generated eval artifacts under
  `.local/` unless adding committed regression coverage.
- Decide which workflow transitions a skill body specifies using the degrees-of-freedom rule in
  `writing:agent-instructions`: a transition derived only from enumerating a state matrix (not an
  observed run) earns a rule only when it passes the enumerated-path test in `REVIEW.md`; otherwise
  wait for an observed run.

## Writing plugin derived copies

- Treat `plugins/writing/rules/chat.md` (Antigravity `always_on` rule) as the canonical behavioral
  source for both `plugins/writing/output-styles/chat.md` (Claude Code chat output style) and
  `plugins/writing/chatbot-instructions.md` (copy-pasteable guidance for chat apps without installed
  skills, such as claude.ai and ChatGPT). Make behavior changes in `plugins/writing/rules/chat.md`
  and update both derived copies in the same change.
- For `plugins/writing/rules/chat.md`: keep `trigger: always_on` in frontmatter so Antigravity loads
  it unconditionally, scope the rules to chat responses and their evidence conduct (engineering
  workflow rules belong to skills and instruction files), and keep the file concise (at or below
  4,000 characters measured with `wc -m plugins/writing/rules/chat.md`).
- For `plugins/writing/output-styles/chat.md`: keep `keep-coding-instructions: true` in frontmatter
  and mirror the body of `plugins/writing/rules/chat.md` verbatim.
- For `plugins/writing/chatbot-instructions.md`: omit every rule requiring tools or an agentic
  session (reports after tool work, expected checks, workflow skill report formats, and numbered
  next steps), address the model as "you" and the user as "I", ban specific offers of more help
  (such as "If you want, I can..."), and keep the file at or below 5,000 characters measured with
  `wc -m` (ChatGPT's paid custom-instructions cap).
- Treat `plugins/writing/skills/agent-instructions/references/subagent-prompts.md` as the source for
  the sub-agent lines in `plugins/writing/README.md`, and update those lines in the same change that
  alters a copied rule.

## Validation

- After adding or changing portable manifests, target extensions, marketplace entries, skill
  frontmatter, `agents/openai.yaml`, `docs/upstream.yaml`, or `THIRD_PARTY_NOTICES.md`, run
  `pnpm lint:plugins`.
- After a meaningful change to an implicitly invokable skill's `description`, `when_to_use`,
  invocation policy, or trigger fixtures, ask the user whether to run its trigger evals, and
  recommend running or skipping them, even when a workflow step calls for them. A request to run
  evals or tune triggering counts as approval. If the user declines or no user can answer, skip the
  run and report that it did not run.
- Run an approved trigger eval with `pnpm eval:trigger -- <skill-path> --agent <both|claude|codex>`,
  matching the plugin's eval-supported targets (use `--agent both` for repo-local skills and plugins
  targeting both Claude Code and Codex). Before any trigger eval testing unreviewed wording changes
  to `description` or `when_to_use` — except a single-case diagnostic run (`--case <id>` without
  `--with-dependents`) — run the prose lane of `engineering:review-changes` first so wording edits
  do not force a second costly eval run.
- Because trigger evals already stage every marketplace plugin, widen selection rather than staging
  when a `description` change risks cross-skill overlap: run
  `pnpm eval:trigger:plugin -- plugins/<plugin> --agent <both|claude|codex>` for one plugin or
  `pnpm eval:trigger:marketplace -- --agent both` for the whole catalog.

## Ubiquitous language

While you work under `plugins/` or `.agents/skills/`, use these terms as well as the root terms,
with these meanings. When a request, or code the task changes, uses an alias to avoid or uses a term
with a different meaning, say so before you continue. Change this section through
`engineering:ubiquitous-language`.

- **Candidate**: Pending work a workflow proposed and set aside until a stated revisit trigger
  fires, recorded with its evidence as a `candidate:<kind>` issue or a scratch file. Aliases to
  avoid: deferred finding, backlog item, decision.
- **Delivery plan**: The split of one body of work into change requests, with their dependencies and
  merge order. Aliases to avoid: delivery strategy, delivery sequence, delivery shape.
- **Metadata surface**: Any file that exposes plugin or skill metadata and must stay aligned with
  adjacent surfaces. Aliases to avoid: docs.
- **Stack**: Change requests chained by base branch, each targeting the previous one's branch; a
  forge feature that manages such a chain is named as that feature. Aliases to avoid: stacked PR
  feature, merge stack.

Relationships:

- A **Delivery plan** runs dependent change requests in sequence or arranges them as a **Stack**;
  `docs/adr/0007-a-ship-invocation-authorizes-the-whole-delivery.md` records who decides the plan.

- A **Candidate** closes when its implementation lands, when a **Decision record** declines it, or
  with a stated invalidation reason.
- A **Candidate** joins the **Frontier** of a codebase pass once its revisit trigger fires.
