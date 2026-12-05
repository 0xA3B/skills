---
name: add-skill
description: >-
  Use whenever the session adds a new skill to an existing plugin under `plugins/` in this
  repository, or is asked to run this repository's skill-creation workflow. Do not use to create a
  plugin or a repo-local skill under `.agents/skills`, or to change an existing skill.
license: MIT
argument-hint: "[skill-name]"
---

# Add skill

Add one plugin skill under `plugins/<plugin-name>/skills/`. `plugins/AGENTS.md` owns naming,
frontmatter, invocation policy, default prompts, and versioning.

## Outcome

Finish with a complete skill in an existing plugin: `SKILL.md`, Codex UI metadata when the plugin
targets Codex, trigger fixtures when the skill is implicitly invokable and the plugin targets an
eval-supported agent, updated READMEs, a plugin version bump, and passing validation.

If the target plugin does not exist or is ambiguous, the skill already exists, or validation fails
for an unrelated reason, report the blocker and stop.

## Workflow

1. Identify the target plugin and name the skill per `plugins/AGENTS.md`. If
   `plugins/<plugin-name>/skills/<skill-name>/` already exists, stop and report it.
2. Choose the invocation policy, defaulting to manual-only. Make the skill implicitly invokable only
   when an agent or another skill must reach it without the user naming it and its trigger contract
   can stay narrow enough not to fire on nearby requests. Record the policy in `SKILL.md`
   frontmatter and, for Codex-targeted plugins, in `agents/openai.yaml`.
3. Create `SKILL.md`, applying `writing:agent-instructions` to the body and description and matching
   the local style of the target plugin's existing skills.
4. When the plugin targets Codex, create `agents/openai.yaml` (`interface.display_name`,
   `interface.short_description`, `interface.default_prompt`, and
   `policy.allow_implicit_invocation`) per `plugins/AGENTS.md`.
5. If the skill asks an agent to resist a shortcut or shapes an artifact, run `pressure-test-skill`
   on the draft and apply the changes it finds.
6. If the skill is implicitly invokable and the plugin targets an eval-supported agent (Claude Code
   or Codex), run `optimize-trigger` to write `evals/triggers.yaml` and run its trigger evals. This
   step ends at `optimize-trigger`'s terminal outcome; report a stop for a user decision as a
   blocker.
7. Add the skill to the plugin README and root `README.md`. Add it to the plugin's default prompts
   only when the default prompt policy in `plugins/AGENTS.md` ranks it among the plugin's most
   useful entry points.
8. Bump the plugin version per `plugins/AGENTS.md`.
9. Run `mise exec -- pnpm lint:plugins` and `mise exec -- pnpm format:check`, and fix any findings.

## Boundaries

- Do not create a plugin or repo-local skill; change other plugin metadata only where the new skill
  makes it wrong.
- Stage or commit only when the user asks.
