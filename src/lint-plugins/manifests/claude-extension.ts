import path from "node:path";

import { Effect } from "effect";

import { error, type ValidationContext } from "../diagnostics.ts";
import { readJsonObject } from "../files.ts";
import { jsonPointer } from "../paths.ts";
import { getOptionalString } from "../schema.ts";
import { validateCommonManifestFields } from "./manifest-fields.ts";

const CLAUDE_PLUGIN_MANIFEST_KEYS = new Set([
  "$schema",
  "author",
  "description",
  "displayName",
  "homepage",
  "keywords",
  "license",
  "name",
  "repository",
  "version",
]);

const CLAUDE_PLUGIN_AUTHOR_KEYS = new Set(["email", "name", "url"]);

// The Claude extension: .claude-plugin/plugin.json, the only manifest Claude Code reads. Source:
// https://code.claude.com/docs/en/plugins-reference.md (manifest fields) and
// https://code.claude.com/docs/en/plugins.md (auto-discovery of ./skills/).
export function claudeExtensionPath(pluginPath: string): string {
  return path.join(pluginPath, ".claude-plugin", "plugin.json");
}

export type ClaudeExtensionOptions = {
  pluginPath: string;
};

export const validateClaudeExtension = Effect.fn("validateClaudeExtension")(function* (
  context: ValidationContext,
  options: ClaudeExtensionOptions,
) {
  const { pluginPath } = options;
  const manifestPath = claudeExtensionPath(pluginPath);
  const manifest = yield* readJsonObject(context, manifestPath);

  if (manifest === undefined) {
    return undefined;
  }

  for (const key of Object.keys(manifest)) {
    if (CLAUDE_PLUGIN_MANIFEST_KEYS.has(key)) {
      continue;
    }

    if (key === "skills") {
      error(
        context,
        "claude-manifest/skills-path",
        manifestPath,
        'Do not set "skills" in Claude plugin manifests; Claude Code auto-discovers ./skills/ and the field adds extra paths instead of replacing the default.',
        "/skills",
      );
      continue;
    }

    error(
      context,
      "claude-manifest/key",
      manifestPath,
      `Unsupported Claude plugin manifest key "${key}" in this repository.`,
      jsonPointer(key),
    );
  }

  getOptionalString(context, manifest, "displayName", manifestPath, "/displayName");

  const { author } = validateCommonManifestFields(context, manifest, {
    manifestPath,
    pluginPath,
  });
  if (author !== undefined) {
    for (const key of Object.keys(author)) {
      if (!CLAUDE_PLUGIN_AUTHOR_KEYS.has(key)) {
        error(
          context,
          "claude-manifest/author-key",
          manifestPath,
          `Unsupported Claude plugin author key "${key}".`,
          jsonPointer("author", key),
        );
      }
    }
  }

  return manifest;
});
