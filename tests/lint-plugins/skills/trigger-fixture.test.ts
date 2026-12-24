import { readFile } from "node:fs/promises";
import path from "node:path";

import { describe, expect, it } from "vitest";

import type { ValidationContext } from "../../../src/lint-plugins/diagnostics.ts";
import { validatePluginRepository } from "../../../src/lint-plugins/repository.ts";
import { validateTriggerFixture } from "../../../src/lint-plugins/skills/trigger-fixture.ts";
import type { PluginTargets } from "../../../src/lint-plugins/targets.ts";
import { runEffect } from "../../run-effect.ts";
import {
  allTargets,
  createTestContext,
  diagnosticByRule,
  diagnosticPointers,
  onlyTargets,
  ruleIds,
  tempDir,
  writeText,
  writeValidPluginRepo,
  writePlugin,
  writeSkill,
} from "../test-utils.ts";

// Fixture checks consume the same resolved target facts as the full lint run. Keep repository
// diagnostics separate so each fixture test asserts only its own rule's output.
async function lintFixture(
  context: ValidationContext,
  skillPath: string,
  targets: PluginTargets,
): Promise<void> {
  const repository = await runEffect(validatePluginRepository(createTestContext(context.repoRoot)));
  const content = await readFile(path.join(skillPath, "SKILL.md"), "utf8");
  await runEffect(
    validateTriggerFixture(context, skillPath, content, targets, repository.missingTargets),
  );
}

const everyTarget = allTargets();
const HELLO_SKILL = "plugins/demo-plugin/skills/hello";

function fixtureWithSkip(extraSkipKeys: string): string {
  return `version: 1
cases:
  - id: invoke-case
    prompt: Do the thing.
    expect: invoke
  - id: skip-case
    prompt: Do something else.
    expect: skip
${extraSkipKeys}`;
}

function fixtureWithInvokeOr(...labels: string[]): string {
  return `version: 1
cases:
  - id: invoke-case
    prompt: Do the thing and the other thing.
    expect: invoke
    invoke-or:
${labels.map((label) => `      - ${label}`).join("\n")}
  - id: skip-case
    prompt: Do something else.
    expect: skip
`;
}

