import { describe, expect, it } from "@effect/vitest";

import {
  decideCommandSkillLoads,
  type InvocableSkill,
} from "../../../src/trigger-evals/lanes/skill-reads.ts";

// The shell forms themselves are covered through observeCodexOutput in codex.test.ts; these cases
// pin the decision the classifier returns for one command, without a Codex event stream.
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
