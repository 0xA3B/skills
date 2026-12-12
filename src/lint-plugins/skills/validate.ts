import path from "node:path";

import { Effect } from "effect";

import { readText } from "../../read-text.ts";
import { parseSkillDocument } from "../../skills/index.ts";
import { error, type ValidationContext } from "../diagnostics.ts";
import { isDirectory, pathExists, readdirNames } from "../files.ts";
import { validateReferenceFiles } from "../references.ts";
import type { FindMissingPluginTargets } from "../repository.ts";
import type { PluginTargets } from "../targets.ts";
import { validateSkillFrontmatter } from "./agentskills.ts";
import { validateOpenAiMetadata } from "./openai-metadata.ts";
import { validateSkillRepoStyle } from "./repo-style.ts";
import { validateTriggerFixture } from "./trigger-fixture.ts";

// Agent Plugins 1.0.0 discovers skills at the fixed location skills/, and Claude Code auto-discovers
// the same directory, so no manifest field names it.
export const validateSkillsForPlugin = Effect.fn("validateSkillsForPlugin")(function* (
  context: ValidationContext,
  pluginPath: string,
  targets: PluginTargets,
  missingTargets: FindMissingPluginTargets,
) {
  const skillsPath = path.join(pluginPath, "skills");
  if (!(yield* isDirectory(skillsPath))) {
    return;
  }

  yield* validateSkills(context, skillsPath, targets, missingTargets);
});

export const validateSkills = Effect.fn("validateSkills")(function* (
  context: ValidationContext,
  skillsPath: string,
  targets: PluginTargets,
  missingTargets: FindMissingPluginTargets,
) {
  const skillDirs = yield* readdirNames(skillsPath);

  if (skillDirs.length === 0) {
    error(context, "skills/non-empty", skillsPath, "Expected at least one skill directory.");
  }

  for (const skillName of skillDirs) {
    const skillPath = path.join(skillsPath, skillName);
    yield* validateSkill(context, skillName, skillPath, targets, missingTargets);
  }
});

export const validateSkill = Effect.fn("validateSkill")(function* (
  context: ValidationContext,
  skillName: string,
  skillPath: string,
  targets: PluginTargets,
  missingTargets: FindMissingPluginTargets,
) {
  const skillFilePath = path.join(skillPath, "SKILL.md");
  if (!(yield* pathExists(skillFilePath))) {
    error(context, "agentskills/missing-file", skillFilePath, "Missing SKILL.md.");
    return;
  }

  const content = yield* readText(skillFilePath);
  const document = parseSkillDocument(content);
  const frontmatter = validateSkillFrontmatter(context, skillName, skillFilePath, document);
  validateSkillRepoStyle(context, skillFilePath, document);
  yield* validateTriggerFixture(context, skillPath, content, targets, missingTargets);
  yield* validateReferenceFiles(context, path.join(skillPath, "references"));
  const metadataPath = path.join(skillPath, "agents", "openai.yaml");
  if (!(yield* pathExists(metadataPath))) {
    if (targets.codex) {
      error(
        context,
        "repo/openai-metadata-required",
        metadataPath,
        "Missing agents/openai.yaml. Codex-targeted plugins require OpenAI skill metadata for every skill.",
      );
    }
    return;
  }

  const metadata = yield* validateOpenAiMetadata(context, skillName, metadataPath);

  if (metadata.allowImplicitInvocation !== undefined) {
    const expected = !metadata.allowImplicitInvocation;
    const actual = frontmatter.disableModelInvocation ?? false;
    if (actual !== expected) {
      error(
        context,
        "repo/invocation-policy-parity",
        skillFilePath,
        `Frontmatter "disable-model-invocation" (${String(frontmatter.disableModelInvocation ?? "absent")}) must mirror agents/openai.yaml "policy.allow_implicit_invocation" (${String(metadata.allowImplicitInvocation)}). Manual-only skills need "disable-model-invocation: true"; implicitly invokable skills must omit the key or set it to false.`,
        "/frontmatter/disable-model-invocation",
      );
    }
  }
});
