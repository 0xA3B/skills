import path from "node:path";

import * as NodeServices from "@effect/platform-node/NodeServices";
import { expect, layer } from "@effect/vitest";
import { Effect, FileSystem } from "effect";

import { resolveSkill, type Skill } from "../../../src/skills/index.ts";
import {
  type DeploymentOptions,
  stageDeployment,
} from "../../../src/trigger-evals/lanes/staging.ts";
import { createRuntimeResources } from "../../../src/trigger-evals/runtime.ts";
import { triggerFixtureYaml, writeRepoFixture, writeRepoLocalSkillFixture } from "../test-utils.ts";

function deploymentOptions(
  target: Skill,
  overrides: Partial<DeploymentOptions> = {},
): DeploymentOptions {
  return {
    target,
    plugins: [],
    repoLocalSkills: [],
    repoLocalSurface: ".agents",
    runtime: createRuntimeResources(),
    ...overrides,
  };
}

function stagedPluginSkill(deploymentPath: string, pluginName: string, skillName: string): string {
  return path.join(deploymentPath, "plugins", pluginName, "skills", skillName, "SKILL.md");
}

layer(NodeServices.layer)("stageDeployment", (it) => {
  it.effect(
    "labels every staged plugin skill and watches the target and implicit siblings",
    Effect.fn(function* () {
      const repoRoot = yield* Effect.promise(() =>
        writeRepoFixture({
          siblingSkills: [{ name: "sibling-skill" }, { name: "manual-skill", manualOnly: true }],
        }),
      );
      const target = yield* resolveSkill(repoRoot, "plugins/demo/skills/auto-skill");

      const deployment = yield* stageDeployment(deploymentOptions(target));

      expect([...deployment.stagedSkillLabels].sort()).toStrictEqual([
        "demo:auto-skill",
        "demo:manual-skill",
        "demo:sibling-skill",
      ]);
      expect(deployment.invocableSkills).toStrictEqual([
        { skillLabel: "demo:auto-skill", pluginName: "demo", skillName: "auto-skill" },
        { skillLabel: "demo:sibling-skill", pluginName: "demo", skillName: "sibling-skill" },
      ]);
    }),
  );

  it.effect(
    "watches a manual-only plugin target, as a forced run needs",
    Effect.fn(function* () {
      const fs = yield* FileSystem.FileSystem;
      const repoRoot = yield* Effect.promise(() =>
        writeRepoFixture({
          siblingSkills: [{ name: "manual-skill", manualOnly: true }],
        }),
      );
      const target = yield* resolveSkill(repoRoot, "plugins/demo/skills/auto-skill");
      yield* fs.writeFileString(
        target.skillFilePath,
        "---\nname: auto-skill\ndisable-model-invocation: true\n---\n",
      );

      const deployment = yield* stageDeployment(deploymentOptions(target));

      expect(deployment.invocableSkills.map((skill) => skill.skillLabel)).toStrictEqual([
        "demo:auto-skill",
      ]);
    }),
  );

  it.effect(
    "stages plugin skills byte-identical to the committed skills",
    Effect.fn(function* () {
      const fs = yield* FileSystem.FileSystem;
      const repoRoot = yield* Effect.promise(() => writeRepoFixture());
      const target = yield* resolveSkill(repoRoot, "plugins/demo/skills/auto-skill");

      const deployment = yield* stageDeployment(deploymentOptions(target));

      expect(
        yield* fs.readFileString(
          stagedPluginSkill(deployment.deploymentPath, "demo", "auto-skill"),
        ),
      ).toBe(yield* fs.readFileString(target.skillFilePath));
    }),
  );

  it.effect(
    "stages a plugin target's own plugin once even when the catalog lists it",
    Effect.fn(function* () {
      const repoRoot = yield* Effect.promise(() => writeRepoFixture({ marketplace: true }));
      const target = yield* resolveSkill(repoRoot, "plugins/demo/skills/auto-skill");

      const deployment = yield* stageDeployment(
        deploymentOptions(target, {
          plugins: [
            { pluginName: "demo", pluginPath: path.join(repoRoot, "plugins", "demo") },
            { pluginName: "other", pluginPath: path.join(repoRoot, "plugins", "other") },
          ],
        }),
      );

      expect(deployment.stagedPlugins.map((plugin) => plugin.pluginName)).toStrictEqual([
        "demo",
        "other",
      ]);
    }),
  );

  it.effect(
    "reads plugin versions from the portable manifest",
    Effect.fn(function* () {
      const repoRoot = yield* Effect.promise(() => writeRepoFixture({ portableVersion: "3.0.0" }));
      const target = yield* resolveSkill(repoRoot, "plugins/demo/skills/auto-skill");

      const deployment = yield* stageDeployment(deploymentOptions(target));

      expect(deployment.stagedPlugins).toStrictEqual([
        {
          pluginName: "demo",
          sourcePath: path.join(repoRoot, "plugins", "demo"),
          version: "3.0.0",
        },
      ]);
    }),
  );

  it.effect(
    "rejects a plugin that ships no portable manifest",
    Effect.fn(function* () {
      const fs = yield* FileSystem.FileSystem;
      const repoRoot = yield* Effect.promise(() => writeRepoFixture());
      const target = yield* resolveSkill(repoRoot, "plugins/demo/skills/auto-skill");
      yield* fs.remove(path.join(repoRoot, "plugins", "demo", "plugin.json"));

      expect((yield* Effect.flip(stageDeployment(deploymentOptions(target)))).message).toMatch(
        /expected plugin\.json to provide a plugin version/,
      );
    }),
  );

  it.effect.each([
    { label: "missing", manifest: { name: "demo" } },
    { label: "empty", manifest: { name: "demo", version: "" } },
    { label: "non-string", manifest: { name: "demo", version: 123 } },
  ])(
    "rejects a portable manifest whose version is $label",
    Effect.fn(function* ({ manifest }) {
      const fs = yield* FileSystem.FileSystem;
      const repoRoot = yield* Effect.promise(() => writeRepoFixture());
      const target = yield* resolveSkill(repoRoot, "plugins/demo/skills/auto-skill");
      yield* fs.writeFileString(
        path.join(repoRoot, "plugins", "demo", "plugin.json"),
        JSON.stringify(manifest),
      );

      expect((yield* Effect.flip(stageDeployment(deploymentOptions(target)))).message).toMatch(
        /expected plugin manifest version to be a non-empty string/,
      );
    }),
  );

  it.effect(
    "gives a repo-local target no exception for plugin skills and watches implicit siblings",
    Effect.fn(function* () {
      const pluginRepoRoot = yield* Effect.promise(() =>
        writeRepoFixture({
          siblingSkills: [{ name: "manual-skill", manualOnly: true }],
        }),
      );
      const repoRoot = yield* Effect.promise(() =>
        writeRepoLocalSkillFixture({
          siblingSkills: [{ name: "sibling-skill" }, { name: "manual-sibling", manualOnly: true }],
        }),
      );
      const target = yield* resolveSkill(repoRoot, ".agents/skills/auto-skill");
      const sibling = (name: string) => ({
        skillName: name,
        skillPath: path.join(repoRoot, ".agents", "skills", name),
      });

      const deployment = yield* stageDeployment(
        deploymentOptions(target, {
          plugins: [
            { pluginName: "demo", pluginPath: path.join(pluginRepoRoot, "plugins", "demo") },
          ],
          repoLocalSkills: [sibling("sibling-skill"), sibling("manual-sibling")],
        }),
      );

      expect([...deployment.stagedSkillLabels].sort()).toStrictEqual([
        "auto-skill",
        "demo:auto-skill",
        "demo:manual-skill",
        "manual-sibling",
        "sibling-skill",
      ]);
      expect(deployment.invocableSkills).toStrictEqual([
        { skillLabel: "demo:auto-skill", pluginName: "demo", skillName: "auto-skill" },
        { skillLabel: "auto-skill", skillName: "auto-skill" },
        { skillLabel: "sibling-skill", skillName: "sibling-skill" },
      ]);
    }),
  );

  it.effect(
    "watches a manual-only repo-local target, as a forced run needs",
    Effect.fn(function* () {
      const fs = yield* FileSystem.FileSystem;
      const repoRoot = yield* Effect.promise(() =>
        writeRepoLocalSkillFixture({
          siblingSkills: [{ name: "manual-sibling", manualOnly: true }],
        }),
      );
      const target = yield* resolveSkill(repoRoot, ".agents/skills/auto-skill");
      yield* fs.writeFileString(
        target.skillFilePath,
        "---\nname: auto-skill\ndisable-model-invocation: true\n---\n",
      );

      const deployment = yield* stageDeployment(
        deploymentOptions(target, {
          repoLocalSkills: [
            {
              skillName: "manual-sibling",
              skillPath: path.join(repoRoot, ".agents", "skills", "manual-sibling"),
            },
          ],
        }),
      );

      expect(deployment.invocableSkills.map((skill) => skill.skillLabel)).toStrictEqual([
        "auto-skill",
      ]);
    }),
  );

  it.effect(
    "stages repo-local skills byte-identical on the lane's surface",
    Effect.fn(function* () {
      const fs = yield* FileSystem.FileSystem;
      const repoRoot = yield* Effect.promise(() => writeRepoLocalSkillFixture());
      const target = yield* resolveSkill(repoRoot, ".agents/skills/auto-skill");

      const deployment = yield* stageDeployment(
        deploymentOptions(target, { repoLocalSurface: ".claude" }),
      );

      expect(
        yield* fs.readFileString(
          path.join(deployment.workspacePath, ".claude", "skills", "auto-skill", "SKILL.md"),
        ),
      ).toBe(yield* fs.readFileString(target.skillFilePath));
    }),
  );

  it.effect(
    "never stages repo-local skills for a plugin target",
    Effect.fn(function* () {
      const fs = yield* FileSystem.FileSystem;
      const repoRoot = yield* Effect.promise(() => writeRepoFixture());
      const localRepoRoot = yield* Effect.promise(() => writeRepoLocalSkillFixture());
      const target = yield* resolveSkill(repoRoot, "plugins/demo/skills/auto-skill");

      const deployment = yield* stageDeployment(
        deploymentOptions(target, {
          repoLocalSkills: [
            {
              skillName: "auto-skill",
              skillPath: path.join(localRepoRoot, ".agents", "skills", "auto-skill"),
            },
          ],
        }),
      );

      expect([...deployment.stagedSkillLabels]).toStrictEqual(["demo:auto-skill"]);
      expect(yield* fs.exists(path.join(deployment.workspacePath, ".agents"))).toBe(false);
    }),
  );

  it.effect(
    "reads every staged skill's applied skills from its trigger fixture",
    Effect.fn(function* () {
      const fs = yield* FileSystem.FileSystem;
      const pluginRepoRoot = yield* Effect.promise(() =>
        writeRepoFixture({
          siblingSkills: [{ name: "helper-skill" }, { name: "excluded-skill" }],
        }),
      );
      const pluginTarget = path.join(pluginRepoRoot, "plugins", "demo", "skills", "auto-skill");
      // The body names two siblings, but only the declared one is an applied skill: a body may name
      // a skill to exclude it.
      yield* fs.writeFileString(
        path.join(pluginTarget, "SKILL.md"),
        "---\nname: auto-skill\n---\nApply `helper-skill`. Not for `excluded-skill` requests.\n",
      );
      yield* fs.writeFileString(
        path.join(pluginTarget, "evals", "triggers.yaml"),
        `applies:\n  - demo:helper-skill\n${triggerFixtureYaml()}`,
      );
      const repoRoot = yield* Effect.promise(() =>
        writeRepoLocalSkillFixture({
          siblingSkills: [{ name: "sibling-skill" }],
        }),
      );
      const target = yield* resolveSkill(repoRoot, ".agents/skills/auto-skill");
      yield* fs.writeFileString(
        path.join(target.skillPath, "evals", "triggers.yaml"),
        `applies:\n  - sibling-skill\n${triggerFixtureYaml()}`,
      );

      const deployment = yield* stageDeployment(
        deploymentOptions(target, {
          plugins: [
            { pluginName: "demo", pluginPath: path.join(pluginRepoRoot, "plugins", "demo") },
          ],
          repoLocalSkills: [
            {
              skillName: "sibling-skill",
              skillPath: path.join(repoRoot, ".agents", "skills", "sibling-skill"),
            },
          ],
        }),
      );

      expect(deployment.skillDependencies.get("demo:auto-skill")).toStrictEqual(
        new Set(["demo:helper-skill"]),
      );
      expect(deployment.skillDependencies.get("auto-skill")).toStrictEqual(
        new Set(["sibling-skill"]),
      );
      // A skill without a fixture applies nothing.
      expect(deployment.skillDependencies.get("sibling-skill")).toBeUndefined();
    }),
  );

  it.effect(
    "tracks the workspace root on the runtime so a release removes it",
    Effect.fn(function* () {
      const fs = yield* FileSystem.FileSystem;
      const repoRoot = yield* Effect.promise(() => writeRepoFixture());
      const target = yield* resolveSkill(repoRoot, "plugins/demo/skills/auto-skill");
      const runtime = createRuntimeResources();

      const deployment = yield* Effect.scoped(
        stageDeployment(deploymentOptions(target, { runtime })),
      );
      expect(runtime.cleanupFailures).toStrictEqual([]);

      expect(yield* fs.exists(deployment.workspaceRoot)).toBe(false);
    }),
  );
});
