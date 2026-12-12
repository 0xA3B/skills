import path from "node:path";

import { Effect } from "effect";

import {
  validateClaudeMarketplace,
  type ClaudeCatalog,
  type ClaudeCatalogEntry,
} from "./claude-marketplace.ts";
import { validateLocalRepositoryAlignment, validatePluginTargets } from "./coverage.ts";
import { error, type ValidationContext } from "./diagnostics.ts";
import { isDirectory, readdirNames } from "./files.ts";
import { validatePluginManifests } from "./manifests/index.ts";
import { validateMarketplace, type Catalog, type LocalCatalogEntry } from "./marketplace.ts";
import {
  PLUGIN_TARGETS,
  type PluginTarget,
  type PluginTargetPresence,
  type PluginTargets,
} from "./targets.ts";

type PluginDeclarations = {
  pluginPath: string;
  codex: LocalCatalogEntry[];
  claude: ClaudeCatalogEntry[];
};

// Returns only known missing targets; an unreadable portable manifest already has a diagnostic.
export type FindMissingPluginTargets = (
  pluginName: string,
  required: PluginTargets,
) => PluginTarget[];

export type PluginRepository = {
  catalog: Catalog;
  claudeCatalog: ClaudeCatalog;
  plugins: ReadonlyArray<{ pluginPath: string; targets: PluginTargets }>;
  missingTargets: FindMissingPluginTargets;
};

// One lint-run snapshot owns discovery, source checks, and target relationships. Catalog readers
// retain declarations even when their files are missing. Joining by path never discards entries.
// All plugin facts are resolved before skill routing checks consult another plugin's targets.
export const validatePluginRepository = Effect.fn("validatePluginRepository")(function* (
  context: ValidationContext,
) {
  const catalog = yield* validateMarketplace(context);
  const claudeCatalog = yield* validateClaudeMarketplace(context);
  validateLocalRepositoryAlignment(context, catalog);
  validateLocalRepositoryAlignment(context, claudeCatalog);

  const units = new Map<string, PluginDeclarations>();
  function unitFor(pluginPath: string): PluginDeclarations {
    const key = path.resolve(pluginPath);
    let unit = units.get(key);
    if (unit === undefined) {
      unit = { pluginPath: key, codex: [], claude: [] };
      units.set(key, unit);
    }
    return unit;
  }

  // Scan exactly plugins/<name>; never enter agent worktrees, nested bundles, or retired skills.
  const pluginsPath = path.join(context.repoRoot, "plugins");
  if (yield* isDirectory(pluginsPath)) {
    for (const name of yield* readdirNames(pluginsPath)) {
      unitFor(path.join(pluginsPath, name));
    }
  }
  for (const entry of catalog.localEntries) {
    unitFor(entry.pluginPath).codex.push(entry);
  }
  for (const entry of claudeCatalog.localEntries) {
    unitFor(entry.pluginPath).claude.push(entry);
  }

  const plugins: Array<{ pluginPath: string; targets: PluginTargets }> = [];
  const shippedTargets = new Map<string, PluginTargetPresence>();
  for (const unit of [...units.values()].sort((a, b) => a.pluginPath.localeCompare(b.pluginPath))) {
    const { pluginPath } = unit;
    const directoryExists = yield* isDirectory(pluginPath);
    const manifests = directoryExists
      ? yield* validatePluginManifests(context, pluginPath, {
          codex: unit.codex,
          claude: unit.claude,
        })
      : undefined;
    validateSources(
      context,
      unit.codex,
      catalog.marketplacePath,
      "marketplace",
      directoryExists,
      manifests?.sourceManifests.portable ?? false,
      "plugin.json",
    );
    validateSources(
      context,
      unit.claude,
      claudeCatalog.marketplacePath,
      "claude-marketplace",
      directoryExists,
      manifests?.sourceManifests.claude ?? false,
      ".claude-plugin/plugin.json",
    );
    if (manifests === undefined) {
      continue;
    }

    const { shipped } = manifests;
    const listed = { claude: unit.claude.length > 0, codex: unit.codex.length > 0 };
    shippedTargets.set(pluginPath, shipped);
    plugins.push({
      pluginPath,
      targets: {
        antigravity: shipped.antigravity,
        claude: shipped.claude || listed.claude,
        codex: shipped.codex === true || listed.codex,
      },
    });
    validatePluginTargets(context, {
      pluginPath,
      listed,
      shipped,
      claudeCatalogPresent: claudeCatalog.present,
    });
  }
  return {
    catalog,
    claudeCatalog,
    plugins,
    missingTargets(pluginName, required) {
      const shipped = shippedTargets.get(path.resolve(context.repoRoot, "plugins", pluginName));
      return PLUGIN_TARGETS.filter(
        (target) => required[target] && (shipped === undefined || shipped[target] === false),
      );
    },
  } satisfies PluginRepository;
});

function validateSources(
  context: ValidationContext,
  entries: ReadonlyArray<ClaudeCatalogEntry>,
  marketplacePath: string,
  prefix: "marketplace" | "claude-marketplace",
  directoryExists: boolean,
  manifestExists: boolean,
  manifestName: string,
): void {
  for (const entry of entries) {
    if (!directoryExists) {
      error(
        context,
        `${prefix}/source-exists`,
        marketplacePath,
        `Plugin path does not exist or is not a directory: ${entry.sourcePath}`,
        entry.pointer,
      );
    } else if (!manifestExists) {
      error(
        context,
        `${prefix}/source-manifest`,
        marketplacePath,
        `Plugin path is missing ${manifestName}: ${entry.sourcePath}`,
        entry.pointer,
      );
    }
  }
}
