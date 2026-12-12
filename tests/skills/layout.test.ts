import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

import { Effect, FileSystem } from "effect";
import { describe, expect, it } from "vitest";

import {
  listPluginSkills,
  listRepoLocalSkills,
  parseSkillLabel,
  resolveSkill,
  resolveSkillLabel,
  formatSkillLabel,
} from "../../src/skills/index.ts";
import { runEffect } from "../run-effect.ts";
import { tempDir } from "../temp-dir.ts";

async function writeSkill(skillPath: string): Promise<void> {
  await mkdir(skillPath, { recursive: true });
  await writeFile(path.join(skillPath, "SKILL.md"), "---\nname: skill\n---\n");
}

describe("resolveSkill", () => {
  it("accepts repo plugin skill paths", () => {
    const repoRoot = "/repo";

    expect(Effect.runSync(resolveSkill(repoRoot, "plugins/git/skills/commit"))).toMatchObject({
      kind: "plugin",
      repoRoot,
      pluginName: "git",
      skillName: "commit",
      pluginPath: path.join(repoRoot, "plugins", "git"),
    });
  });

  it("accepts repo-local skill paths", () => {
    const repoRoot = "/repo";

    expect(Effect.runSync(resolveSkill(repoRoot, ".agents/skills/add-skill"))).toMatchObject({
      kind: "repo-local",
      repoRoot,
      skillName: "add-skill",
      skillPath: path.join(repoRoot, ".agents", "skills", "add-skill"),
      fixturePath: path.join(repoRoot, ".agents", "skills", "add-skill", "evals", "triggers.yaml"),
    });
  });

  it.each([
    ".codex/skills/optimize-trigger",
    ".agents/skills/x/extra",
    "plugins/p/notskills/s",
    "plugins/p/skills/s/extra",
    ".agents/notskills/x",
  ])("rejects unsupported skill path %s", (argument) => {
    expect(() => Effect.runSync(resolveSkill("/repo", argument))).toThrow(
      "Expected a skill path like",
    );
  });
});

describe("skill labels", () => {
  it("parses a label back into its plugin and skill names", () => {
    expect(parseSkillLabel("git:commit")).toStrictEqual({
      pluginName: "git",
      skillName: "commit",
    });
    expect(parseSkillLabel("add-skill")).toStrictEqual({ skillName: "add-skill" });
  });

  it.each(["git:commit", "add-skill"])("resolves the skill %s names", (label) => {
    expect(formatSkillLabel(resolveSkillLabel("/repo", label))).toBe(label);
  });
});

describe("skill listing", () => {
  it("lists only non-dot directories that hold a SKILL.md, sorted by name", async () => {
    const repoRoot = await tempDir();
    const skillsRoot = path.join(repoRoot, "plugins", "demo", "skills");
    await writeSkill(path.join(skillsRoot, "zeta"));
    await writeSkill(path.join(skillsRoot, "alpha"));
    await writeSkill(path.join(skillsRoot, ".cc-writes"));
    await mkdir(path.join(skillsRoot, "no-skill-file"), { recursive: true });
    await writeFile(path.join(skillsRoot, "stray-file"), "not a skill");

    // APFS usually lists names in order. Force a reversed listing at the filesystem boundary.
    const listing = listPluginSkills(path.join(repoRoot, "plugins", "demo")).pipe(
      Effect.updateService(FileSystem.FileSystem, (fs) => ({
        ...fs,
        readDirectoryEntries: (dir) =>
          fs
            .readDirectoryEntries(dir)
            .pipe(
              Effect.map((entries) => entries.toSorted((a, b) => b.name.localeCompare(a.name))),
            ),
      })),
    );
    await expect(runEffect(listing)).resolves.toStrictEqual([
      { skillName: "alpha", skillPath: path.join(skillsRoot, "alpha") },
      { skillName: "zeta", skillPath: path.join(skillsRoot, "zeta") },
    ]);
  });

  it("applies the same rule to repo-local skills and resolves each one", async () => {
    const repoRoot = await tempDir();
    const skillsRoot = path.join(repoRoot, ".agents", "skills");
    await writeSkill(path.join(skillsRoot, "zeta-skill"));
    await writeSkill(path.join(skillsRoot, "alpha-skill"));
    await writeSkill(path.join(skillsRoot, ".scratch"));
    await mkdir(path.join(skillsRoot, "empty-dir"), { recursive: true });

    const skills = await runEffect(listRepoLocalSkills(repoRoot));

    expect(skills.map((skill) => formatSkillLabel(skill))).toStrictEqual([
      "alpha-skill",
      "zeta-skill",
    ]);
    expect(skills[0]).toMatchObject({
      kind: "repo-local",
      skillFilePath: path.join(skillsRoot, "alpha-skill", "SKILL.md"),
    });
  });

  it("lists no skills when the skills root is missing", async () => {
    const repoRoot = await tempDir();

    await expect(
      runEffect(listPluginSkills(path.join(repoRoot, "plugins", "demo"))),
    ).resolves.toStrictEqual([]);
    await expect(runEffect(listRepoLocalSkills(repoRoot))).resolves.toStrictEqual([]);
  });
});
