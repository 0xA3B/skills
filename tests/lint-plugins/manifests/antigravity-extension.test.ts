import { mkdir, symlink } from "node:fs/promises";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { validateAntigravityExtension } from "../../../src/lint-plugins/manifests/antigravity-extension.ts";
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
  tempDir,
  validAntigravityPluginManifest as validAntigravityManifest,
  validPortableManifest,
  writeJson,
  writeText,
} from "../test-utils.ts";

function demoOptions(repoRoot: string) {
  return { pluginPath: path.join(repoRoot, "plugins", "demo-plugin") };
}

describe("Antigravity extension validation", () => {
  // Schema: https://antigravity.google/schemas/v1/plugin.json and
  // https://antigravity.google/docs/build-plugins#manifest-file-pluginjson.
  it("accepts a valid Antigravity plugin manifest with bundled logo and starter prompts", async () => {
    const repoRoot = await tempDir();
    await writeText(repoRoot, "plugins/demo-plugin/assets/logo.png", "png");
    await writeJson(
      repoRoot,
      "plugins/demo-plugin/.antigravity-plugin/plugin.json",
      validAntigravityManifest({
        author: { name: "Test Developer", url: "https://example.com" },
        disabled: false,
        homepage: "https://example.com/demo-plugin",
        keywords: ["demo"],
        license: "MIT",
        logo: "assets/logo.png",
        repository: "https://example.com/repo",
        suggestedPrompts: ["Run a demo check", "Inspect demo status", "Summarize demo output"],
      }),
    );
    const context = createTestContext(repoRoot);

    const manifest = await runEffect(validateAntigravityExtension(context, demoOptions(repoRoot)));

    expect(context.diagnostics).toStrictEqual([]);
    expect(manifest?.["name"]).toBe("demo-plugin");
  });

  // Repository policy: $schema must be present and equal to the official Antigravity v1 schema URL.
  it.each([
    { label: "missing", schema: undefined },
    { label: "mismatched", schema: "https://example.com/wrong.json" },
  ])("rejects a $label schema URL", async ({ schema }) => {
    const repoRoot = await tempDir();
    await writeJson(
      repoRoot,
      "plugins/demo-plugin/.antigravity-plugin/plugin.json",
      validAntigravityManifest({ $schema: schema }),
    );
    const context = createTestContext(repoRoot);

    await runEffect(validateAntigravityExtension(context, demoOptions(repoRoot)));

    expect(ruleIds(context)).toStrictEqual(["antigravity-manifest/schema"]);
    expect(diagnosticPointers(context, "antigravity-manifest/schema")).toStrictEqual(["/$schema"]);
  });

  it("escapes / and ~ in JSON pointers for unknown top-level and author keys", async () => {
    const repoRoot = await tempDir();
    await writeJson(
      repoRoot,
      "plugins/demo-plugin/.antigravity-plugin/plugin.json",
      validAntigravityManifest({
        author: { name: "Test Developer", "nested/key~name": "x" },
        "invalid/key~name": true,
      }),
    );
    const context = createTestContext(repoRoot);

    await runEffect(validateAntigravityExtension(context, demoOptions(repoRoot)));

    expect(ruleIds(context)).toStrictEqual([
      "antigravity-manifest/author-key",
      "antigravity-manifest/key",
    ]);
    expect(diagnosticPointers(context, "antigravity-manifest/key")).toStrictEqual([
      "/invalid~1key~0name",
    ]);
    expect(diagnosticPointers(context, "antigravity-manifest/author-key")).toStrictEqual([
      "/author/nested~1key~0name",
    ]);
  });

  // Schema: additionalProperties is false; this repo also rejects skills (auto-discovered),
  // snake_case aliases (display_name, suggested_prompts), deprecated import keys (source,
  // sourcePath, source_path), and extensions (the Antigravity extension is already target-specific).
  it("rejects skills, aliases, deprecated keys, unsupported keys, and unknown author keys", async () => {
    const repoRoot = await tempDir();
    await writeJson(
      repoRoot,
      "plugins/demo-plugin/.antigravity-plugin/plugin.json",
      validAntigravityManifest({
        author: { handle: "someone", name: "Test Developer" },
        display_name: "Demo Plugin",
        extensions: { "com.openai": {} },
        skills: "./skills",
        sourcePath: "/tmp/old",
        suggested_prompts: ["Try this"],
      }),
    );
    const context = createTestContext(repoRoot);

    await runEffect(validateAntigravityExtension(context, demoOptions(repoRoot)));

    expect(ruleIds(context)).toStrictEqual([
      "antigravity-manifest/author-key",
      "antigravity-manifest/deprecated-key",
      "antigravity-manifest/key",
      "antigravity-manifest/key-alias",
      "antigravity-manifest/key-alias",
      "antigravity-manifest/skills-path",
    ]);
    expect(diagnosticPointers(context, "antigravity-manifest/key-alias")).toStrictEqual([
      "/display_name",
      "/suggested_prompts",
    ]);
  });

  // Build plugins docs: name must be lowercase kebab-case (^[a-z0-9]+(-[a-z0-9]+)*$) and
  // displayName is required for plugin listings.
  it("rejects non-kebab-case names and missing displayName", async () => {
    const repoRoot = await tempDir();
    await writeJson(
      repoRoot,
      "plugins/demo_plugin/.antigravity-plugin/plugin.json",
      validAntigravityManifest({
        displayName: undefined,
        name: "demo_plugin",
      }),
    );
    const context = createTestContext(repoRoot);

    await runEffect(
      validateAntigravityExtension(context, {
        pluginPath: path.join(repoRoot, "plugins", "demo_plugin"),
      }),
    );

    expect(ruleIds(context)).toStrictEqual(["antigravity-manifest/name", "schema/string"]);
    expect(diagnosticPointers(context, "schema/string")).toStrictEqual(["/displayName"]);
  });

  it("reports directory name misalignment", async () => {
    const repoRoot = await tempDir();
    await writeJson(
      repoRoot,
      "plugins/demo-plugin/.antigravity-plugin/plugin.json",
      validAntigravityManifest({ name: "other-plugin" }),
    );
    const context = createTestContext(repoRoot);

    await runEffect(validateAntigravityExtension(context, demoOptions(repoRoot)));

    expect(ruleIds(context)).toStrictEqual(["alignment/directory-name"]);
  });

  // Schema: logo is a relative path to a .png, .svg, .jpg, .jpeg, or .webp file inside the plugin.
  it.each([
    { label: "absolute path", logo: "/assets/logo.png" },
    { label: "remote URL", logo: "https://example.com/logo.png" },
    { label: "unsupported extension", logo: "assets/logo.gif" },
    { label: "path traversal outside plugin", logo: "../outside.png" },
    { label: "parent segment inside plugin", logo: "missing-dir/../assets/logo.png" },
  ])("rejects an invalid logo path ($label)", async ({ logo }) => {
    const repoRoot = await tempDir();
    await writeText(repoRoot, "plugins/outside.png", "png");
    await writeText(repoRoot, "plugins/demo-plugin/assets/logo.png", "png");
    await writeJson(
      repoRoot,
      "plugins/demo-plugin/.antigravity-plugin/plugin.json",
      validAntigravityManifest({ logo }),
    );
    const context = createTestContext(repoRoot);

    await runEffect(validateAntigravityExtension(context, demoOptions(repoRoot)));

    expect(ruleIds(context)).toStrictEqual(["antigravity-manifest/logo"]);
    expect(diagnosticPointers(context, "antigravity-manifest/logo")).toStrictEqual(["/logo"]);
  });

  it("rejects a valid relative logo path whose file does not exist", async () => {
    const repoRoot = await tempDir();
    await writeJson(
      repoRoot,
      "plugins/demo-plugin/.antigravity-plugin/plugin.json",
      validAntigravityManifest({ logo: "./assets/missing.svg" }),
    );
    const context = createTestContext(repoRoot);

    await runEffect(validateAntigravityExtension(context, demoOptions(repoRoot)));

    expect(ruleIds(context)).toStrictEqual(["antigravity-manifest/logo-exists"]);
  });

  it("rejects a logo symlink that resolves outside the plugin directory", async () => {
    const repoRoot = await tempDir();
    const externalLogo = await writeText(repoRoot, "outside.png", "png");
    await mkdir(path.join(repoRoot, "plugins/demo-plugin/assets"), { recursive: true });
    await symlink(externalLogo, path.join(repoRoot, "plugins/demo-plugin/assets/logo.png"));
    await writeJson(
      repoRoot,
      "plugins/demo-plugin/.antigravity-plugin/plugin.json",
      validAntigravityManifest({ logo: "assets/logo.png" }),
    );
    const context = createTestContext(repoRoot);

    await runEffect(validateAntigravityExtension(context, demoOptions(repoRoot)));

    expect(ruleIds(context)).toStrictEqual(["antigravity-manifest/logo"]);
    expect(diagnosticPointers(context, "antigravity-manifest/logo")).toStrictEqual(["/logo"]);
  });

  it("rejects an Antigravity extension symlink that resolves outside the plugin directory", async () => {
    const repoRoot = await tempDir();
    const externalManifest = await writeJson(repoRoot, "outside.json", validAntigravityManifest());
    await mkdir(path.join(repoRoot, "plugins/demo-plugin/.antigravity-plugin"), {
      recursive: true,
    });
    await symlink(
      externalManifest,
      path.join(repoRoot, "plugins/demo-plugin/.antigravity-plugin/plugin.json"),
    );
    const context = createTestContext(repoRoot);

    const manifest = await runEffect(validateAntigravityExtension(context, demoOptions(repoRoot)));

    expect(manifest).toBeUndefined();
    expect(ruleIds(context)).toStrictEqual(["antigravity-manifest/path"]);
  });

  // Schema: suggestedPrompts permits 0-3 strings matching \S.
  it("accepts an empty suggestedPrompts array", async () => {
    const repoRoot = await tempDir();
    await writeJson(
      repoRoot,
      "plugins/demo-plugin/.antigravity-plugin/plugin.json",
      validAntigravityManifest({ suggestedPrompts: [] }),
    );
    const context = createTestContext(repoRoot);

    await runEffect(validateAntigravityExtension(context, demoOptions(repoRoot)));

    expect(context.diagnostics).toStrictEqual([]);
  });

  // Schema: suggestedPrompts has maxItems 3 and each item matches \S; invalid entries must keep
  // their original array indices and total item count.
  it("rejects more than 3 suggestedPrompts and reports mixed invalid entries at their original indices", async () => {
    const repoRoot = await tempDir();
    await writeJson(
      repoRoot,
      "plugins/demo-plugin/.antigravity-plugin/plugin.json",
      validAntigravityManifest({
        suggestedPrompts: [42, "   ", "Three", "Four"],
      }),
    );
    const context = createTestContext(repoRoot);

    await runEffect(validateAntigravityExtension(context, demoOptions(repoRoot)));

    expect(ruleIds(context)).toStrictEqual([
      "antigravity-manifest/suggested-prompt",
      "antigravity-manifest/suggested-prompts-limit",
      "schema/string-array",
    ]);
    expect(diagnosticPointers(context, "schema/string-array")).toStrictEqual([
      "/suggestedPrompts/0",
    ]);
    expect(diagnosticPointers(context, "antigravity-manifest/suggested-prompt")).toStrictEqual([
      "/suggestedPrompts/1",
    ]);
  });

  it("rejects a non-boolean disabled field", async () => {
    const repoRoot = await tempDir();
    await writeJson(
      repoRoot,
      "plugins/demo-plugin/.antigravity-plugin/plugin.json",
      validAntigravityManifest({ disabled: "false" }),
    );
    const context = createTestContext(repoRoot);

    await runEffect(validateAntigravityExtension(context, demoOptions(repoRoot)));

    expect(ruleIds(context)).toStrictEqual(["schema/boolean"]);
    expect(diagnosticPointers(context, "schema/boolean")).toStrictEqual(["/disabled"]);
  });
});

