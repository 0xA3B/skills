import path from "node:path";

import { Data, Effect, Schema } from "effect";

import { errorMessage } from "../error-message.ts";
import { readText } from "../read-text.ts";
import type { Agent } from "../skills/index.ts";

export type MarketplacePluginEntry = {
  pluginName: string;
  pluginPath: string;
};

class MarketplaceCatalogError extends Data.TaggedError("MarketplaceCatalogError")<{
  message: string;
  cause?: unknown;
}> {}

const isCatalog = Schema.is(Schema.Struct({ plugins: Schema.Array(Schema.Unknown) }));
const hasName = Schema.is(Schema.Struct({ name: Schema.NonEmptyString }));
// Claude lists relative paths directly. Codex wraps them in { source: "local", path }.
const hasLocalSource = Schema.is(
  Schema.Struct({
    source: Schema.Union([Schema.NonEmptyString, Schema.Struct({ path: Schema.NonEmptyString })]),
  }),
);

// Each agent installs from its own catalog, so marketplace-wide staging and enumeration must read
// the catalog for the lane under evaluation. A single-agent plugin ships in only one catalog.
export const listMarketplacePlugins = Effect.fn("listMarketplacePlugins")(function* (
  repoRoot: string,
  agent: Agent,
) {
  const catalogPath =
    agent === "claude"
      ? path.join(repoRoot, ".claude-plugin", "marketplace.json")
      : path.join(repoRoot, ".agents", "plugins", "marketplace.json");
  const content = yield* Effect.mapError(
    readText(catalogPath),
    (cause) =>
      new MarketplaceCatalogError({
        message: `Unable to read the ${agent} marketplace catalog at ${catalogPath}.`,
        cause,
      }),
  );
  const catalog = yield* Effect.try({
    try: (): unknown => JSON.parse(content),
    catch: (cause) =>
      new MarketplaceCatalogError({
        message: errorMessage(cause),
        cause,
      }),
  });
  if (!isCatalog(catalog)) {
    return yield* new MarketplaceCatalogError({
      message: `${catalogPath}: expected a marketplace catalog with a plugins array.`,
    });
  }

  const plugins: MarketplacePluginEntry[] = [];
  for (const [index, entry] of catalog.plugins.entries()) {
    if (!hasName(entry)) {
      return yield* new MarketplaceCatalogError({
        message: `${catalogPath}: plugins[${index}] is missing a plugin name.`,
      });
    }
    if (!hasLocalSource(entry)) {
      return yield* new MarketplaceCatalogError({
        message: `${catalogPath}: plugins[${index}] is missing a local source path.`,
      });
    }
    const source = entry.source;
    plugins.push({
      pluginName: entry.name,
      pluginPath: path.resolve(repoRoot, typeof source === "string" ? source : source.path),
    });
  }
  return plugins;
});
