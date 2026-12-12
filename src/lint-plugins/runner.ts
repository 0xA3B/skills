import path from "node:path";

import { Effect, Result } from "effect";
import { Command } from "effect/cli";

import { type CliIO, commandRunner } from "../cli.ts";
import { errorMessage } from "../error-message.ts";
import type { ClaudeCatalog } from "./claude-marketplace.ts";
import {
  createValidationContext,
  type ValidationContext,
  type ValidationOptions,
} from "./diagnostics.ts";
import { isDirectory, readdirNames } from "./files.ts";
import { validateInstructionFiles } from "./instruction-files.ts";
import type { Catalog } from "./marketplace.ts";
import { printDiagnostics } from "./output.ts";
import { validateReferenceFiles } from "./references.ts";
import { validatePluginRepository, type PluginRepository } from "./repository.ts";
import { validateSkill, validateSkillsForPlugin } from "./skills/index.ts";
import { allPluginTargets } from "./targets.ts";
import { validateUpstreamState } from "./upstream-state.ts";

export type LintResult = {
  catalog: Catalog;
  claudeCatalog: ClaudeCatalog;
  context: ValidationContext;
  errorCount: number;
  pluginCount: number;
  repoLocalSkillCount: number;
};

// Every execution collects a fresh set of diagnostics. Invalid documents are findings,
// while failures traversing the repository abort the run.
export const lintPlugins = Effect.fn("lintPlugins")(function* (options: ValidationOptions = {}) {
  const context = createValidationContext(options);
  const repository = yield* validatePluginRepository(context);
  const { catalog, claudeCatalog } = repository;
  for (const plugin of repository.plugins) {
    yield* validateSkillsForPlugin(
      context,
      plugin.pluginPath,
      plugin.targets,
      repository.missingTargets,
    );
    // A plugin keeps the references that several of its skills share in references/, beside
    // skills/.
    yield* validateReferenceFiles(context, path.join(plugin.pluginPath, "references"));
  }
  const repoLocalSkillCount = yield* validateRepoLocalSkills(context, repository);
  yield* validateInstructionFiles(context);
  yield* validateUpstreamState(context, repository);

  return {
    catalog,
    claudeCatalog,
    context,
    errorCount: context.diagnostics.length,
    pluginCount: repository.plugins.length,
    repoLocalSkillCount,
  } satisfies LintResult;
});

// Repo-local skills ship to no plugin target, but every session in this checkout can load them on
// any agent, so they get the whole skill-level check set across all plugin targets. Manifest,
// alignment, coverage, and catalog checks stay plugin-only.
const validateRepoLocalSkills = Effect.fn("validateRepoLocalSkills")(function* (
  context: ValidationContext,
  repository: PluginRepository,
) {
  const skillsPath = path.join(context.repoRoot, ".agents", "skills");
  if (!(yield* isDirectory(skillsPath))) {
    return 0;
  }
  const skillDirs = yield* readdirNames(skillsPath);
  for (const skillName of skillDirs) {
    yield* validateSkill(
      context,
      skillName,
      path.join(skillsPath, skillName),
      allPluginTargets(),
      repository.missingTargets,
    );
  }
  return skillDirs.length;
});

const command = Command.make("pnpm lint:plugins", {}).pipe(
  Command.withDescription("Check plugins, repo-local skills, and repository metadata."),
);

export const runLintPlugins = commandRunner(
  command,
  Effect.fn("runLintPlugins")(function* (_: unknown, io: CliIO) {
    const lint = yield* Effect.result(lintPlugins({ repoRoot: io.cwd }));
    if (Result.isFailure(lint)) {
      io.error(errorMessage(lint.failure));
      return 1;
    }

    const { context, errorCount, pluginCount, repoLocalSkillCount } = lint.success;
    if (errorCount > 0) {
      io.error(`Plugin lint failed with ${errorCount} error(s):`);
      printDiagnostics(context, io.error);
      return 1;
    }

    io.log(`Linted ${pluginCount} local plugin(s) and ${repoLocalSkillCount} repo-local skill(s).`);
    return 0;
  }),
);
