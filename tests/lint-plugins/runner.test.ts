import { rm } from "node:fs/promises";
import path from "node:path";

import { NodeServices } from "@effect/platform-node";
import { it } from "@effect/vitest";
import { Effect } from "effect";
import { describe, expect } from "vitest";

import { lintPlugins, runLintPlugins } from "../../src/lint-plugins/runner.ts";
import { runEffect } from "../run-effect.ts";
import {
  allTargets,
  onlyTargets,
  ruleIds,
  validAntigravityPluginManifest,
  validClaudePluginManifest,
  validMarketplace,
  validOpenAiMetadata,
  validPortableManifest,
  validSkillMarkdown,
  tempDir,
  writeText,
  writeValidPluginRepo,
  writePlugin,
  writeSkill,
} from "./test-utils.ts";

async function runCli(cwd: string, args: readonly string[] = []) {
  const stdout: string[] = [];
  const stderr: string[] = [];
  const code = await runEffect(
    runLintPlugins(args, {
      cwd,
      log: (line) => stdout.push(line),
      error: (line) => stderr.push(line),
    }),
  );
  return { code, stdout, stderr };
}

describe("lint runner", () => {
  it.effect("reads files afresh and isolates diagnostics across runs", () =>
    Effect.gen(function* () {
      const repoRoot = yield* Effect.promise(tempDir);
      yield* Effect.promise(() => writeValidPluginRepo(repoRoot));
      const lint = lintPlugins({ repoRoot });
      const clean = yield* lint;
      yield* Effect.promise(() => writeText(repoRoot, "plugins/demo-plugin/plugin.json", "{"));
      const malformed = yield* lint;

      expect(ruleIds(clean.context)).toStrictEqual([]);
      expect(ruleIds(malformed.context)).toStrictEqual(["parse/json"]);
    }).pipe(Effect.provide(NodeServices.layer)),
  );

  it.each(["missing", "unreadable"])(
    "leaves alternate Codex presence unknown when its portable manifest is %s",
    async (state) => {
      const repoRoot = await tempDir();
      await writeValidPluginRepo(repoRoot);
      if (state === "missing") {
        await rm(path.join(repoRoot, "plugins/demo-plugin/plugin.json"));
      } else {
        await writeText(repoRoot, "plugins/demo-plugin/plugin.json", "{");
      }
      await writeSkill(repoRoot, { pluginName: "demo-plugin", name: "auto", implicit: true });
      await writeText(
        repoRoot,
        "plugins/demo-plugin/skills/hello/evals/triggers.yaml",
        `version: 1
cases:
  - id: invoke-case
    prompt: Do the thing.
    expect: invoke
  - id: skip-case
    prompt: Do something else.
    expect: skip
    invoke-instead: demo-plugin:auto
`,
      );

      const result = await runEffect(lintPlugins({ repoRoot }));

      expect(ruleIds(result.context)).toContain(
        state === "missing" ? "coverage/portable-manifest" : "parse/json",
      );
      expect(ruleIds(result.context)).not.toContain("trigger-fixture/alternate-target");
      expect(ruleIds(result.context)).not.toContain("coverage/codex-extension");
    },
  );

  it("resolves later plugins before checking cross-plugin routing assertions", async () => {
    const repoRoot = await tempDir();
    const marketplace = validMarketplace();
    marketplace.plugins.push({
      ...marketplace.plugins[0]!,
      name: "z-plugin",
      source: "./plugins/z-plugin",
    });
    await writeValidPluginRepo(repoRoot, { marketplace });
    await writePlugin(repoRoot, {
      name: "z-plugin",
      targets: allTargets({ claude: false }),
      skillName: "auto",
      implicit: true,
    });
    await writeText(
      repoRoot,
      "plugins/demo-plugin/skills/hello/evals/triggers.yaml",
      `version: 1
cases:
  - id: invoke-case
    prompt: Do the thing.
    expect: invoke
  - id: skip-case
    prompt: Do something else.
    expect: skip
    invoke-instead: z-plugin:auto
`,
    );

    const result = await runEffect(lintPlugins({ repoRoot }));

    expect(result.errorCount).toBe(1);
    expect(result.context.diagnostics).toStrictEqual([
      expect.objectContaining({
        ruleId: "trigger-fixture/alternate-target",
        pointer: "/cases/1/invoke-instead",
        message:
          'invoke-instead names "z-plugin:auto", but plugin "z-plugin" does not ship on claude, where this fixture also runs.',
      }),
    ]);
  });

  it("keeps checking target extensions and skills when the portable manifest cannot be parsed", async () => {
    const repoRoot = await tempDir();
    await writeValidPluginRepo(repoRoot, {
      antigravityManifest: validAntigravityPluginManifest({ skills: "./elsewhere" }),
      claudeManifest: validClaudePluginManifest({ skills: "./elsewhere" }),
    });
    await writeText(repoRoot, "plugins/demo-plugin/plugin.json", "{");
    await rm(path.join(repoRoot, "plugins/demo-plugin/skills/hello/agents/openai.yaml"));

    const result = await runEffect(lintPlugins({ repoRoot }));

    expect(ruleIds(result.context)).toStrictEqual(
      expect.arrayContaining([
        "parse/json",
        "antigravity-manifest/skills-path",
        "claude-manifest/skills-path",
        "repo/openai-metadata-required",
      ]),
    );
    expect(ruleIds(result.context)).not.toContain("coverage/codex-extension");
  });

  // Agent Plugins 1.0.0: "The Agent Plugins core specification defines exactly one portable
  // manifest per plugin", plugin.json at the plugin root. Each target reads its own extension
  // (extensions.com.openai for Codex, .claude-plugin/plugin.json for Claude Code, and
  // .antigravity-plugin/plugin.json for Antigravity).
  it("returns a clean result for a plugin that ships a portable manifest and all target extensions", async () => {
    const repoRoot = await tempDir();
    await writeValidPluginRepo(repoRoot);

    const result = await runEffect(lintPlugins({ repoRoot }));

    expect(result.errorCount).toBe(0);
    expect(result.catalog.localEntries.length).toBe(1);
    expect(result.claudeCatalog.localEntries.length).toBe(1);
    expect(result.pluginCount).toBe(1);
  });

  it("accepts Codex-only plugins that skip the other target surfaces", async () => {
    const repoRoot = await tempDir();
    await writeValidPluginRepo(repoRoot, {
      name: "codex-only",
      skillName: "auto",
      implicit: true,
      targets: onlyTargets("codex"),
    });

    const result = await runEffect(lintPlugins({ repoRoot }));

    expect(result.errorCount).toBe(0);
    expect(result.claudeCatalog.present).toBe(false);
    expect(result.catalog.localEntries.map((entry) => entry.name)).toStrictEqual(["codex-only"]);
  });

  it("accepts Claude-only plugins without requiring OpenAI skill metadata", async () => {
    const repoRoot = await tempDir();
    await writeValidPluginRepo(repoRoot, {
      targets: onlyTargets("claude"),
      implicit: true,
    });

    const result = await runEffect(lintPlugins({ repoRoot }));

    expect(result.errorCount).toBe(0);
    expect(ruleIds(result.context)).not.toContain("repo/openai-metadata-required");
  });

  it("accepts Antigravity-only plugins without requiring OpenAI skill metadata or catalogs", async () => {
    const repoRoot = await tempDir();
    await writeValidPluginRepo(repoRoot, {
      targets: onlyTargets("antigravity"),
      implicit: true,
    });

    const result = await runEffect(lintPlugins({ repoRoot }));

    expect(result.errorCount).toBe(0);
    expect(result.claudeCatalog.present).toBe(false);
    expect(result.catalog.localEntries).toStrictEqual([]);
    expect(ruleIds(result.context)).not.toContain("repo/openai-metadata-required");
  });

  it("checks repo-local skill applies targets across Antigravity and Claude Code", async () => {
    const repoRoot = await tempDir();
    await writeValidPluginRepo(repoRoot);
    await writePlugin(repoRoot, {
      name: "no-antigravity",
      targets: allTargets({ antigravity: false }),
      skillName: "auto",
      implicit: true,
    });
    await writePlugin(repoRoot, {
      name: "no-claude",
      targets: allTargets({ claude: false }),
      skillName: "auto",
      implicit: true,
    });
    await writeSkill(repoRoot, {
      name: "local-skill",
      implicit: true,
      skillMarkdown: validSkillMarkdown({
        body: "Apply `no-antigravity:auto` and `no-claude:auto`.",
        frontmatter: {
          description: "Use when testing repo-local applies targets.",
          name: "local-skill",
        },
      }),
    });
    await writeText(
      repoRoot,
      ".agents/skills/local-skill/evals/triggers.yaml",
      `version: 1
applies:
  - no-antigravity:auto
  - no-claude:auto
cases:
  - id: invoke-case
    prompt: Do the thing.
    expect: invoke
  - id: skip-case
    prompt: Do something else.
    expect: skip
`,
    );

    const result = await runEffect(lintPlugins({ repoRoot }));

    const appliesMessages = result.context.diagnostics
      .filter((d) => d.ruleId === "trigger-fixture/applies-target")
      .map((d) => d.message)
      .sort();
    expect(appliesMessages).toStrictEqual([
      'applies names "no-antigravity:auto", but plugin "no-antigravity" does not ship on antigravity, where this skill\'s workflow also runs.',
      'applies names "no-claude:auto", but plugin "no-claude" does not ship on claude, where this skill\'s workflow also runs.',
    ]);
  });

  it("reports invocation policy parity drift between SKILL.md and openai.yaml", async () => {
    const repoRoot = await tempDir();
    await writeValidPluginRepo(repoRoot, {
      skillMarkdown: validSkillMarkdown({
        frontmatter: {
          description: "Use when a test needs a parity violation fixture.",
          name: "hello",
        },
      }),
    });

    const result = await runEffect(lintPlugins({ repoRoot }));

    expect(result.errorCount).toBe(1);
    expect(ruleIds(result.context)).toContain("repo/invocation-policy-parity");
  });

  // Decision: a half-declared target still gets that target's skill checks, so one run surfaces
  // the missing extension and the missing Codex UI metadata together.
  it("keeps Codex skill checks for a plugin the Codex catalog lists without the extension", async () => {
    const repoRoot = await tempDir();
    await writeValidPluginRepo(repoRoot, {
      manifest: validPortableManifest({ extensions: undefined }),
    });
    await rm(path.join(repoRoot, "plugins/demo-plugin/skills/hello/agents/openai.yaml"));

    const result = await runEffect(lintPlugins({ repoRoot }));

    expect(result.errorCount).toBe(2);
    expect(ruleIds(result.context)).toStrictEqual([
      "coverage/codex-extension",
      "repo/openai-metadata-required",
    ]);
  });

  it("reports repo-required OpenAI metadata through the result object", async () => {
    const repoRoot = await tempDir();
    await writeValidPluginRepo(repoRoot);
    await rm(path.join(repoRoot, "plugins/demo-plugin/skills/hello/agents/openai.yaml"));

    const result = await runEffect(lintPlugins({ repoRoot }));

    expect(result.errorCount).toBe(1);
    expect(ruleIds(result.context)).toContain("repo/openai-metadata-required");
  });

  // Spec: "Add a walk over .agents/skills/* to pnpm lint:plugins that runs the whole skill-level
  // check set ... plus the fixture rules."
  it("lints repo-local skills under .agents/skills with the full skill check set", async () => {
    const repoRoot = await tempDir();
    await writeValidPluginRepo(repoRoot);
    await writeSkill(repoRoot, {
      name: "local-skill",
      implicit: true,
      openAiMetadata: validOpenAiMetadata({ policy: { allow_implicit_invocation: false } }),
    });
    await writeText(
      repoRoot,
      ".agents/skills/local-skill/evals/triggers.yaml",
      `version: 1
cases:
  - id: invoke-case
    prompt: Do the thing.
    expect: invoke
  - id: skip-case
    prompt: Do something else.
    expect: skip
    invoke-instead: missing-skill
`,
    );
    await writeText(repoRoot, ".agents/skills/.scratch/notes.txt", "ignored\n");
    // A repo-local skill without Codex UI metadata: only the codex target reports it.
    await writeSkill(repoRoot, { name: "bare-skill", implicit: true, openAiMetadata: false });

    const result = await runEffect(lintPlugins({ repoRoot }));

    expect(result.repoLocalSkillCount).toBe(2);
    expect(ruleIds(result.context)).toStrictEqual([
      "repo/invocation-policy-parity",
      "repo/openai-metadata-required",
      "trigger-fixture/alternate-missing",
    ]);
  });

  it("counts repo-local skills in the clean summary", async () => {
    const repoRoot = await tempDir();
    await writeValidPluginRepo(repoRoot);
    await writeSkill(repoRoot, { name: "local-skill" });

    expect(await runCli(repoRoot)).toStrictEqual({
      code: 0,
      stdout: ["Linted 1 local plugin(s) and 1 repo-local skill(s)."],
      stderr: [],
    });
  });

  it.each([{ args: ["--external"] }, { args: ["--", "--external"] }])(
    "rejects $args before trying to read the repository",
    async ({ args }) => {
      expect(await runCli(await tempDir(), args)).toStrictEqual({
        code: 1,
        stdout: [],
        stderr: [expect.stringContaining("--external")],
      });
    },
  );

  it("reports the original filesystem failure when traversal stops", async () => {
    const repoRoot = await tempDir();
    await writeValidPluginRepo(repoRoot);
    await writeText(repoRoot, "plugins/demo-plugin/references", "Not a directory.");

    expect(await runCli(repoRoot)).toStrictEqual({
      code: 1,
      stdout: [],
      stderr: [expect.stringContaining("ENOTDIR")],
    });
  });

  it("sorts independent field diagnostics by path and pointer", async () => {
    const repoRoot = await tempDir();
    await writeValidPluginRepo(repoRoot, {
      openAiMetadata: validOpenAiMetadata({
        interface: { display_name: "", short_description: "Valid", default_prompt: false },
      }),
    });
    const file = "plugins/demo-plugin/skills/hello/agents/openai.yaml";

    expect(await runCli(repoRoot)).toStrictEqual({
      code: 1,
      stdout: [],
      stderr: [
        "Plugin lint failed with 2 error(s):",
        `- openai-metadata/default-prompt ${file}/interface/default_prompt: Expected "interface.default_prompt" to be a non-empty string.`,
        `- schema/string ${file}/interface/display_name: Expected "display_name" to be a non-empty string.`,
      ],
    });
  });

  // #147: diagnostics are pass or fail, so a rule that used to warn now fails the run.
  it("fails the CLI run on stderr for any diagnostic", async () => {
    const repoRoot = await tempDir();
    await writeValidPluginRepo(repoRoot, {
      marketplace: validMarketplace({
        plugins: [
          {
            category: "workflow",
            name: "demo-plugin",
            policy: { authentication: "ON_INSTALL", installation: "AVAILABLE" },
            source: "./plugins/./demo-plugin",
          },
        ],
      }),
    });

    expect(await runCli(repoRoot)).toStrictEqual({
      code: 1,
      stdout: [],
      stderr: [
        "Plugin lint failed with 1 error(s):",
        "- alignment/source-path .agents/plugins/marketplace.json/plugins/0/source: " +
          'Local source path must be "./plugins/demo-plugin"; found "./plugins/./demo-plugin".',
      ],
    });
  });
});
