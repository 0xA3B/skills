import path from "node:path";

import { error, type ValidationContext } from "./diagnostics.js";
import { readJsonObject } from "./files.js";
import {
  validateCommonManifestFields,
  validatePortableManifestAlignment,
} from "./manifest-fields.js";
import { getOptionalString } from "./schema.js";
import { CLAUDE_PLUGIN_AUTHOR_KEYS, CLAUDE_PLUGIN_MANIFEST_KEYS } from "./specs.js";
import type { JsonObject } from "./types.js";

// The Claude extension: .claude-plugin/plugin.json, the only manifest Claude Code reads. Source:
// https://code.claude.com/docs/en/plugins-reference.md (manifest fields) and
// https://code.claude.com/docs/en/plugins.md (auto-discovery of ./skills/).
export function claudeExtensionPath(pluginPath: string): string {
  return path.join(pluginPath, ".claude-plugin", "plugin.json");
}

export type ClaudeExtensionOptions = {
  pluginPath: string;
};

export async function validateClaudeExtension(
  context: ValidationContext,
  options: ClaudeExtensionOptions,
): Promise<JsonObject | undefined> {
  const { pluginPath } = options;
  const manifestPath = claudeExtensionPath(pluginPath);
  const manifest = await readJsonObject(context, manifestPath);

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
      `/${key}`,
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
          `/author/${key}`,
        );
      }
    }
  }

  return manifest;
}

export function validateClaudeExtensionAlignment(
  context: ValidationContext,
  claudeManifestPath: string,
  claudeManifest: JsonObject,
  portableManifest: JsonObject,
): void {
  validatePortableManifestAlignment(context, {
    extensionLabel: "Claude extension",
    extensionManifest: claudeManifest,
    manifestPath: claudeManifestPath,
    portableManifest,
    ruleId: "alignment/claude-extension",
  });
}