describe("validateTriggerFixture", () => {
  it("accepts a skill without a trigger fixture", async () => {
    const repoRoot = await tempDir();
    await writeValidPluginRepo(repoRoot);
    const context = createTestContext(repoRoot);

    await lintFixture(context, path.join(repoRoot, HELLO_SKILL), everyTarget);

    expect(ruleIds(context)).toStrictEqual([]);
  });

  // Spec: "The linter calls the same parse, maps each finding to trigger-fixture/schema".
  it("maps every loader finding to trigger-fixture/schema with a JSON pointer", async () => {
    const repoRoot = await tempDir();
    await writeValidPluginRepo(repoRoot);
    const fixturePath = await writeText(
      repoRoot,
      `${HELLO_SKILL}/evals/triggers.yaml`,
      `version: 1
cases:
  - id: invoke-case
    prompt: Do the thing.
    expect: invoke
    invoke-instead: demo-plugin:auto
  - id: skip-case
    prompt: Do something else.
    expect: skip
    workspace:
      seed: Bad Seed
`,
    );
    const context = createTestContext(repoRoot);

    await lintFixture(context, path.join(repoRoot, HELLO_SKILL), everyTarget);

    expect(context.diagnostics).toStrictEqual([
      {
        filePath: fixturePath,
        message: "expected cases[0].invoke-instead only on expect: skip cases.",
        pointer: "/cases/0/invoke-instead",
        ruleId: "trigger-fixture/schema",
      },
      {
        filePath: fixturePath,
        message: "expected cases[1].workspace.seed to be a kebab-case seed name.",
        pointer: "/cases/1/workspace/seed",
        ruleId: "trigger-fixture/schema",
      },
    ]);
  });

  it("escapes file-map keys in JSON pointers", async () => {
    const repoRoot = await tempDir();
    await writeValidPluginRepo(repoRoot);
    await writeText(
      repoRoot,
      `${HELLO_SKILL}/evals/triggers.yaml`,
      `version: 1
cases:
  - id: invoke-case
    prompt: Do the thing.
    expect: invoke
    workspace_files:
      'src/a~b"c.ts': 3
  - id: skip-case
    prompt: Do something else.
    expect: skip
`,
    );
    const context = createTestContext(repoRoot);

    await lintFixture(context, path.join(repoRoot, HELLO_SKILL), everyTarget);

    expect(diagnosticPointers(context, "trigger-fixture/schema")).toStrictEqual([
      '/cases/0/workspace_files/src~1a~0b"c.ts',
    ]);
  });

  it("reports invalid YAML as one schema diagnostic", async () => {
    const repoRoot = await tempDir();
    await writeValidPluginRepo(repoRoot);
    await writeText(repoRoot, `${HELLO_SKILL}/evals/triggers.yaml`, "cases: [\n");
    const context = createTestContext(repoRoot);

    await lintFixture(context, path.join(repoRoot, HELLO_SKILL), everyTarget);

    expect(ruleIds(context)).toStrictEqual(["trigger-fixture/schema"]);
    const diagnostic = diagnosticByRule(context, "trigger-fixture/schema");
    expect(diagnostic?.message).toMatch(/^invalid YAML: /);
    // A finding at the fixture root names no value, so it carries no pointer.
    expect(diagnostic).not.toHaveProperty("pointer");
  });

  // Spec: "alternate exists and is implicitly invokable (not manual-only); alternate kind equals
  // fixture kind; alternate's plugin ships on every plugin target the fixture's plugin ships on".
  it("accepts an implicitly invokable same-kind alternate that ships on the fixture's targets", async () => {
    const repoRoot = await tempDir();
    await writeValidPluginRepo(repoRoot);
    await writeSkill(repoRoot, { pluginName: "demo-plugin", name: "auto", implicit: true });
    await writeText(
      repoRoot,
      `${HELLO_SKILL}/evals/triggers.yaml`,
      fixtureWithSkip("    invoke-instead: demo-plugin:auto\n"),
    );
    const context = createTestContext(repoRoot);

    await lintFixture(context, path.join(repoRoot, HELLO_SKILL), everyTarget);

    expect(ruleIds(context)).toStrictEqual([]);
  });

  // A compound case's listed skills get the same cross-reference checks as an alternate.
  it("accepts an invoke-or that names an implicitly invokable same-kind skill", async () => {
    const repoRoot = await tempDir();
    await writeValidPluginRepo(repoRoot);
    await writeSkill(repoRoot, { pluginName: "demo-plugin", name: "auto", implicit: true });
    await writeText(
      repoRoot,
      `${HELLO_SKILL}/evals/triggers.yaml`,
      fixtureWithInvokeOr("demo-plugin:auto"),
    );
    const context = createTestContext(repoRoot);

    await lintFixture(context, path.join(repoRoot, HELLO_SKILL), everyTarget);

    expect(ruleIds(context)).toStrictEqual([]);
  });

  it("checks every invoke-or entry and points at the one that does not exist", async () => {
    const repoRoot = await tempDir();
    await writeValidPluginRepo(repoRoot);
    await writeSkill(repoRoot, { pluginName: "demo-plugin", name: "auto", implicit: true });
    const fixturePath = await writeText(
      repoRoot,
      `${HELLO_SKILL}/evals/triggers.yaml`,
      fixtureWithInvokeOr("demo-plugin:auto", "demo-plugin:nope"),
    );
    const context = createTestContext(repoRoot);

    await lintFixture(context, path.join(repoRoot, HELLO_SKILL), everyTarget);

    expect(context.diagnostics).toStrictEqual([
      {
        filePath: fixturePath,
        message:
          'invoke-or names "demo-plugin:nope", but plugins/demo-plugin/skills/nope has no SKILL.md.',
        pointer: "/cases/0/invoke-or/1",
        ruleId: "trigger-fixture/alternate-missing",
      },
    ]);
  });

  it("reports an invoke-or entry that names the fixture's own skill", async () => {
    const repoRoot = await tempDir();
    await writeValidPluginRepo(repoRoot);
    await writeSkill(repoRoot, { pluginName: "demo-plugin", name: "auto", implicit: true });
    await writeText(
      repoRoot,
      "plugins/demo-plugin/skills/auto/evals/triggers.yaml",
      fixtureWithInvokeOr("demo-plugin:auto"),
    );
    const context = createTestContext(repoRoot);

    await lintFixture(context, path.join(repoRoot, "plugins/demo-plugin/skills/auto"), everyTarget);

    expect(ruleIds(context)).toStrictEqual(["trigger-fixture/alternate-self"]);
    expect(diagnosticByRule(context, "trigger-fixture/alternate-self")?.message).toBe(
      'invoke-or names "demo-plugin:auto", the fixture\'s own skill, which every invoke case already accepts.',
    );
  });

  it("reports an alternate that names the fixture's own skill", async () => {
    const repoRoot = await tempDir();
    await writeValidPluginRepo(repoRoot);
    await writeSkill(repoRoot, { pluginName: "demo-plugin", name: "auto", implicit: true });
    await writeText(
      repoRoot,
      "plugins/demo-plugin/skills/auto/evals/triggers.yaml",
      fixtureWithSkip("    invoke-instead: demo-plugin:auto\n"),
    );
    const context = createTestContext(repoRoot);

    await lintFixture(context, path.join(repoRoot, "plugins/demo-plugin/skills/auto"), everyTarget);

    expect(ruleIds(context)).toStrictEqual(["trigger-fixture/alternate-self"]);
    expect(diagnosticByRule(context, "trigger-fixture/alternate-self")?.message).toBe(
      'invoke-instead names "demo-plugin:auto", the fixture\'s own skill, which can never fire on a skip case.',
    );
  });

  it("reports an alternate that does not exist", async () => {
    const repoRoot = await tempDir();
    await writeValidPluginRepo(repoRoot);
    const fixturePath = await writeText(
      repoRoot,
      `${HELLO_SKILL}/evals/triggers.yaml`,
      fixtureWithSkip("    invoke-instead: demo-plugin:nope\n"),
    );
    const context = createTestContext(repoRoot);

    await lintFixture(context, path.join(repoRoot, HELLO_SKILL), everyTarget);

    expect(context.diagnostics).toStrictEqual([
      {
        filePath: fixturePath,
        message:
          'invoke-instead names "demo-plugin:nope", but plugins/demo-plugin/skills/nope has no SKILL.md.',
        pointer: "/cases/1/invoke-instead",
        ruleId: "trigger-fixture/alternate-missing",
      },
    ]);
  });

  it("reports a manual-only alternate", async () => {
    const repoRoot = await tempDir();
    await writeValidPluginRepo(repoRoot);
    await writeSkill(repoRoot, { pluginName: "demo-plugin", name: "auto", implicit: true });
    await writeText(
      repoRoot,
      "plugins/demo-plugin/skills/auto/evals/triggers.yaml",
      fixtureWithSkip("    invoke-instead: demo-plugin:hello\n"),
    );
    const context = createTestContext(repoRoot);

    await lintFixture(context, path.join(repoRoot, "plugins/demo-plugin/skills/auto"), everyTarget);

    expect(ruleIds(context)).toStrictEqual(["trigger-fixture/alternate-manual-only"]);
    expect(diagnosticByRule(context, "trigger-fixture/alternate-manual-only")?.message).toBe(
      'invoke-instead names "demo-plugin:hello", which is manual-only and can never be an implicit route.',
    );
  });

  it("leaves an alternate with unparsable frontmatter to that skill's own diagnostics", async () => {
    const repoRoot = await tempDir();
    await writeValidPluginRepo(repoRoot);
    await writeText(
      repoRoot,
      "plugins/demo-plugin/skills/auto/SKILL.md",
      "---\ndescription: [unclosed\n---\n\n# Auto\n",
    );
    await writeText(
      repoRoot,
      `${HELLO_SKILL}/evals/triggers.yaml`,
      fixtureWithSkip("    invoke-instead: demo-plugin:auto\n"),
    );
    const context = createTestContext(repoRoot);

    await lintFixture(context, path.join(repoRoot, HELLO_SKILL), everyTarget);

    expect(ruleIds(context)).toStrictEqual([]);
  });

  it("reports a cross-kind alternate in either direction", async () => {
    const repoRoot = await tempDir();
    await writeValidPluginRepo(repoRoot);
    await writeSkill(repoRoot, { pluginName: "demo-plugin", name: "auto", implicit: true });
    await writeSkill(repoRoot, { name: "local-skill", implicit: true });
    await writeText(
      repoRoot,
      `${HELLO_SKILL}/evals/triggers.yaml`,
      fixtureWithSkip("    invoke-instead: local-skill\n"),
    );
    await writeText(
      repoRoot,
      ".agents/skills/local-skill/evals/triggers.yaml",
      fixtureWithSkip("    invoke-instead: demo-plugin:auto\n"),
    );
    const context = createTestContext(repoRoot);

    await lintFixture(context, path.join(repoRoot, HELLO_SKILL), everyTarget);
    await lintFixture(context, path.join(repoRoot, ".agents/skills/local-skill"), everyTarget);

    expect(ruleIds(context)).toStrictEqual([
      "trigger-fixture/alternate-kind",
      "trigger-fixture/alternate-kind",
    ]);
    expect(context.diagnostics.map((diagnostic) => diagnostic.message)).toStrictEqual([
      'invoke-instead names "local-skill", but a plugin fixture must name a plugin skill as <plugin>:<skill>.',
      'invoke-instead names "demo-plugin:auto", but a repo-local fixture must name a repo-local skill by its bare name.',
    ]);
  });

  it("reports an alternate whose plugin does not ship on every target of the fixture's plugin", async () => {
    const repoRoot = await tempDir();
    await writeValidPluginRepo(repoRoot);
    await writePlugin(repoRoot, {
      name: "codex-only",
      targets: onlyTargets("codex"),
      skillName: "auto",
      implicit: true,
    });
    await writeText(
      repoRoot,
      `${HELLO_SKILL}/evals/triggers.yaml`,
      fixtureWithSkip("    invoke-instead: codex-only:auto\n"),
    );
    const context = createTestContext(repoRoot);

    await lintFixture(context, path.join(repoRoot, HELLO_SKILL), everyTarget);

    expect(ruleIds(context)).toStrictEqual(["trigger-fixture/alternate-target"]);
    expect(diagnosticByRule(context, "trigger-fixture/alternate-target")?.message).toBe(
      'invoke-instead names "codex-only:auto", but plugin "codex-only" does not ship on claude, where this fixture also runs.',
    );
  });

  it("reports an alternate whose plugin ships no Codex extension when the fixture runs on Codex", async () => {
    const repoRoot = await tempDir();
    await writeValidPluginRepo(repoRoot);
    await writePlugin(repoRoot, {
      name: "claude-only",
      targets: onlyTargets("claude"),
      skillName: "auto",
      implicit: true,
    });
    await writeText(
      repoRoot,
      `${HELLO_SKILL}/evals/triggers.yaml`,
      fixtureWithSkip("    invoke-instead: claude-only:auto\n"),
    );
    const context = createTestContext(repoRoot);

    await lintFixture(context, path.join(repoRoot, HELLO_SKILL), everyTarget);

    expect(ruleIds(context)).toStrictEqual(["trigger-fixture/alternate-target"]);
    expect(diagnosticByRule(context, "trigger-fixture/alternate-target")?.message).toBe(
      'invoke-instead names "claude-only:auto", but plugin "claude-only" does not ship on codex, where this fixture also runs.',
    );
  });

  // Antigravity has no eval lane yet, so routing assertions only check targets with an eval lane.
  it("ignores a missing non-eval-lane target (Antigravity) on routing assertions", async () => {
    const repoRoot = await tempDir();
    await writeValidPluginRepo(repoRoot);
    await writePlugin(repoRoot, {
      name: "no-antigravity",
      targets: allTargets({ antigravity: false }),
      skillName: "auto",
      implicit: true,
    });
    await writeText(
      repoRoot,
      `${HELLO_SKILL}/evals/triggers.yaml`,
      fixtureWithSkip("    invoke-instead: no-antigravity:auto\n"),
    );
    const context = createTestContext(repoRoot);

    await lintFixture(context, path.join(repoRoot, HELLO_SKILL), everyTarget);

    expect(ruleIds(context)).toStrictEqual([]);
  });

  it("checks only the targets the fixture's own plugin ships on", async () => {
    const repoRoot = await tempDir();
    await writeValidPluginRepo(repoRoot, {
      targets: onlyTargets("codex"),
    });
    await writePlugin(repoRoot, {
      name: "codex-only",
      targets: onlyTargets("codex"),
      skillName: "auto",
      implicit: true,
    });
    await writeText(
      repoRoot,
      `${HELLO_SKILL}/evals/triggers.yaml`,
      fixtureWithSkip("    invoke-instead: codex-only:auto\n"),
    );
    const context = createTestContext(repoRoot);

    await lintFixture(context, path.join(repoRoot, HELLO_SKILL), onlyTargets("codex"));

    expect(ruleIds(context)).toStrictEqual([]);
  });

  it("accepts a repo-local alternate by bare name", async () => {
    const repoRoot = await tempDir();
    await writeSkill(repoRoot, { name: "local-skill", implicit: true });
    await writeSkill(repoRoot, { name: "other-skill", implicit: true });
    await writeText(
      repoRoot,
      ".agents/skills/local-skill/evals/triggers.yaml",
      fixtureWithSkip("    invoke-instead: other-skill\n"),
    );
    const context = createTestContext(repoRoot);

    await lintFixture(context, path.join(repoRoot, ".agents/skills/local-skill"), everyTarget);

    expect(ruleIds(context)).toStrictEqual([]);
  });

  // allow-read names the skill a prompt is about. A repo-local fixture may name a plugin skill,
  // because the marketplace plugins are staged beside it.
  describe("allow-read", () => {
    const allowing = (label: string) => fixtureWithSkip(`    allow-read:\n      - ${label}\n`);

    it("accepts a plugin skill named by a repo-local fixture", async () => {
      const repoRoot = await tempDir();
      await writeValidPluginRepo(repoRoot);
      await writeSkill(repoRoot, { pluginName: "demo-plugin", name: "auto", implicit: true });
      await writeSkill(repoRoot, { name: "local-skill", implicit: true });
      await writeText(
        repoRoot,
        ".agents/skills/local-skill/evals/triggers.yaml",
        allowing("demo-plugin:auto"),
      );
      const context = createTestContext(repoRoot);

      await lintFixture(context, path.join(repoRoot, ".agents/skills/local-skill"), everyTarget);

      expect(ruleIds(context)).toStrictEqual([]);
    });

    it.each([
      [
        "demo-plugin:hello",
        "allow-read-self",
        "the fixture's own skill, whose load every case must see.",
      ],
      [
        "demo-plugin:nope",
        "allow-read-missing",
        "but plugins/demo-plugin/skills/nope has no SKILL.md.",
      ],
      [
        "demo-plugin:manual",
        "allow-read-manual-only",
        "which is manual-only, so its read never counts as an invocation.",
      ],
      [
        "local-skill",
        "allow-read-kind",
        "but a plugin fixture must name a plugin skill as <plugin>:<skill>.",
      ],
    ])("rejects %s", async (label, rule, reason) => {
      const repoRoot = await tempDir();
      await writeValidPluginRepo(repoRoot);
      await writeSkill(repoRoot, { pluginName: "demo-plugin", name: "manual" });
      await writeSkill(repoRoot, { name: "local-skill", implicit: true });
      const fixturePath = await writeText(
        repoRoot,
        `${HELLO_SKILL}/evals/triggers.yaml`,
        allowing(label),
      );
      const context = createTestContext(repoRoot);

      await lintFixture(context, path.join(repoRoot, HELLO_SKILL), everyTarget);

      expect(context.diagnostics).toStrictEqual([
        {
          filePath: fixturePath,
          message: `allow-read names "${label}", ${reason}`,
          pointer: "/cases/1/allow-read/0",
          ruleId: `trigger-fixture/${rule}`,
        },
      ]);
    });
  });

  // An applied skill is one the fixture's skill loads inside its own workflow: it must exist, be
  // model-invocable (no agent can load a manual-only skill on its own), and be named in the body
  // whose workflow applies it.
  describe("applies", () => {
    const HELLO_BODY_PATH = `${HELLO_SKILL}/SKILL.md`;
    const helloBody = (body: string) =>
      `---\nname: hello\ndescription: Use when a test needs a valid skill fixture.\n---\n\n${body}\n`;
    const fixtureApplying = (...labels: string[]) =>
      `applies:\n${labels.map((label) => `  - ${label}\n`).join("")}${fixtureWithSkip("")}`;

    it("accepts model-invocable skills the body names by bare same-plugin name or by label", async () => {
      const repoRoot = await tempDir();
      await writeValidPluginRepo(repoRoot);
      await writeSkill(repoRoot, { pluginName: "demo-plugin", name: "auto", implicit: true });
      await writePlugin(repoRoot, { name: "writing", skillName: "style", implicit: true });
      await writeText(
        repoRoot,
        HELLO_BODY_PATH,
        helloBody("Apply `auto` first, then apply `writing:style` to the summary."),
      );
      await writeText(
        repoRoot,
        `${HELLO_SKILL}/evals/triggers.yaml`,
        fixtureApplying("demo-plugin:auto", "writing:style"),
      );
      const context = createTestContext(repoRoot);

      await lintFixture(context, path.join(repoRoot, HELLO_SKILL), everyTarget);

      expect(ruleIds(context)).toStrictEqual([]);
    });

    it.each([
      [
        "the fixture's own skill",
        "demo-plugin:hello",
        "Apply `demo-plugin:hello`.",
        "trigger-fixture/applies-self",
        'applies names "demo-plugin:hello", the fixture\'s own skill.',
      ],
      [
        "a skill that does not exist",
        "demo-plugin:nope",
        "Apply `nope`.",
        "trigger-fixture/applies-missing",
        'applies names "demo-plugin:nope", but plugins/demo-plugin/skills/nope has no SKILL.md.',
      ],
      [
        "a manual-only skill",
        "demo-plugin:manual",
        "Apply `manual`.",
        "trigger-fixture/applies-manual-only",
        'applies names "demo-plugin:manual", which is manual-only, so no agent can load it inside a workflow.',
      ],
      [
        "a repo-local skill from a plugin fixture",
        "local-skill",
        "Apply `local-skill`.",
        "trigger-fixture/applies-kind",
        'applies names "local-skill", but a plugin fixture must name a plugin skill as <plugin>:<skill>.',
      ],
      [
        "a skill the body never names",
        "demo-plugin:auto",
        "Use the automatic workflow.",
        "trigger-fixture/applies-unnamed",
        'applies names "demo-plugin:auto", but SKILL.md never names it as `demo-plugin:auto`, `$demo-plugin:auto`, or `auto`.',
      ],
      [
        "another plugin's skill the body names only by its bare name",
        "writing:style",
        "Apply `style`.",
        "trigger-fixture/applies-unnamed",
        'applies names "writing:style", but SKILL.md never names it as `writing:style` or `$writing:style`.',
      ],
      [
        "a skill whose plugin does not ship on Claude Code",
        "no-claude:auto",
        "Apply `no-claude:auto`.",
        "trigger-fixture/applies-target",
        'applies names "no-claude:auto", but plugin "no-claude" does not ship on claude, where this skill\'s workflow also runs.',
      ],
      [
        "a skill whose plugin does not ship on Codex",
        "no-codex:auto",
        "Apply `no-codex:auto`.",
        "trigger-fixture/applies-target",
        'applies names "no-codex:auto", but plugin "no-codex" does not ship on codex, where this skill\'s workflow also runs.',
      ],
      [
        "applied plugin omitting Antigravity",
        "no-antigravity:auto",
        "Apply `no-antigravity:auto`.",
        "trigger-fixture/applies-target",
        'applies names "no-antigravity:auto", but plugin "no-antigravity" does not ship on antigravity, where this skill\'s workflow also runs.',
      ],
    ])("reports %s", async (_label, applied, body, ruleId, message) => {
      const repoRoot = await tempDir();
      await writeValidPluginRepo(repoRoot);
      await writePlugin(repoRoot, { name: "writing", skillName: "style", implicit: true });
      await writePlugin(repoRoot, {
        name: "no-claude",
        targets: allTargets({ claude: false }),
        skillName: "auto",
        implicit: true,
      });
      await writePlugin(repoRoot, {
        name: "no-codex",
        targets: allTargets({ codex: false }),
        skillName: "auto",
        implicit: true,
      });
      await writePlugin(repoRoot, {
        name: "no-antigravity",
        targets: allTargets({ antigravity: false }),
        skillName: "auto",
        implicit: true,
      });
      await writeSkill(repoRoot, { pluginName: "demo-plugin", name: "auto", implicit: true });
      await writeSkill(repoRoot, { pluginName: "demo-plugin", name: "manual" });
      await writeSkill(repoRoot, { name: "local-skill", implicit: true });
      await writeText(repoRoot, HELLO_BODY_PATH, helloBody(body));
      const fixturePath = await writeText(
        repoRoot,
        `${HELLO_SKILL}/evals/triggers.yaml`,
        fixtureApplying(applied),
      );
      const context = createTestContext(repoRoot);

      await lintFixture(context, path.join(repoRoot, HELLO_SKILL), everyTarget);

      expect(context.diagnostics).toStrictEqual([
        { filePath: fixturePath, message, pointer: "/applies/0", ruleId },
      ]);
    });

    it("accepts a plugin skill applied by a repo-local fixture through its label", async () => {
      const repoRoot = await tempDir();
      await writeValidPluginRepo(repoRoot);
      await writeSkill(repoRoot, { pluginName: "demo-plugin", name: "auto", implicit: true });
      await writeSkill(repoRoot, {
        name: "local-skill",
        implicit: true,
        skillMarkdown:
          "---\nname: local-skill\ndescription: Use when a test needs a valid skill fixture.\n---\n\nApply `demo-plugin:auto`.\n",
      });
      await writeText(
        repoRoot,
        ".agents/skills/local-skill/evals/triggers.yaml",
        fixtureApplying("demo-plugin:auto"),
      );
      const context = createTestContext(repoRoot);

      await lintFixture(context, path.join(repoRoot, ".agents/skills/local-skill"), everyTarget);

      expect(ruleIds(context)).toStrictEqual([]);
    });
  });

  // Spec: "then runs the cross-reference rules (alternate checks, seed directory exists)".
  it("reports a workspace seed that has no directory under evals/seeds", async () => {
    const repoRoot = await tempDir();
    await writeValidPluginRepo(repoRoot);
    await writeText(
      repoRoot,
      `${HELLO_SKILL}/evals/triggers.yaml`,
      `version: 1
workspace:
  seed: node-service
cases:
  - id: invoke-case
    prompt: Do the thing.
    expect: invoke
  - id: skip-case
    prompt: Do something else.
    expect: skip
    workspace:
      seed: other-seed
`,
    );
    await writeText(repoRoot, "evals/seeds/node-service/package.json", "{}\n");
    const context = createTestContext(repoRoot);

    await lintFixture(context, path.join(repoRoot, HELLO_SKILL), everyTarget);

    expect(context.diagnostics).toStrictEqual([
      {
        filePath: path.join(repoRoot, HELLO_SKILL, "evals", "triggers.yaml"),
        message: 'workspace seed "other-seed" has no directory at evals/seeds/other-seed.',
        pointer: "/cases/1/workspace/seed",
        ruleId: "trigger-fixture/seed-missing",
      },
    ]);
  });

  it("reports a missing fixture-level seed once, at the default", async () => {
    const repoRoot = await tempDir();
    await writeValidPluginRepo(repoRoot);
    await writeText(
      repoRoot,
      `${HELLO_SKILL}/evals/triggers.yaml`,
      `version: 1
workspace:
  seed: absent-default
cases:
  - id: invoke-case
    prompt: Do the thing.
    expect: invoke
  - id: skip-case
    prompt: Do something else.
    expect: skip
  - id: own-seed
    prompt: Do a third thing.
    expect: skip
    workspace:
      seed: absent-own
`,
    );
    const context = createTestContext(repoRoot);

    await lintFixture(context, path.join(repoRoot, HELLO_SKILL), everyTarget);

    expect(diagnosticPointers(context, "trigger-fixture/seed-missing")).toStrictEqual([
      "/cases/2/workspace/seed",
      "/workspace/seed",
    ]);
  });
});
