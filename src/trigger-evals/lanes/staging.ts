import path from "node:path";

import { Effect, FileSystem } from "effect";

import { errorMessage } from "../../error-message.ts";
import { readText } from "../../read-text.ts";
import {
  listPluginSkills,
  readSkillFileAllowImplicitInvocation,
  type Skill,
  type SkillDirectory,
  triggerFixturePath,
} from "../../skills/index.ts";
import { loadTriggerFixture } from "../fixtures/index.ts";
import type { MarketplacePluginEntry } from "../marketplace.ts";
import type { RuntimeResources } from "../runtime.ts";
import { LaneError } from "./lane.ts";
import type { InvocableSkill } from "./skill-reads.ts";

export type StagedPlugin = {
  pluginName: string;
  // Committed plugin directory the staged copies were made from; the Codex plugin cache copies
  // from here again per case.
  sourcePath: string;
  version: string;
};

export type DeploymentOptions = {
  target: Skill;
  // Same staging rules as LaneRunOptions.extraPlugins and extraRepoLocalSkills.
  plugins: MarketplacePluginEntry[];
  repoLocalSkills: SkillDirectory[];
  // Where the agent runtime discovers project skills: .agents/skills for Codex, .claude/skills for
  // Claude Code.
  repoLocalSurface: ".agents" | ".claude";
  runtime: RuntimeResources;
};

// The target's deployment context, staged once per run and shared by its cases.
export type StagedDeployment = {
  // Temporary root holding everything below; tracked on the runtime before any fallible step.
  workspaceRoot: string;
  // The base case workspace: staged repo-local skills only. A case that mutates its workspace
  // copies this one.
  workspacePath: string;
  // Installed plugins are deployment context, not project files, so their copies live under
  // <deploymentPath>/plugins/<plugin>, outside the case workspace, where project reconnaissance
  // sees only fixture files, as it would in a real installed session.
  deploymentPath: string;
  stagedPlugins: StagedPlugin[];
  // The staged skills whose invocation a lane attributes, plugin skills first: every implicitly
  // invokable staged skill, so a wrong skill firing is observable instead of an undifferentiated
  // miss, and the target, because a --force run of a manual-only target would otherwise go
  // unobserved.
  invocableSkills: InvocableSkill[];
  // Forwarded to LaneRun (see LaneRun for each field's contract).
  stagedSkillLabels: ReadonlySet<string>;
  skillDependencies: ReadonlyMap<string, ReadonlySet<string>>;
};

// Stages the plugins and repo-local skills a target is evaluated among. Staged copies are
// byte-identical to the committed skills.
export const stageDeployment = Effect.fn("stageDeployment")(function* (options: DeploymentOptions) {
  const fs = yield* FileSystem.FileSystem;
  const { target, runtime } = options;
  // Registration must finish before interruption can hand control back to the runner.
  const workspaceRoot = yield* fs.makeTempDirectory({ prefix: "trigger-eval-workspace-" }).pipe(
    Effect.flatMap((directory) => runtime.track(directory)),
    Effect.uninterruptible,
  );
  const workspacePath = path.join(workspaceRoot, "workspace");
  yield* fs.makeDirectory(workspacePath, { recursive: true });
  const deploymentPath = path.join(workspaceRoot, "deployment");

  const entries = pluginsToStage(target, options.plugins);
  const stagedPlugins = yield* stagePluginCopies(deploymentPath, entries);
  const labels: string[] = [];
  const skillDependencies = new Map<string, ReadonlySet<string>>();
  const invocableSkills: InvocableSkill[] = [];
  for (const entry of entries) {
    for (const { skillName, skillPath } of yield* listPluginSkills(entry.pluginPath)) {
      const skillLabel = `${entry.pluginName}:${skillName}`;
      const filePath = path.join(skillPath, "SKILL.md");
      labels.push(skillLabel);
      yield* readAppliedSkills(skillDependencies, skillLabel, skillPath);
      const isTarget =
        target.kind === "plugin" &&
        entry.pluginName === target.pluginName &&
        skillName === target.skillName;
      if (isTarget || (yield* readSkillFileAllowImplicitInvocation(filePath))) {
        invocableSkills.push({ skillLabel, pluginName: entry.pluginName, skillName });
      }
    }
  }

  if (target.kind === "repo-local") {
    for (const skill of [target, ...options.repoLocalSkills]) {
      yield* stageRepoLocalSkill(workspacePath, skill, options.repoLocalSurface);
      labels.push(skill.skillName);
      yield* readAppliedSkills(skillDependencies, skill.skillName, skill.skillPath);
      if (
        skill.skillName === target.skillName ||
        (yield* readSkillFileAllowImplicitInvocation(path.join(skill.skillPath, "SKILL.md")))
      ) {
        invocableSkills.push({ skillLabel: skill.skillName, skillName: skill.skillName });
      }
    }
  }

  return {
    workspaceRoot,
    workspacePath,
    deploymentPath,
    stagedPlugins,
    invocableSkills,
    stagedSkillLabels: new Set(labels),
    skillDependencies,
  };
});

