import path from "node:path";

import { error, type ValidationContext } from "../diagnostics.js";
import { isDirectory, isFile } from "../files.js";
import type { JsonObject } from "../schema.js";
import type { PluginTargetPresence } from "../targets.js";
import { antigravityExtensionPath, validateAntigravityExtension } from "./antigravity-extension.js";
import { claudeExtensionPath, validateClaudeExtension } from "./claude-extension.js";
import { CODEX_EXTENSION_FIELD, CODEX_EXTENSION_POINTER } from "./codex-extension.js";
import {
  type DisplayNameDeclaration,
  validateDisplayNameAlignment,
  validatePortableManifestAlignment,
} from "./manifest-fields.js";
import {
  codexInterface,
  portableManifestPath,
  validatePortableManifest,
} from "./portable-manifest.js";

// Catalog entries that resolve to one plugin directory, narrowed to the fields manifest alignment
// checks compare against the plugin's manifests.
export type PluginCatalogDeclarations = {
  codex: ReadonlyArray<{ name: string; category: string | undefined }>;
  claude: ReadonlyArray<{ name: string }>;
};

export type PluginManifestValidation = {
  // Whether the manifest files catalog source checks expect exist on disk.
  sourceManifests: {
    portable: boolean;
    claude: boolean;
  };
  // Shipped target extensions observed on disk; codex is undefined when plugin.json is missing or
  // unreadable so downstream target-required checks do not emit a secondary error.
  shipped: PluginTargetPresence;
};

// Validates one existing plugin directory's layout, portable manifest, shipped target extensions,
// cross-manifest alignment (shared portable fields and displayName agreement), and catalog
// name/category alignment. Returns file-existence and shipped-target facts for repository source
// and coverage checks.
export async function validatePluginManifests(
  context: ValidationContext,
  pluginPath: string,
  declarations: PluginCatalogDeclarations = { codex: [], claude: [] },
): Promise<PluginManifestValidation> {
  const portableExists = await validatePluginLayout(context, pluginPath);
  const claudeExists = await isFile(claudeExtensionPath(pluginPath));
  const antigravityExists = await isFile(antigravityExtensionPath(pluginPath));

  const portable = portableExists
    ? await validatePortableManifest(context, { pluginPath })
    : undefined;
  const shipped: PluginTargetPresence = {
    antigravity: antigravityExists,
    claude: claudeExists,
    codex: portable === undefined ? undefined : portable.codexExtension !== undefined,
  };

  const displayNames: DisplayNameDeclaration[] = [];

  if (portable !== undefined) {
    const manifestPath = portableManifestPath(pluginPath);
    const codexDisplayName = codexInterface(portable.manifest)?.["displayName"];
    if (typeof codexDisplayName === "string") {
      displayNames.push({
        displayName: codexDisplayName,
        label: "Codex extension",
        manifestPath,
        pointer: `${CODEX_EXTENSION_POINTER}/interface/displayName`,
      });
    }
    for (const entry of declarations.codex) {
      validateCatalogName(context, manifestPath, portable.manifest, entry.name);
      const category = codexInterface(portable.manifest)?.["category"];
      if (
        entry.category !== undefined &&
        typeof category === "string" &&
        category.length > 0 &&
        entry.category !== category
      ) {
        error(
          context,
          "alignment/category",
          manifestPath,
          `Plugin interface category "${category}" does not match marketplace category "${entry.category}".`,
          `${CODEX_EXTENSION_POINTER}/interface/category`,
        );
      }
    }
  }

  if (claudeExists) {
    const claudeManifest = await validateClaudeExtension(context, { pluginPath });
    if (claudeManifest !== undefined) {
      const manifestPath = claudeExtensionPath(pluginPath);
      if (typeof claudeManifest["displayName"] === "string") {
        displayNames.push({
          displayName: claudeManifest["displayName"],
          label: "Claude extension",
          manifestPath,
          pointer: "/displayName",
        });
      }
      for (const entry of declarations.claude) {
        validateCatalogName(context, manifestPath, claudeManifest, entry.name);
      }
      if (portable !== undefined) {
        validatePortableManifestAlignment(context, {
          extensionLabel: "Claude extension",
          extensionManifest: claudeManifest,
          manifestPath,
          portableManifest: portable.manifest,
          ruleId: "alignment/claude-extension",
        });
      }
    }
  }

  if (antigravityExists) {
    const antigravityManifest = await validateAntigravityExtension(context, { pluginPath });
    if (antigravityManifest !== undefined) {
      const manifestPath = antigravityExtensionPath(pluginPath);
      if (typeof antigravityManifest["displayName"] === "string") {
        displayNames.push({
          displayName: antigravityManifest["displayName"],
          label: "Antigravity extension",
          manifestPath,
          pointer: "/displayName",
        });
      }
      if (portable !== undefined) {
        validatePortableManifestAlignment(context, {
          extensionLabel: "Antigravity extension",
          extensionManifest: antigravityManifest,
          manifestPath,
          portableManifest: portable.manifest,
          ruleId: "alignment/antigravity-extension",
        });
      }
    }
  }

  validateDisplayNameAlignment(context, displayNames);

  return {
    sourceManifests: {
      portable: portableExists,
      claude: claudeExists,
    },
    shipped,
  };
}

// Repository decision: every plugin ships the portable manifest, and Codex settings live only in
// the Codex extension, so a leftover .codex-plugin/ directory is stale metadata that can drift.
// Returns whether the portable manifest exists; independent extension and skill checks still run.
async function validatePluginLayout(
  context: ValidationContext,
  pluginPath: string,
): Promise<boolean> {
  const legacyCodexDir = path.join(pluginPath, ".codex-plugin");
  if (await isDirectory(legacyCodexDir)) {
    error(
      context,
      "coverage/legacy-codex-manifest",
      legacyCodexDir,
      `Remove .codex-plugin/; this repository keeps Codex settings only in "${CODEX_EXTENSION_FIELD}" of plugin.json.`,
    );
  }

  // Agent Plugins 1.0.0: "The Agent Plugins core specification defines exactly one portable
  // manifest per plugin", and every directory under plugins/ is a plugin.
  const manifestPath = portableManifestPath(pluginPath);
  if (!(await isFile(manifestPath))) {
    error(
      context,
      "coverage/portable-manifest",
      manifestPath,
      "Missing plugin.json. Every plugin ships the Agent Plugins portable manifest at its root.",
    );
    return false;
  }
  return true;
}

function validateCatalogName(
  context: ValidationContext,
  manifestPath: string,
  manifest: JsonObject,
  catalogName: string,
): void {
  const name = manifest["name"];
  if (typeof name === "string" && name.length > 0 && name !== catalogName) {
    error(
      context,
      "alignment/name",
      manifestPath,
      `Manifest name "${name}" does not match marketplace name "${catalogName}".`,
      "/name",
    );
  }
}
