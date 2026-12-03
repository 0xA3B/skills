import { describe, expect, it } from "vitest";

import { validateSkillRepoStyle } from "../../../src/lint-plugins/skills/repo-style.js";
import {
  createTestContext,
  diagnosticPointers,
  ruleIds,
  validSkillMarkdown,
  withTempRepo,
  writeText,
} from "../test-utils.js";

describe("skill repository house-style validation", () => {
  it("reports a skill that declares Claude-only arguments substitution", async () => {
    await withTempRepo(async (repoRoot) => {
      const skillPath = await writeText(
        repoRoot,
        "skills/args/SKILL.md",
        validSkillMarkdown({
          body: "# Args",
          frontmatter: {
            arguments: "issue branch",
            description: "Use when a test needs the arguments house rule.",
            name: "args",
          },
        }),
      );
      const context = createTestContext(repoRoot);

      await validateSkillRepoStyle(context, skillPath);

      expect(ruleIds(context)).toStrictEqual(["repo/skill-arguments"]);
      expect(diagnosticPointers(context, "repo/skill-arguments")).toStrictEqual([
        "/frontmatter/arguments",
      ]);
    });
  });

  it("rejects attribution and upstream sync keys in frontmatter metadata", async () => {
    await withTempRepo(async (repoRoot) => {
      const skillPath = await writeText(
        repoRoot,
        "skills/adapted/SKILL.md",
        validSkillMarkdown({
          body: "# Adapted",
          frontmatter: {
            description: "Use when a test checks forbidden metadata keys.",
            metadata: {
              original_author: "Someone",
              original_source: "https://github.com/example/repo",
              mechanics_adapted_from: "https://github.com/example/repo",
              upstream_reviewed: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
              layers_upstream_reviewed: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
              upstream_divergence: "differs",
              upstream_status: "retired",
              allowed_custom: "kept",
            },
            name: "adapted",
          },
        }),
      );
      const context = createTestContext(repoRoot);

      await validateSkillRepoStyle(context, skillPath);

      expect(diagnosticPointers(context, "repo/skill-attribution-metadata")).toStrictEqual([
        "/frontmatter/metadata/layers_upstream_reviewed",
        "/frontmatter/metadata/mechanics_adapted_from",
        "/frontmatter/metadata/original_author",
        "/frontmatter/metadata/original_source",
        "/frontmatter/metadata/upstream_divergence",
        "/frontmatter/metadata/upstream_reviewed",
        "/frontmatter/metadata/upstream_status",
      ]);
    });
  });

  it("allows unrelated frontmatter metadata keys", async () => {
    await withTempRepo(async (repoRoot) => {
      const skillPath = await writeText(
        repoRoot,
        "skills/clean/SKILL.md",
        validSkillMarkdown({
          body: "# Clean",
          frontmatter: {
            description: "Use when a test checks allowed metadata keys.",
            metadata: { category: "demo", source: "fixture" },
            name: "clean",
          },
        }),
      );
      const context = createTestContext(repoRoot);

      await validateSkillRepoStyle(context, skillPath);

      expect(context.diagnostics).toStrictEqual([]);
    });
  });

  it("skips skills with missing or unparseable frontmatter without duplicating spec errors", async () => {
    await withTempRepo(async (repoRoot) => {
      const skillPath = await writeText(
        repoRoot,
        "skills/broken/SKILL.md",
        "---\nname: [bad\n---\n",
      );
      const context = createTestContext(repoRoot);

      await validateSkillRepoStyle(context, skillPath);

      expect(context.diagnostics).toStrictEqual([]);
    });
  });
});
