import { describe, expect, it } from "vitest";

import { validateSkillRepoStyle } from "../../../src/lint-plugins/skills/repo-style.ts";
import { parseSkillDocument } from "../../../src/skills/index.ts";
import {
  createTestContext,
  diagnosticPointers,
  ruleIds,
  validSkillMarkdown,
} from "../test-utils.ts";

describe("skill repository house-style validation", () => {
  it("reports a skill that declares Claude-only arguments substitution", () => {
    const skillPath = "skills/args/SKILL.md";
    const document = parseSkillDocument(
      validSkillMarkdown({
        body: "# Args",
        frontmatter: {
          arguments: "issue branch",
          description: "Use when a test needs the arguments house rule.",
          name: "args",
        },
      }),
    );
    const context = createTestContext(".");

    validateSkillRepoStyle(context, skillPath, document);

    expect(ruleIds(context)).toStrictEqual(["repo/skill-arguments"]);
    expect(diagnosticPointers(context, "repo/skill-arguments")).toStrictEqual([
      "/frontmatter/arguments",
    ]);
  });

  it("rejects attribution and upstream sync keys in frontmatter metadata", () => {
    const skillPath = "skills/adapted/SKILL.md";
    const document = parseSkillDocument(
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
    const context = createTestContext(".");

    validateSkillRepoStyle(context, skillPath, document);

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

  it("allows unrelated frontmatter metadata keys", () => {
    const skillPath = "skills/clean/SKILL.md";
    const document = parseSkillDocument(
      validSkillMarkdown({
        body: "# Clean",
        frontmatter: {
          description: "Use when a test checks allowed metadata keys.",
          metadata: { category: "demo", source: "fixture" },
          name: "clean",
        },
      }),
    );
    const context = createTestContext(".");

    validateSkillRepoStyle(context, skillPath, document);

    expect(context.diagnostics).toStrictEqual([]);
  });

  it("skips skills with missing or unparseable frontmatter without duplicating spec errors", () => {
    const skillPath = "skills/broken/SKILL.md";
    const document = parseSkillDocument("---\nname: [bad\n---\n");
    const context = createTestContext(".");

    validateSkillRepoStyle(context, skillPath, document);

    expect(context.diagnostics).toStrictEqual([]);
  });
});
