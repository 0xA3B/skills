import path from "node:path";

import { Effect } from "effect";

import { error, type ValidationContext } from "./diagnostics.ts";
import { isFile, readJsonObject } from "./files.ts";
import { jsonPointer, resolveRelativePath } from "./paths.ts";
import {
  getObject,
  getOptionalString,
  getString,
  isArray,
  isNonEmptyString,
  isObject,
} from "./schema.ts";
import { validateUrlString } from "./urls.ts";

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

const CLAUDE_MARKETPLACE_ROOT_KEYS = new Set([
  "$schema",
  "description",
  "name",
  "owner",
  "plugins",
]);

const CLAUDE_MARKETPLACE_OWNER_KEYS = new Set(["email", "name", "url"]);

const CLAUDE_MARKETPLACE_PLUGIN_KEYS = new Set(["description", "name", "source"]);

export const validateClaudeMarketplace = Effect.fn("validateClaudeMarketplace")(function* (
  context: ValidationContext,
) {
  const marketplacePath = path.join(context.repoRoot, ".claude-plugin", "marketplace.json");
  const marketplaceRoot = path.resolve(path.dirname(marketplacePath), "..");
  const localEntries: ClaudeCatalogEntry[] = [];

  if (!(yield* isFile(marketplacePath))) {
    return { localEntries, marketplacePath, present: false };
  }

  const marketplace = yield* readJsonObject(context, marketplacePath);
  if (marketplace === undefined) {
    return { localEntries, marketplacePath, present: true };
  }

  for (const key of Object.keys(marketplace)) {
    if (!CLAUDE_MARKETPLACE_ROOT_KEYS.has(key)) {
      error(
        context,
        "claude-marketplace/root-key",
        marketplacePath,
        `Unsupported Claude marketplace key "${key}" in this repository.`,
        jsonPointer(key),
      );
    }
  }

  getString(context, marketplace, "name", marketplacePath, "/name");
  getOptionalString(context, marketplace, "description", marketplacePath, "/description");

  const owner = getObject(context, marketplace, "owner", marketplacePath, "/owner");
  if (owner !== undefined) {
    for (const key of Object.keys(owner)) {
      if (!CLAUDE_MARKETPLACE_OWNER_KEYS.has(key)) {
        error(
          context,
          "claude-marketplace/owner-key",
          marketplacePath,
          `Unsupported Claude marketplace owner key "${key}".`,
          jsonPointer("owner", key),
        );
      }
    }
    getString(context, owner, "name", marketplacePath, "/owner/name");
    getOptionalString(context, owner, "email", marketplacePath, "/owner/email");
    const ownerUrl = getOptionalString(context, owner, "url", marketplacePath, "/owner/url");
    validateUrlString(context, ownerUrl, marketplacePath, "/owner/url", "url/http");
  }

  const plugins = marketplace["plugins"];
  if (!isArray(plugins)) {
    error(
      context,
      "claude-marketplace/plugins",
      marketplacePath,
      'Expected "plugins" to be an array.',
      "/plugins",
    );
    return { localEntries, marketplacePath, present: true };
  }

  const seenNames = new Set<string>();
  for (const [index, plugin] of plugins.entries()) {
    const pointer = `/plugins/${index}`;

    if (!isObject(plugin)) {
      error(
        context,
        "schema/object",
        marketplacePath,
        `Expected plugins[${index}] to be an object.`,
        pointer,
      );
      continue;
    }

    for (const key of Object.keys(plugin)) {
      if (!CLAUDE_MARKETPLACE_PLUGIN_KEYS.has(key)) {
        error(
          context,
          "claude-marketplace/plugin-key",
          marketplacePath,
          `Unsupported Claude marketplace plugin key "${key}" in this repository.`,
          `${pointer}${jsonPointer(key)}`,
        );
      }
    }

    const name = getString(context, plugin, "name", marketplacePath, `${pointer}/name`);
    getOptionalString(context, plugin, "description", marketplacePath, `${pointer}/description`);

    if (name !== undefined && seenNames.has(name)) {
      error(
        context,
        "claude-marketplace/duplicate-name",
        marketplacePath,
        `Duplicate Claude marketplace plugin name "${name}".`,
        `${pointer}/name`,
      );
    }

    if (name === undefined) {
      continue;
    }
    seenNames.add(name);

    const source = plugin["source"];
    if (!isNonEmptyString(source)) {
      error(
        context,
        "claude-marketplace/source",
        marketplacePath,
        'Expected "source" to be a "./"-prefixed local path. This repository hosts its Claude plugins in-tree.',
        `${pointer}/source`,
      );
      continue;
    }

    const pluginPath = resolveRelativePath(
      context,
      source,
      marketplaceRoot,
      marketplacePath,
      `${pointer}/source`,
      "claude-marketplace/source-path",
    );
    if (pluginPath === undefined) {
      continue;
    }

    localEntries.push({ name, pluginPath, pointer: `${pointer}/source`, sourcePath: source });
  }

  return { localEntries, marketplacePath, present: true };
});
