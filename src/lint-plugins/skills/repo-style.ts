import { readFile } from "node:fs/promises";

import { parseSkillDocument } from "../../skills/index.js";
import { error, type ValidationContext } from "../diagnostics.js";
import { isObject } from "../schema.js";

const ATTRIBUTION_OR_SYNC_METADATA_KEY = /^(?:original_\w+|\w*adapted_from|\w*upstream_\w+)$/u;

// Repository house-style rules for SKILL.md frontmatter. Kept separate from agentskills.ts so
// Agent Skills / Claude Code specification checks stay distinct from local repository conventions.
export async function validateSkillRepoStyle(
  context: ValidationContext,
  skillFilePath: string,
): Promise<void> {
  const content = await readFile(skillFilePath, "utf8");
  const document = parseSkillDocument(content);
  if (document.status !== "parsed" || !isObject(document.frontmatter)) {
    return;
  }

  const frontmatter = document.frontmatter;

  // "arguments" is a valid Claude Code frontmatter key, but skill bodies in this repository stay
  // agent-agnostic and handle arguments in prose.
  if (frontmatter["arguments"] !== undefined) {
    error(
      context,
      "repo/skill-arguments",
      skillFilePath,
      'Frontmatter "arguments" powers Claude-only $name substitution; skill bodies must stay agent-agnostic, so handle arguments in prose.',
      "/frontmatter/arguments",
    );
  }

  // Keep attribution and sync state out of skill frontmatter so moving a sync cursor changes no
  // shipped content and needs no plugin version bump.
  const metadata = frontmatter["metadata"];
  if (isObject(metadata)) {
    for (const key of Object.keys(metadata)) {
      if (ATTRIBUTION_OR_SYNC_METADATA_KEY.test(key)) {
        error(
          context,
          "repo/skill-attribution-metadata",
          skillFilePath,
          `Frontmatter "metadata.${key}" is not allowed; record upstream adaptations in docs/upstream.yaml and regenerate THIRD_PARTY_NOTICES.md with "pnpm notices:generate".`,
          `/frontmatter/metadata/${key}`,
        );
      }
    }
  }
}
