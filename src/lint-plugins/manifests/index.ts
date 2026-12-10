// Per-plugin manifest validation: plugin manifest layout, portable manifest, target extensions
// (Codex, Claude, Antigravity), cross-manifest field and displayName alignment, and catalog-entry
// alignment. Individual extension validators stay private inside this sub-package; the manifest
// path helpers and Codex extension field/pointer constants stay exported so repository-level target
// coverage in coverage.ts can point diagnostics at manifest locations without coupling manifests/
// to catalog presence.
export { claudeExtensionPath } from "./claude-extension.js";
export { CODEX_EXTENSION_FIELD, CODEX_EXTENSION_POINTER } from "./codex-extension.js";
export { portableManifestPath } from "./portable-manifest.js";
export {
  type PluginCatalogDeclarations,
  type PluginManifestValidation,
  validatePluginManifests,
} from "./validate.js";
