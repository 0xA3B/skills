import { describe, expect, it } from "vitest";

import { validateClaudeMarketplace } from "../../src/lint-plugins/claude-marketplace.ts";
import { validateLocalRepositoryAlignment } from "../../src/lint-plugins/coverage.ts";
import { runEffect } from "../run-effect.ts";
import {
  createTestContext,
  diagnosticPointers,
  ruleIds,
  validClaudeMarketplace,
  tempDir,
  writeJson,
  writeValidPluginRepo,
} from "./test-utils.ts";

describe("Claude marketplace validation", () => {
  it("accepts a valid Claude marketplace with in-repo plugin sources", async () => {
    const repoRoot = await tempDir();
    await writeValidPluginRepo(repoRoot);
    const context = createTestContext(repoRoot);

    const catalog = await runEffect(validateClaudeMarketplace(context));

    expect(context.diagnostics).toStrictEqual([]);
    expect(catalog.present).toBe(true);
    expect(catalog.localEntries.length).toBe(1);
    expect(catalog.localEntries.find((entry) => entry.name === "demo-plugin")?.sourcePath).toBe(
      "./plugins/demo-plugin",
    );
  });

  it("returns an absent catalog without diagnostics when the file is missing", async () => {
    const repoRoot = await tempDir();
    const context = createTestContext(repoRoot);

    const catalog = await runEffect(validateClaudeMarketplace(context));

    expect(context.diagnostics).toStrictEqual([]);
    expect(catalog.present).toBe(false);
    expect(catalog.localEntries.length).toBe(0);
  });

  it("reports unsupported keys, owner problems, and duplicate plugin names", async () => {
    const repoRoot = await tempDir();
    await writeValidPluginRepo(repoRoot, { claudeMarketplace: false });
    await writeJson(
      repoRoot,
      ".claude-plugin/marketplace.json",
      validClaudeMarketplace({
        metadata: { pluginRoot: "./plugins" },
        owner: { handle: "someone" },
        plugins: [
          { name: "demo-plugin", source: "./plugins/demo-plugin" },
          { name: "demo-plugin", source: "./plugins/demo-plugin" },
        ],
      }),
    );
    const context = createTestContext(repoRoot);

    await runEffect(validateClaudeMarketplace(context));

    expect(ruleIds(context)).toStrictEqual(
      expect.arrayContaining([
        "claude-marketplace/root-key",
        "claude-marketplace/owner-key",
        "schema/string",
        "claude-marketplace/duplicate-name",
      ]),
    );
  });

  it("reports a local source path that strays from the plugins directory convention", async () => {
    const repoRoot = await tempDir();
    await writeValidPluginRepo(repoRoot);
    const context = createTestContext(repoRoot);
    const catalog = await runEffect(validateClaudeMarketplace(context));
    const entry = catalog.localEntries.find((candidate) => candidate.name === "demo-plugin");
    if (entry === undefined) {
      throw new Error("Expected demo-plugin entry.");
    }
    entry.sourcePath = "./plugins/./demo-plugin";

    validateLocalRepositoryAlignment(context, catalog);

    expect(ruleIds(context)).toStrictEqual(["alignment/source-path"]);
  });

  it("escapes / and ~ in JSON pointers for unknown marketplace keys", async () => {
    const repoRoot = await tempDir();
    await writeValidPluginRepo(repoRoot, { claudeMarketplace: false });
    await writeJson(
      repoRoot,
      ".claude-plugin/marketplace.json",
      validClaudeMarketplace({
        "root/key~name": true,
        owner: { name: "Test Owner", "owner/key~name": "x" },
        plugins: [{ name: "demo-plugin", source: "./plugins/demo-plugin", "plugin/key~name": 1 }],
      }),
    );
    const context = createTestContext(repoRoot);

    await runEffect(validateClaudeMarketplace(context));

    expect(diagnosticPointers(context, "claude-marketplace/root-key")).toStrictEqual([
      "/root~1key~0name",
    ]);
    expect(diagnosticPointers(context, "claude-marketplace/owner-key")).toStrictEqual([
      "/owner/owner~1key~0name",
    ]);
    expect(diagnosticPointers(context, "claude-marketplace/plugin-key")).toStrictEqual([
      "/plugins/0/plugin~1key~0name",
    ]);
  });
});
