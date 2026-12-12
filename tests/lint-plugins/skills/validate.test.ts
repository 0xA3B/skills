import { mkdir } from "node:fs/promises";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { validatePluginRepository } from "../../../src/lint-plugins/repository.ts";
import { validateSkills } from "../../../src/lint-plugins/skills/validate.ts";
import { runEffect } from "../../run-effect.ts";
import {
  allTargets,
  createTestContext,
  ruleIds,
  tempDir,
  writeValidPluginRepo,
} from "../test-utils.ts";

const allPluginTargets = allTargets();

describe("validateSkills", () => {
  // Skill names must be lowercase kebab-case matching the directory, so a dot-prefixed directory
  // is never a skill; agent-runtime scratch directories such as .claude/.cc-writes land there when
  // a shell runs inside skills/.
  it("ignores dot-prefixed directories under skills/", async () => {
    const repoRoot = await tempDir();
    await writeValidPluginRepo(repoRoot);
    const skillsPath = path.join(repoRoot, "plugins", "demo-plugin", "skills");
    await mkdir(path.join(skillsPath, ".claude", ".cc-writes"), { recursive: true });
    const context = createTestContext(repoRoot);

    const repository = await runEffect(validatePluginRepository(createTestContext(repoRoot)));
    await runEffect(
      validateSkills(context, skillsPath, allPluginTargets, repository.missingTargets),
    );

    expect(ruleIds(context)).toStrictEqual([]);
  });

  it("does not count a dot-prefixed directory as a skill for the non-empty check", async () => {
    const repoRoot = await tempDir();
    const skillsPath = path.join(repoRoot, "plugins", "demo-plugin", "skills");
    await mkdir(path.join(skillsPath, ".hidden"), { recursive: true });
    const context = createTestContext(repoRoot);

    const repository = await runEffect(validatePluginRepository(createTestContext(repoRoot)));
    await runEffect(
      validateSkills(context, skillsPath, allPluginTargets, repository.missingTargets),
    );

    expect(ruleIds(context)).toStrictEqual(["skills/non-empty"]);
  });
});
