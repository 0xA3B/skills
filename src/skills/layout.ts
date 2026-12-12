import path from "node:path";

import { Data, Effect, FileSystem } from "effect";

type SkillBase = {
  repoRoot: string;
  skillName: string;
  skillPath: string;
  skillFilePath: string;
  metadataPath: string;
  fixturePath: string;
};

export type PluginSkill = SkillBase & {
  kind: "plugin";
  pluginName: string;
  pluginPath: string;
};

export type RepoLocalSkill = SkillBase & {
  kind: "repo-local";
};

// A skill identified by its place in this repository's two layouts: a plugin skill under
// plugins/<plugin>/skills/<skill>, or a repo-local skill under .agents/skills/<skill>.
export type Skill = PluginSkill | RepoLocalSkill;

// One skill directory found by listing: a direct child of a skills root that holds a SKILL.md.
export type SkillDirectory = {
  skillName: string;
  skillPath: string;
};

class SkillPathError extends Data.TaggedError("SkillPathError")<{ message: string }> {}

// Resolve a path without reading the file system. An unsupported layout is a CLI input error.
export const resolveSkill = Effect.fnUntraced(function* (repoRoot: string, argument: string) {
  const skillPath = path.resolve(repoRoot, argument);
  const parts = path.relative(repoRoot, skillPath).split(path.sep);
  const [root, plugin, directory, skill] = parts;
  if (parts.length === 3 && root === ".agents" && plugin === "skills" && directory) {
    return skillAt(repoRoot, { skillName: directory });
  }
  if (parts.length === 4 && root === "plugins" && plugin && directory === "skills" && skill) {
    return skillAt(repoRoot, { pluginName: plugin, skillName: skill });
  }
  return yield* new SkillPathError({
    message: `Expected a skill path like plugins/<plugin>/skills/<skill> or .agents/skills/<skill>; received ${argument}.`,
  });
});

function skillAt(repoRoot: string, { pluginName, skillName }: SkillLabel): Skill {
  if (pluginName === undefined) {
    return {
      kind: "repo-local",
      repoRoot,
      skillName,
      ...skillFiles(path.resolve(repoRoot, ".agents", "skills", skillName)),
    };
  }
  const pluginPath = path.join(repoRoot, "plugins", pluginName);
  return {
    kind: "plugin",
    repoRoot,
    pluginName,
    pluginPath,
    skillName,
    ...skillFiles(path.resolve(pluginPath, "skills", skillName)),
  };
}

function skillFiles(
  skillPath: string,
): Pick<SkillBase, "skillPath" | "skillFilePath" | "metadataPath" | "fixturePath"> {
  return {
    skillPath,
    skillFilePath: path.join(skillPath, "SKILL.md"),
    metadataPath: path.join(skillPath, "agents", "openai.yaml"),
    fixturePath: triggerFixturePath(skillPath),
  };
}

// Where a skill directory keeps its trigger fixture, whether or not it ships one. For a caller
// that holds a skill directory instead of a resolved Skill, which carries fixturePath.
export function triggerFixturePath(skillPath: string): string {
  return path.join(skillPath, "evals", "triggers.yaml");
}

// The label agents and fixtures use for a skill: <plugin>:<skill> for a plugin skill, the bare
// skill name for a repo-local skill.
export function formatSkillLabel(skill: Skill): string {
  return skill.kind === "plugin" ? `${skill.pluginName}:${skill.skillName}` : skill.skillName;
}

export type SkillLabel = {
  pluginName?: string;
  skillName: string;
};

// The inverse of formatSkillLabel for a label already checked against the label syntax: one colon
// separates a plugin skill's plugin and skill names; a bare name is a repo-local skill.
export function parseSkillLabel(label: string): SkillLabel {
  const separator = label.indexOf(":");
  if (separator === -1) {
    return { skillName: label };
  }
  return { pluginName: label.slice(0, separator), skillName: label.slice(separator + 1) };
}

// Only use labels already checked against the fixture syntax. No disk access is required.
export function resolveSkillLabel(repoRoot: string, label: string): Skill {
  return skillAt(repoRoot, parseSkillLabel(label));
}

// Every skill a plugin directory ships, sorted by name.
export function listPluginSkills(pluginPath: string) {
  return listSkillDirectories(path.join(pluginPath, "skills"));
}

// Every repo-local skill in the checkout, sorted by name.
export const listRepoLocalSkills = Effect.fn("listRepoLocalSkills")(function* (repoRoot: string) {
  const directories = yield* listSkillDirectories(path.join(repoRoot, ".agents", "skills"));
  return directories.map(({ skillName, skillPath }): RepoLocalSkill => ({
    kind: "repo-local",
    repoRoot,
    skillName,
    ...skillFiles(skillPath),
  }));
});

// Only direct, non-dot directories holding SKILL.md count. A missing root lists no skills.
const listSkillDirectories = Effect.fn("listSkillDirectories")(function* (root: string) {
  const fs = yield* FileSystem.FileSystem;
  const entries = yield* fs.readDirectoryEntries(root).pipe(Effect.orElseSucceed(() => []));
  const skills: SkillDirectory[] = [];
  for (const { name, type } of entries) {
    if (type !== "Directory" || name.startsWith(".")) continue;
    const skillPath = path.join(root, name);
    if (yield* Effect.isSuccess(fs.stat(path.join(skillPath, "SKILL.md")))) {
      skills.push({ skillName: name, skillPath });
    }
  }
  return skills.sort((a, b) =>
    a.skillName < b.skillName ? -1 : a.skillName > b.skillName ? 1 : 0,
  );
});
