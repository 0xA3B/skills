import { error, type ValidationContext } from "./diagnostics.js";
import {
  claudeExtensionPath,
  CODEX_EXTENSION_FIELD,
  CODEX_EXTENSION_POINTER,
  portableManifestPath,
} from "./manifests/index.js";
import { PLUGIN_TARGETS, type PluginTargetPresence } from "./targets.js";

// Catalog-backed targets require a matching repository marketplace catalog entry; non-catalog
// targets (such as Antigravity) are declared by their target extension alone.
export type CatalogListedTargets = {
  claude: boolean;
  codex: boolean;
};

export type PluginTargetCoverage = {
  // Whether .claude-plugin/marketplace.json exists at all; shapes the hint for unlisted plugins.
  claudeCatalogPresent: boolean;
  listed: CatalogListedTargets;
  pluginPath: string;
  shipped: PluginTargetPresence;
};

// Target declarations and repository marketplace listings must agree for catalog-backed targets;
// targets without a repository catalog (such as Antigravity) are declared by their target
// extension alone (docs/adr/0008-antigravity-ships-target-extension-without-catalog.md).
// Missing Claude extension files are reported at each source declaration by repository validation;
// coverage owns the inverse, Codex presence, and ensuring every plugin targets at least one agent.
export function validatePluginTargets(
  context: ValidationContext,
  coverage: PluginTargetCoverage,
): void {
  const { listed, pluginPath, shipped } = coverage;
  const manifestPath = portableManifestPath(pluginPath);

  if (listed.codex && shipped.codex === false) {
    error(
      context,
      "coverage/codex-extension",
      manifestPath,
      `The Codex marketplace catalog lists this plugin, so plugin.json needs a "${CODEX_EXTENSION_FIELD}" object.`,
      CODEX_EXTENSION_POINTER,
    );
  }
  if (shipped.codex && !listed.codex) {
    error(
      context,
      "coverage/manifest-listed",
      manifestPath,
      "Plugin ships a Codex extension but is missing from the Codex marketplace catalog.",
    );
  }
  if (shipped.claude && !listed.claude) {
    const hint = coverage.claudeCatalogPresent
      ? ""
      : " Add .claude-plugin/marketplace.json to expose Claude plugins.";
    error(
      context,
      "coverage/manifest-listed",
      claudeExtensionPath(pluginPath),
      `Plugin ships a Claude extension but is missing from the Claude marketplace catalog.${hint}`,
    );
  }

  // An unreadable portable manifest leaves Codex presence unknown, so suppress target-required
  // rather than reporting a secondary error on top of the parse diagnostic.
  const anyShippedOrUnknown = PLUGIN_TARGETS.some((target) => shipped[target] !== false);
  if (!anyShippedOrUnknown) {
    error(
      context,
      "coverage/target-required",
      manifestPath,
      `Plugin targets no agent. Add "${CODEX_EXTENSION_FIELD}" for Codex, .claude-plugin/plugin.json for Claude Code, or .antigravity-plugin/plugin.json for Antigravity, plus any matching catalog entry.`,
    );
  }
}

// Shared across the Codex and Claude catalogs; both entry shapes satisfy this structural type.
type RepositoryAlignmentCatalog = {
  marketplacePath: string;
  localEntries: ReadonlyArray<{ name: string; sourcePath: string; pointer: string }>;
};

// Repository decision: AGENTS.md keeps plugin packaging under plugins/, and missingTargets resolves
// a plugin at plugins/<name>. The name and directory-name rules cannot catch an entry that points
// outside plugins/, so this rule is the one that enforces the convention.
export function validateLocalRepositoryAlignment(
  context: ValidationContext,
  catalog: RepositoryAlignmentCatalog,
): void {
  for (const entry of catalog.localEntries.values()) {
    const expected = `./plugins/${entry.name}`;
    if (entry.sourcePath !== expected) {
      error(
        context,
        "alignment/source-path",
        catalog.marketplacePath,
        `Local source path must be "${expected}"; found "${entry.sourcePath}".`,
        entry.pointer,
      );
    }
  }
}