describe("Antigravity extension alignment", () => {
  const portablePath = "plugins/demo-plugin/plugin.json";
  const manifestPath = "plugins/demo-plugin/.antigravity-plugin/plugin.json";
  const noDeclarations: PluginCatalogDeclarations = { codex: [], claude: [] };

  it("accepts duplicated fields matching the portable manifest regardless of object key order", async () => {
    const repoRoot = await tempDir();
    await writeJson(
      repoRoot,
      portablePath,
      validPortableManifest({
        author: { url: "https://example.com", name: "Test Developer" },
        keywords: ["demo"],
      }),
    );
    await writeJson(
      repoRoot,
      manifestPath,
      validAntigravityManifest({
        author: { name: "Test Developer", url: "https://example.com" },
        keywords: ["demo"],
      }),
    );
    const context = createTestContext(repoRoot);

    await runEffect(
      validatePluginManifests(context, path.join(repoRoot, "plugins/demo-plugin"), noDeclarations),
    );

    expect(context.diagnostics).toStrictEqual([]);
  });

  it("reports duplicated fields that drift from or are absent in the portable manifest", async () => {
    const repoRoot = await tempDir();
    await writeJson(repoRoot, portablePath, validPortableManifest());
    await writeJson(
      repoRoot,
      manifestPath,
      validAntigravityManifest({
        license: "MIT",
        version: "2.0.0",
      }),
    );
    const context = createTestContext(repoRoot);

    await runEffect(
      validatePluginManifests(context, path.join(repoRoot, "plugins/demo-plugin"), noDeclarations),
    );

    expect(ruleIds(context)).toStrictEqual([
      "alignment/antigravity-extension",
      "alignment/antigravity-extension",
    ]);
    expect(diagnosticPointers(context, "alignment/antigravity-extension")).toStrictEqual([
      "/license",
      "/version",
    ]);
    expect(
      diagnosticByRule(context, "alignment/antigravity-extension", { pointer: "/version" })
        ?.message,
    ).toBe(
      'Antigravity extension "version" ("2.0.0") does not match the portable manifest ("1.0.0"); plugin.json is authoritative.',
    );
  });
});
