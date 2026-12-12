import path from "node:path";

import { Effect, Schema } from "effect";

import { error, type ValidationContext } from "../diagnostics.ts";
import { readJsonObject } from "../files.ts";
import { jsonPointer } from "../paths.ts";
import { getObject, getOptionalObject, isObject, type JsonObject } from "../schema.ts";
import {
  CODEX_EXTENSION_NAMESPACE,
  CODEX_EXTENSION_POINTER,
  validateCodexExtension,
} from "./codex-extension.ts";
import { PORTABLE_MANIFEST_KEYS, validateCommonManifestFields } from "./manifest-fields.ts";

// Agent Plugins 1.0.0 portable manifest (plugin.json at the plugin root). Source of every rule:
// https://agent-plugins.org/schemas/1.0.0/plugin.schema.json, normative text at
// https://agent-plugins.org/specification.
const PORTABLE_MANIFEST_SCHEMA_URL = "https://agent-plugins.org/schemas/1.0.0/plugin.schema.json";

const PORTABLE_MANIFEST_AUTHOR_KEYS = new Set(["email", "name", "url"]);

// plugin.schema.json name: minLength 1, maxLength 64, pattern below (verbatim).
const PORTABLE_MANIFEST_NAME_PATTERN = /^(?!.*(?:--|\.\.))[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?$/;

const isPortableManifestName = Schema.is(
  Schema.NonEmptyString.check(
    Schema.isMaxLength(64),
    Schema.isPattern(PORTABLE_MANIFEST_NAME_PATTERN),
  ),
);

// The portable manifest: plugin.json at the plugin root, the one manifest every plugin ships and
// the authoritative source for fields the target extensions duplicate. Rules follow Agent Plugins
// 1.0.0 plus the repository decisions noted inline.
export type PortableManifestOptions = {
  pluginPath: string;
};

export type PortableManifestResult = {
  codexExtension: JsonObject | undefined;
  manifest: JsonObject;
};

export function portableManifestPath(pluginPath: string): string {
  return path.join(pluginPath, "plugin.json");
}

export function codexExtension(manifest: JsonObject): JsonObject | undefined {
  const extensions = manifest["extensions"];
  if (!isObject(extensions)) {
    return undefined;
  }
  const extension = extensions[CODEX_EXTENSION_NAMESPACE];
  return isObject(extension) ? extension : undefined;
}

export function codexInterface(manifest: JsonObject): JsonObject | undefined {
  const manifestInterface = codexExtension(manifest)?.["interface"];
  return isObject(manifestInterface) ? manifestInterface : undefined;
}

export const validatePortableManifest = Effect.fn("validatePortableManifest")(function* (
  context: ValidationContext,
  options: PortableManifestOptions,
) {
  const { pluginPath } = options;
  const manifestPath = portableManifestPath(pluginPath);
  const manifest = yield* readJsonObject(context, manifestPath);
  if (manifest === undefined) {
    return undefined;
  }

  // plugin.schema.json: additionalProperties is false, so any key outside the schema is an error.
  for (const key of Object.keys(manifest)) {
    if (!PORTABLE_MANIFEST_KEYS.has(key)) {
      error(
        context,
        "portable-manifest/key",
        manifestPath,
        `Unsupported portable manifest key "${key}"; Agent Plugins 1.0.0 closes the manifest schema. Client-specific data belongs under "extensions".`,
        jsonPointer(key),
      );
    }
  }

  // plugin.schema.json: $schema is required and its value is a const.
  if (manifest["$schema"] !== PORTABLE_MANIFEST_SCHEMA_URL) {
    error(
      context,
      "portable-manifest/schema",
      manifestPath,
      `Expected "$schema" to be "${PORTABLE_MANIFEST_SCHEMA_URL}".`,
      "/$schema",
    );
  }

  const { author, name } = validateCommonManifestFields(context, manifest, {
    manifestPath,
    pluginPath,
  });

  // plugin.schema.json: name minLength 1, maxLength 64, and PORTABLE_MANIFEST_NAME_PATTERN.
  if (name !== undefined && !isPortableManifestName(name)) {
    error(
      context,
      "portable-manifest/name",
      manifestPath,
      `Plugin name "${name}" must be 1-64 characters of lowercase letters, digits, "-", or "."; start and end alphanumeric; and contain no "--" or "..".`,
      "/name",
    );
  }

  // plugin.schema.json: author permits only name, email, and url.
  if (author !== undefined) {
    for (const key of Object.keys(author)) {
      if (!PORTABLE_MANIFEST_AUTHOR_KEYS.has(key)) {
        error(
          context,
          "portable-manifest/author-key",
          manifestPath,
          `Unsupported author key "${key}"; Agent Plugins 1.0.0 permits name, email, and url.`,
          jsonPointer("author", key),
        );
      }
    }
  }

  // Repository decision: only Codex reads its target extension from plugin.json's extensions
  // block today (other targets use separate target extension files), so any other namespace is a
  // typo until a target adopts one. The spec itself tells clients to ignore namespaces they do not
  // implement.
  const extensions = getOptionalObject(
    context,
    manifest,
    "extensions",
    manifestPath,
    "/extensions",
  );
  let extension: JsonObject | undefined;
  if (extensions !== undefined) {
    for (const namespace of Object.keys(extensions)) {
      if (namespace !== CODEX_EXTENSION_NAMESPACE) {
        error(
          context,
          "portable-manifest/extension-namespace",
          manifestPath,
          `Unsupported extension namespace "${namespace}"; this repository currently uses "${CODEX_EXTENSION_NAMESPACE}" under extensions and separate target extension files for other plugin targets.`,
          jsonPointer("extensions", namespace),
        );
      }
    }
    if (extensions[CODEX_EXTENSION_NAMESPACE] !== undefined) {
      extension = getObject(
        context,
        extensions,
        CODEX_EXTENSION_NAMESPACE,
        manifestPath,
        CODEX_EXTENSION_POINTER,
      );
    }
  }

  if (extension !== undefined) {
    yield* validateCodexExtension(context, extension, {
      manifestPath,
      pluginPath,
    });
  }

  return { codexExtension: extension, manifest } satisfies PortableManifestResult;
});
