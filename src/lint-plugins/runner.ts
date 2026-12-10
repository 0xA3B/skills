import path from "node:path";

import type { ClaudeCatalog } from "./claude-marketplace.js";
import {
  createValidationContext,
  type ValidationContext,
  type ValidationOptions,
} from "./diagnostics.js";
import { isDirectory, readdirNames } from "./files.js";
import { validateInstructionFiles } from "./instruction-files.js";
import type { Catalog } from "./marketplace.js";
import { printDiagnostics } from "./output.js";
import { validateReferenceFiles } from "./references.js";
import { validatePluginRepository, type PluginRepository } from "./repository.js";
import { validateSkill, validateSkillsForPlugin } from "./skills/index.js";
import { allPluginTargets } from "./targets.js";
import { validateUpstreamState } from "./upstream-state.js";
import { errorMessage } from "./utils.js";

export type LintResult = {
  catalog: Catalog;
  claudeCatalog: ClaudeCatalog;
  context: ValidationContext;
  errorCount: number;
  pluginCount: number;
  repoLocalSkillCount: number;
};

export async function lintPlugins(options: ValidationOptions = {}): Promise<LintResult> {
  const context = createValidationContext(options);
  const repository = await validatePluginRepository(context);
  const { catalog, claudeCatalog } = repository;
  for (const plugin of repository.plugins) {
    await validateSkillsForPlugin(
      context,
      plugin.pluginPath,
      plugin.targets,
      repository.missingTargets,
    );
    // A plugin keeps the references that several of its skills share in references/, beside
    // skills/.
    await validateReferenceFiles(context, path.join(plugin.pluginPath, "references"));
  }
  const repoLocalSkillCount = await validateRepoLocalSkills(context, repository);
  await validateInstructionFiles(context);
  await validateUpstreamState(context, repository);

  return {
    catalog,
    claudeCatalog,
    context,
    errorCount: context.diagnostics.length,
    pluginCount: repository.plugins.length,
    repoLocalSkillCount,
  };
}

// Repo-local skills ship to no plugin target, but every session in this checkout can load them on
// any agent, so they get the whole skill-level check set across all plugin targets. Manifest,
// alignment, coverage, and catalog checks stay plugin-only.
async function validateRepoLocalSkills(
  context: ValidationContext,
  repository: PluginRepository,
): Promise<number> {
  const skillsPath = path.join(context.repoRoot, ".agents", "skills");
  if (!(await isDirectory(skillsPath))) {
    return 0;
  }
  const skillDirs = await readdirNames(skillsPath);
  for (const skillName of skillDirs) {
    await validateSkill(
      context,
      skillName,
      path.join(skillsPath, skillName),
      allPluginTargets(),
      repository.missingTargets,
    );
  }
  return skillDirs.length;
}

export async function runLintPlugins(options: ValidationOptions = {}): Promise<void> {
  const { context, errorCount, pluginCount, repoLocalSkillCount } = await lintPlugins(options);
  if (errorCount > 0) {
    console.error(`Plugin lint failed with ${errorCount} error(s):`);
    printDiagnostics(context, console.error);
    process.exitCode = 1;
    return;
  }

  console.log(
    `Linted ${pluginCount} local plugin(s) and ${repoLocalSkillCount} repo-local skill(s).`,
  );
}

export function runCli(options: ValidationOptions = {}): void {
  runLintPlugins(options).catch((caught: unknown) => {
    console.error(errorMessage(caught));
    process.exitCode = 1;
  });
}