// Records the skills a staged skill applies, from the applies list of its committed trigger
// fixture. A skill without a fixture applies nothing: only manual-only skills ship without one,
// and they never fire on their own in a run.
const readAppliedSkills = Effect.fn("readAppliedSkills")(function* (
  skillDependencies: Map<string, ReadonlySet<string>>,
  skillLabel: string,
  skillPath: string,
) {
  const fs = yield* FileSystem.FileSystem;
  const fixturePath = triggerFixturePath(skillPath);
  if (!(yield* fs.exists(fixturePath))) {
    return;
  }
  const { applies } = yield* loadTriggerFixture(fixturePath);
  skillDependencies.set(skillLabel, new Set(applies));
});

// A plugin-skill target stages its own plugin first; a repo-local target owns no plugin, so it
// stages exactly the given entries.
function pluginsToStage(
  target: Skill,
  plugins: MarketplacePluginEntry[],
): MarketplacePluginEntry[] {
  if (target.kind !== "plugin") {
    return [...plugins];
  }

  return [
    { pluginName: target.pluginName, pluginPath: target.pluginPath },
    ...plugins.filter((entry) => entry.pluginName !== target.pluginName),
  ];
}

const stagePluginCopies = Effect.fn("stagePluginCopies")(function* (
  deploymentPath: string,
  entries: MarketplacePluginEntry[],
) {
  const fs = yield* FileSystem.FileSystem;
  const stagedPlugins: StagedPlugin[] = [];
  for (const entry of entries) {
    const copiedPluginPath = path.join(deploymentPath, "plugins", entry.pluginName);
    yield* fs.makeDirectory(path.dirname(copiedPluginPath), { recursive: true });
    yield* fs.copy(entry.pluginPath, copiedPluginPath);
    stagedPlugins.push({
      pluginName: entry.pluginName,
      sourcePath: entry.pluginPath,
      version: yield* readPluginVersion(entry.pluginPath),
    });
  }

  return stagedPlugins;
});

const stageRepoLocalSkill = Effect.fn("stageRepoLocalSkill")(function* (
  workspacePath: string,
  skill: SkillDirectory,
  surface: ".agents" | ".claude",
) {
  const fs = yield* FileSystem.FileSystem;
  const copiedSkillPath = path.join(workspacePath, surface, "skills", skill.skillName);
  yield* fs.makeDirectory(path.dirname(copiedSkillPath), { recursive: true });
  yield* fs.copy(skill.skillPath, copiedSkillPath);
});

const readPluginVersion = Effect.fn("readPluginVersion")(function* (pluginPath: string) {
  const manifestPath = path.join(pluginPath, "plugin.json");
  const content = yield* readText(manifestPath).pipe(
    Effect.mapError(
      (cause) =>
        new LaneError({
          message: `${pluginPath}: expected plugin.json to provide a plugin version.`,
          cause,
        }),
    ),
  );
  const manifest = yield* Effect.try({
    try: () => JSON.parse(content) as { version?: unknown } | null,
    catch: (cause) => new LaneError({ message: errorMessage(cause), cause }),
  });
  if (typeof manifest?.version !== "string" || manifest.version.length === 0) {
    return yield* Effect.fail(
      new LaneError({
        message: `${manifestPath}: expected plugin manifest version to be a non-empty string.`,
      }),
    );
  }
  return manifest.version;
});
