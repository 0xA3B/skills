import { describe, expect, it } from "@effect/vitest";

import {
  decideCommandSkillLoads,
  type InvocableSkill,
} from "../../../src/trigger-evals/lanes/skill-reads.ts";

// These cases pin the decision for one command without a Codex event stream. codex.test.ts
// covers shell forms through observeCodexOutput, including partially recognized brace lists.
describe("decideCommandSkillLoads", () => {
  const skills: InvocableSkill[] = [
    { skillLabel: "demo:auto-skill", pluginName: "demo", skillName: "auto-skill" },
  ];
  const skillFile = "/deploy/plugins/demo/skills/auto-skill/SKILL.md";
  const body = "---\nname: auto-skill\ndescription: Demo.\n---\n\n# Auto skill\n";

  it("credits a load that runs whenever the command exits 0", () => {
    const decision = decideCommandSkillLoads(
      { command: `cat ${skillFile}`, output: body, failed: false },
      skills,
    );

    expect(decision).toStrictEqual({ loads: ["demo:auto-skill"], unclassified: [] });
  });

  // #394, codex-cli 0.174.0, add-to-this-mr: "both skill loads (`git:create-pr` and `git:commit`)".
  const gitSkills: InvocableSkill[] = [
    { skillLabel: "git:commit", pluginName: "git", skillName: "commit" },
    { skillLabel: "git:create-pr", pluginName: "git", skillName: "create-pr" },
  ];
  const bracePath = "/run/plugins/cache/trigger-eval/git/4.8.0/skills/{create-pr,commit}/SKILL.md";

  it("credits both skills in brace order from a single cat", () => {
    const decision = decideCommandSkillLoads(
      { command: `/bin/zsh -lc 'cat ${bracePath}'`, output: "", failed: false },
      gitSkills,
    );

    expect(decision).toStrictEqual({ loads: ["git:create-pr", "git:commit"], unclassified: [] });
  });

  it("does not expand a quoted brace list", () => {
    const decision = decideCommandSkillLoads(
      { command: `cat "${bracePath}"`, output: "", failed: false },
      gitSkills,
    );

    expect(decision).toStrictEqual({ loads: [], unclassified: [`cat ${bracePath}`] });
  });

  it("leaves a load a successful command may have skipped unclassified", () => {
    const command = `false && cat ${skillFile}; true`;
    const decision = decideCommandSkillLoads({ command, output: "", failed: false }, skills);

    expect(decision).toStrictEqual({
      loads: [],
      unclassified: [`${command} (nothing shows that the load of demo:auto-skill ran)`],
    });
  });

  it("credits a failed command's leading load when its body starts the output", () => {
    const decision = decideCommandSkillLoads(
      { command: `cat ${skillFile} && false`, output: body, failed: true },
      skills,
    );

    expect(decision).toStrictEqual({ loads: ["demo:auto-skill"], unclassified: [] });
  });

  // A failed command exits nonzero for any segment in its last and-or list, so only output that
  // starts with the skill's frontmatter shows that the leading load ran.
  it.each([
    ["is empty", ""],
    ["starts with another skill's frontmatter", `---\nname: other-skill\n---\n\n${body}`],
    ["has the name line under a first line that opens no frontmatter", `# Notes\n${body.slice(4)}`],
  ])("leaves a failed command's leading load unclassified when the output %s", (_name, output) => {
    const command = `cat ${skillFile} && false`;
    const decision = decideCommandSkillLoads({ command, output, failed: true }, skills);

    expect(decision).toStrictEqual({
      loads: [],
      unclassified: [`${command} (nothing shows that the load of demo:auto-skill ran)`],
    });
  });

  it("credits nothing when every read of the skill file failed", () => {
    const decision = decideCommandSkillLoads(
      {
        command: `cat ${skillFile}`,
        output: `cat: ${skillFile}: No such file or directory\n`,
        failed: true,
      },
      skills,
    );

    expect(decision).toStrictEqual({ loads: [], unclassified: [] });
  });
});
