export type JsonObject = Record<string, unknown>;

export type LocalCatalogEntry = {
  category: string | undefined;
  name: string;
  pluginPath: string;
  pointer: string;
  sourcePath: string;
};

export type Catalog = {
  localEntries: LocalCatalogEntry[];
  marketplacePath: string;
};

export type ClaudeCatalogEntry = {
  name: string;
  pluginPath: string;
  pointer: string;
  sourcePath: string;
};

export type ClaudeCatalog = {
  localEntries: ClaudeCatalogEntry[];
  marketplacePath: string;
  present: boolean;
};

export type PluginTarget = "antigravity" | "claude" | "codex";

export const PLUGIN_TARGETS: readonly PluginTarget[] = ["antigravity", "claude", "codex"];

export type PluginTargets = Record<PluginTarget, boolean>;

export function allPluginTargets(): PluginTargets {
  return {
    antigravity: true,
    claude: true,
    codex: true,
  };
}

// Eval lanes currently implemented by src/trigger-evals/. Trigger-fixture routing assertions and
// compound cases only execute on targets with an eval lane.
export function evalLaneTargets(targets: PluginTargets): PluginTargets {
  return {
    antigravity: false,
    claude: targets.claude,
    codex: targets.codex,
  };
}

// Catalog-backed targets require a matching repository marketplace catalog entry; non-catalog
// targets (such as Antigravity) are declared by their target extension alone.
export type CatalogListedTargets = {
  claude: boolean;
  codex: boolean;
};

// An unreadable portable manifest leaves Codex presence unknown, not absent.
export type PluginTargetPresence = {
  antigravity: boolean;
  claude: boolean;
  codex: boolean | undefined;
};
