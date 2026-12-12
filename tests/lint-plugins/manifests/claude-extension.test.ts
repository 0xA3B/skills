import path from "node:path";

import { describe, expect, it } from "vitest";

import { validateClaudeExtension } from "../../../src/lint-plugins/manifests/claude-extension.ts";
import {
  type PluginCatalogDeclarations,
  validatePluginManifests,
} from "../../../src/lint-plugins/manifests/index.ts";
import { runEffect } from "../../run-effect.ts";
import {
  createTestContext,
  diagnosticByRule,
  diagnosticPointers,
  ruleIds,
  validClaudePluginManifest,
  validPortableManifest,
  tempDir,
  writeJson,
} from "../test-utils.ts";

// The plugin location for document validation.
function demoOptions(repoRoot: string) {
  return { pluginPath: `${repoRoot}/plugins/demo-plugin` };
}

describe("Claude extension validation", () => {
  it("accepts a valid Claude plugin manifest", async () => {
    const repoRoot = await tempDir();
    await writeJson(
      repoRoot,
      "plugins/demo-plugin/.claude-plugin/plugin.json",
      validClaudePluginManifest({
        author: { name: "Test Developer" },
        homepage: "https://example.com/demo-plugin",
        keywords: ["demo"],
        license: "MIT",
        repository: "https://example.com/repo",
      }),
    );
    const context = createTestContext(repoRoot);

    const manifest = await runEffect(validateClaudeExtension(context, demoOptions(repoRoot)));

    expect(context.diagnostics).toStrictEqual([]);
    expect(manifest?.["name"]).toBe("demo-plugin");
  });

  it("rejects skills paths and unsupported manifest keys", async () => {
    const repoRoot = await tempDir();
    await writeJson(
      repoRoot,
      "plugins/demo-plugin/.claude-plugin/plugin.json",
      validClaudePluginManifest({
        author: { handle: "someone", name: "Test Developer" },
        commands: "./commands/",
        skills: "./skills/",
      }),
    );
    const context = createTestContext(repoRoot);

    await runEffect(validateClaudeExtension(context, demoOptions(repoRoot)));

    expect(ruleIds(context)).toStrictEqual(
      expect.arrayContaining([
        "claude-manifest/skills-path",
        "claude-manifest/key",
        "claude-manifest/author-key",
      ]),
    );
  });

  it("reports directory name misalignment", async () => {
    const repoRoot = await tempDir();
    await writeJson(
      repoRoot,
      "plugins/demo-plugin/.claude-plugin/plugin.json",
      validClaudePluginManifest({ name: "other-plugin" }),
    );
    const context = createTestContext(repoRoot);

    await runEffect(validateClaudeExtension(context, demoOptions(repoRoot)));

    expect(ruleIds(context)).toStrictEqual(expect.arrayContaining(["alignment/directory-name"]));
  });

  it("escapes / and ~ in JSON pointers for unknown manifest and author keys", async () => {
    const repoRoot = await tempDir();
    await writeJson(
      repoRoot,
      "plugins/demo-plugin/.claude-plugin/plugin.json",
      validClaudePluginManifest({
        author: { name: "Test Developer", "nested/key~name": "x" },
        "root/key~name": true,
      }),
    );
    const context = createTestContext(repoRoot);

    await runEffect(validateClaudeExtension(context, demoOptions(repoRoot)));

    expect(diagnosticPointers(context, "claude-manifest/key")).toStrictEqual(["/root~1key~0name"]);
    expect(diagnosticPointers(context, "claude-manifest/author-key")).toStrictEqual([
      "/author/nested~1key~0name",
    ]);
  });
});

describe("Claude extension alignment", () => {
  const portablePath = "plugins/demo-plugin/plugin.json";
  const manifestPath = "plugins/demo-plugin/.claude-plugin/plugin.json";
  const noDeclarations: PluginCatalogDeclarations = { codex: [], claude: [] };

  it("accepts a Claude extension whose duplicated fields match the portable manifest", async () => {
    const repoRoot = await tempDir();
    await writeJson(
      repoRoot,
      portablePath,
      validPortableManifest({ author: { name: "Test Developer" }, keywords: ["demo"] }),
    );
    await writeJson(
      repoRoot,
      manifestPath,
      validClaudePluginManifest({ author: { name: "Test Developer" }, keywords: ["demo"] }),
    );
    const context = createTestContext(repoRoot);

    await runEffect(
      validatePluginManifests(context, path.join(repoRoot, "plugins/demo-plugin"), noDeclarations),
    );

    expect(context.diagnostics).toStrictEqual([]);
  });

  // Decision: the portable manifest is authoritative; a field the Claude extension duplicates
  // must match it exactly, and version lockstep is one case of that rule.
  it("reports duplicated fields that drift from the portable manifest", async () => {
    const repoRoot = await tempDir();
    await writeJson(
      repoRoot,
      portablePath,
      validPortableManifest({ author: { name: "Test Developer" }, keywords: ["demo"] }),
    );
    await writeJson(
      repoRoot,
      manifestPath,
      validClaudePluginManifest({
        author: { name: "Someone Else" },
        keywords: ["demo", "extra"],
        version: "2.0.0",
      }),
    );
    const context = createTestContext(repoRoot);

    await runEffect(
      validatePluginManifests(context, path.join(repoRoot, "plugins/demo-plugin"), noDeclarations),
    );

    expect(ruleIds(context)).toStrictEqual([
      "alignment/claude-extension",
      "alignment/claude-extension",
      "alignment/claude-extension",
    ]);
    expect(diagnosticPointers(context, "alignment/claude-extension")).toStrictEqual([
      "/author",
      "/keywords",
      "/version",
    ]);
    expect(
      diagnosticByRule(context, "alignment/claude-extension", { pointer: "/version" })?.message,
    ).toBe(
      'Claude extension "version" ("2.0.0") does not match the portable manifest ("1.0.0"); plugin.json is authoritative.',
    );
  });

  // JSON object key order carries no meaning, so an author written in a different order is equal.
  it("accepts an author object whose keys are ordered differently", async () => {
    const repoRoot = await tempDir();
    await writeJson(
      repoRoot,
      portablePath,
      validPortableManifest({ author: { url: "https://example.com", name: "Test Developer" } }),
    );
    await writeJson(
      repoRoot,
      manifestPath,
      validClaudePluginManifest({
        author: { name: "Test Developer", url: "https://example.com" },
      }),
    );
    const context = createTestContext(repoRoot);

    await runEffect(
      validatePluginManifests(context, path.join(repoRoot, "plugins/demo-plugin"), noDeclarations),
    );

    expect(context.diagnostics).toStrictEqual([]);
  });

  it("reports a duplicated field the portable manifest does not carry", async () => {
    const repoRoot = await tempDir();
    await writeJson(repoRoot, portablePath, validPortableManifest());
    await writeJson(repoRoot, manifestPath, validClaudePluginManifest({ license: "MIT" }));
    const context = createTestContext(repoRoot);

    await runEffect(
      validatePluginManifests(context, path.join(repoRoot, "plugins/demo-plugin"), noDeclarations),
    );

    expect(ruleIds(context)).toStrictEqual(["alignment/claude-extension"]);
    expect(diagnosticByRule(context, "alignment/claude-extension")?.message).toBe(
      'Claude extension "license" ("MIT") does not match the portable manifest (absent); plugin.json is authoritative.',
    );
  });
});
