import os from "node:os";
import path from "node:path";

import { Effect, FileSystem } from "effect";

import { errorMessage } from "../../error-message.ts";
import { readText } from "../../read-text.ts";
import { LaneError } from "./lane.ts";
import type { StagedPlugin } from "./staging.ts";

export const EVAL_MARKETPLACE_NAME = "trigger-eval";

type CodexHomeOptions = {
  codexHome: string;
  sourceCodexHome?: string;
  workspacePath: string;
  model: string;
  effort: string;
  marketplaceName?: string;
  // Local marketplace source directory. Kept outside the case workspace so the case cwd holds only
  // fixture files; defaults to the workspace for callers that stage the catalog there.
  marketplaceSourcePath?: string;
  pluginNames?: string[];
};

// The eval pins model and model_reasoning_effort explicitly so trigger results stay reproducible
// across machines; those keys are deliberately not inherited from the source config.
const TOP_LEVEL_CONFIG_KEYS = new Set([
  "model_reasoning_summary",
  "model_verbosity",
  "hide_agent_reasoning",
  "personality",
  "project_doc_max_bytes",
  "web_search",
]);

export const prepareCodexHome = Effect.fn("prepareCodexHome")(function* (
  options: CodexHomeOptions,
) {
  const fs = yield* FileSystem.FileSystem;
  const sourceCodexHome = options.sourceCodexHome ?? path.join(os.homedir(), ".codex");
  yield* fs.makeDirectory(options.codexHome, { recursive: true });
  const auth = path.join(options.codexHome, "auth.json");
  // A failed copy can leave a partial file. Wait for the copy before finalization can remove it.
  yield* Effect.addFinalizer(() => fs.remove(auth, { force: true }).pipe(Effect.orDie));
  yield* fs.copyFile(path.join(sourceCodexHome, "auth.json"), auth).pipe(
    Effect.uninterruptible,
    Effect.mapError(
      (cause) =>
        new LaneError({
          message: `Unable to copy required Codex auth.json into the trigger-eval CODEX_HOME: ${errorMessage(cause)}`,
          cause,
        }),
    ),
  );
  // Optional compatibility file.
  yield* Effect.ignore(
    fs.copyFile(
      path.join(sourceCodexHome, "installation_id"),
      path.join(options.codexHome, "installation_id"),
    ),
  );
  const inheritedLines = yield* readTopLevelConfigLines(path.join(sourceCodexHome, "config.toml"));
  yield* fs.writeFileString(
    path.join(options.codexHome, "config.toml"),
    buildEvalConfig(inheritedLines, options),
  );
});

function buildEvalConfig(inheritedLines: string[], options: CodexHomeOptions): string {
  const configLines = [
    ...inheritedLines,
    `model = ${tomlString(options.model)}`,
    `model_reasoning_effort = ${tomlString(options.effort)}`,
    'approval_policy = "never"',
    'sandbox_mode = "read-only"',
    "",
    "[features]",
    "plugins = true",
    "shell_snapshot = false",
    // Codex lists skills by name only by default. A trigger eval tests the description, so the model
    // must see it.
    "omit_skill_descriptions = false",
    "",
    // Codex's own skills would compete with the staged ones, and no report would show it.
    "[skills.bundled]",
    "enabled = false",
    "",
    "[shell_environment_policy]",
    'inherit = "core"',
    "",
    `[projects.${tomlString(options.workspacePath)}]`,
    'trust_level = "trusted"',
    "",
  ];

  if (
    options.marketplaceName !== undefined &&
    options.pluginNames !== undefined &&
    options.pluginNames.length > 0
  ) {
    configLines.push(
      `[marketplaces.${tomlString(options.marketplaceName)}]`,
      'source_type = "local"',
      `source = ${tomlString(options.marketplaceSourcePath ?? options.workspacePath)}`,
      "",
    );
    for (const pluginName of options.pluginNames) {
      configLines.push(
        `[plugins.${tomlString(`${pluginName}@${options.marketplaceName}`)}]`,
        "enabled = true",
        "",
      );
    }
  }

  return configLines.join("\n");
}

const readTopLevelConfigLines = Effect.fn("readTopLevelConfigLines")(function* (
  configPath: string,
) {
  const content = yield* readText(configPath).pipe(
    Effect.catchIf(
      (error) => error.reason._tag === "NotFound",
      () => Effect.succeed(""),
    ),
  );

  const lines: string[] = [];

  for (const line of content.split(/\r?\n/)) {
    if (line.trimStart().startsWith("[")) {
      break;
    }

    const match = line.match(/^(?<key>[A-Za-z0-9_]+)\s*=/);
    if (match?.groups?.["key"] !== undefined && TOP_LEVEL_CONFIG_KEYS.has(match.groups["key"])) {
      lines.push(line);
    }
  }

  return lines;
});

function tomlString(value: string): string {
  // TOML basic strings and JSON strings overlap for the path characters produced by os.homedir() and
  // plugin/marketplace identifiers. JSON.stringify is used as a deliberate simplification; values
  // containing \b, \f, or non-BMP unicode would need proper TOML escaping.
  return JSON.stringify(value);
}

// Codex installs plugins from a local marketplace catalog; the eval writes one listing every
// staged plugin beside the staged copies.
export const writeCodexMarketplaceCatalog = Effect.fn("writeCodexMarketplaceCatalog")(function* (
  deploymentPath: string,
  stagedPlugins: StagedPlugin[],
) {
  const fs = yield* FileSystem.FileSystem;
  yield* fs.makeDirectory(path.join(deploymentPath, ".agents", "plugins"), { recursive: true });
  yield* fs.writeFileString(
    path.join(deploymentPath, ".agents", "plugins", "marketplace.json"),
    JSON.stringify(buildMarketplace(stagedPlugins), null, 2),
  );
});

// Codex reads skill bodies from the plugin cache, so staged plugins are copied there per case.
export const stageCodexPluginCaches = Effect.fn("stageCodexPluginCaches")(function* (
  codexHome: string,
  stagedPlugins: StagedPlugin[],
) {
  const fs = yield* FileSystem.FileSystem;
  for (const stagedPlugin of stagedPlugins) {
    const cachedPluginPath = path.join(
      codexHome,
      "plugins",
      "cache",
      EVAL_MARKETPLACE_NAME,
      stagedPlugin.pluginName,
      stagedPlugin.version,
    );
    yield* fs.makeDirectory(path.dirname(cachedPluginPath), { recursive: true });
    yield* fs.copy(stagedPlugin.sourcePath, cachedPluginPath);
  }
});

function buildMarketplace(stagedPlugins: StagedPlugin[]): unknown {
  return {
    name: EVAL_MARKETPLACE_NAME,
    interface: {
      displayName: "Trigger Eval Marketplace",
    },
    plugins: stagedPlugins.map((stagedPlugin) => ({
      name: stagedPlugin.pluginName,
      source: {
        source: "local",
        path: `./plugins/${stagedPlugin.pluginName}`,
      },
      policy: {
        installation: "AVAILABLE",
        authentication: "ON_INSTALL",
      },
      category: "Productivity",
    })),
  };
}
