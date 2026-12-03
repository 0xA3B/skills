import { rm, symlink } from "node:fs/promises";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { lintPlugins } from "../../src/lint-plugins/runner.js";
import { syncThirdPartyNotices } from "../../src/upstream/index.js";
import {
  ruleIds,
  validSkillMarkdown,
  withTempRepo,
  writeText,
  writeValidPluginRepo,
} from "./test-utils.js";

const SHA = "5863806dd4e15c63174bee4e7515a4256792ecfa";

const VALID_UPSTREAM_YAML = `upstreams:
  acme/skills:
    url: https://github.com/acme/skills.git
    target: latest-tag
    notice: |
      MIT License

      Copyright (c) 2026 Acme
skills:
  demo-plugin:hello:
    - upstream: acme/skills
      path: skills/hello
      cursor: ${SHA}
`;

describe("plugin linter upstream-state validation", () => {
  it("passes when docs/upstream.yaml and generated THIRD_PARTY_NOTICES.md match", async () => {
    await withTempRepo(async (repoRoot) => {
      await writeValidPluginRepo(repoRoot);
      await writeText(repoRoot, "docs/upstream.yaml", VALID_UPSTREAM_YAML);
      const synced = await syncThirdPartyNotices(repoRoot);
      expect(synced.ok).toBe(true);

      const result = await lintPlugins({ repoRoot });

      expect(result.errorCount).toBe(0);
    });
  });

  it("reports THIRD_PARTY_NOTICES.md without docs/upstream.yaml", async () => {
    await withTempRepo(async (repoRoot) => {
      await writeValidPluginRepo(repoRoot);
      await writeText(repoRoot, "plugins/demo-plugin/THIRD_PARTY_NOTICES.md", "# Notices\n");

      const result = await lintPlugins({ repoRoot });

      expect(ruleIds(result.context)).toStrictEqual(["upstream/missing-state"]);
    });
  });

  it("reports missing, stale, and unexpected THIRD_PARTY_NOTICES.md files", async () => {
    await withTempRepo(async (repoRoot) => {
      await writeValidPluginRepo(repoRoot);
      await writeText(repoRoot, "docs/upstream.yaml", VALID_UPSTREAM_YAML);

      const missing = await lintPlugins({ repoRoot });
      expect(ruleIds(missing.context)).toStrictEqual(["upstream/missing-notices"]);

      await syncThirdPartyNotices(repoRoot);
      await writeText(
        repoRoot,
        "plugins/demo-plugin/THIRD_PARTY_NOTICES.md",
        "# Third-party notices\n\nStale content.\n",
      );
      const stale = await lintPlugins({ repoRoot });
      expect(ruleIds(stale.context)).toStrictEqual(["upstream/stale-notices"]);

      await writeText(repoRoot, "docs/upstream.yaml", "upstreams: {}\nskills: {}\n");
      const unexpected = await lintPlugins({ repoRoot });
      expect(ruleIds(unexpected.context)).toStrictEqual(["upstream/unexpected-notices"]);

      await rm(path.join(repoRoot, "plugins/demo-plugin/THIRD_PARTY_NOTICES.md"));
      await writeText(repoRoot, "docs/upstream.yaml", VALID_UPSTREAM_YAML);
      await symlink(
        path.join(repoRoot, "docs/upstream.yaml"),
        path.join(repoRoot, "plugins/demo-plugin/THIRD_PARTY_NOTICES.md"),
      );
      const unsafe = await lintPlugins({ repoRoot });
      expect(ruleIds(unsafe.context)).toStrictEqual(["upstream/unsafe-notice-path"]);
    });
  });

  it("reports missing skill targets and invalid upstream.yaml entries", async () => {
    await withTempRepo(async (repoRoot) => {
      await writeValidPluginRepo(repoRoot);
      await writeText(repoRoot, "docs/upstream.yaml", VALID_UPSTREAM_YAML);
      await syncThirdPartyNotices(repoRoot);
      await writeText(
        repoRoot,
        "docs/upstream.yaml",
        VALID_UPSTREAM_YAML.replace("demo-plugin:hello:", "demo-plugin:missing:"),
      );

      const missingSkill = await lintPlugins({ repoRoot });
      expect(ruleIds(missingSkill.context)).toStrictEqual(
        expect.arrayContaining(["upstream/missing-skill", "upstream/stale-notices"]),
      );

      await rm(path.join(repoRoot, "plugins/demo-plugin/THIRD_PARTY_NOTICES.md"));
      await writeText(repoRoot, "docs/upstream.yaml", "upstreams: []\nskills: {}\n");
      const invalidYaml = await lintPlugins({ repoRoot });
      expect(ruleIds(invalidYaml.context)).toStrictEqual(["upstream/upstreams"]);
    });
  });

  it("reports attribution and sync keys in plugin skill frontmatter via the house-style rule", async () => {
    await withTempRepo(async (repoRoot) => {
      await writeValidPluginRepo(repoRoot, {
        skillMarkdown: validSkillMarkdown({
          frontmatter: {
            description: "Use when a test needs a frontmatter attribution check.",
            "disable-model-invocation": true,
            metadata: {
              original_source: "https://github.com/acme/skills/tree/main/skills/hello",
              upstream_reviewed: SHA,
            },
            name: "hello",
          },
        }),
      });

      const result = await lintPlugins({ repoRoot });

      expect(ruleIds(result.context)).toStrictEqual([
        "repo/skill-attribution-metadata",
        "repo/skill-attribution-metadata",
      ]);
    });
  });
});
