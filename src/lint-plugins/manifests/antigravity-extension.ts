import path from "node:path";

import { Effect } from "effect";

import { error, type ValidationContext } from "../diagnostics.ts";
import { isFile, readJsonObject } from "../files.ts";
import { isInside, isRealPathInside, jsonPointer } from "../paths.ts";
import { getOptionalBoolean, getOptionalString, getString, isArray } from "../schema.ts";
import { validateCommonManifestFields } from "./manifest-fields.ts";

// Antigravity plugin manifest (.antigravity-plugin/plugin.json). Source:
// https://antigravity.google/schemas/v1/plugin.json and
// https://antigravity.google/docs/build-plugins#manifest-file-pluginjson.
const ANTIGRAVITY_MANIFEST_SCHEMA_URL = "https://antigravity.google/schemas/v1/plugin.json";

const ANTIGRAVITY_MANIFEST_KEYS = new Set([
  "$schema",
  "author",
  "description",
  "disabled",
  "displayName",
  "homepage",
  "keywords",
  "license",
  "logo",
  "name",
  "repository",
  "suggestedPrompts",
  "version",
]);

const ANTIGRAVITY_MANIFEST_AUTHOR_KEYS = new Set(["email", "name", "url"]);

const ANTIGRAVITY_MANIFEST_ALIAS_KEYS = new Map<string, string>([
  ["display_name", "displayName"],
  ["suggested_prompts", "suggestedPrompts"],
]);

const ANTIGRAVITY_MANIFEST_DEPRECATED_KEYS = new Set(["source", "sourcePath", "source_path"]);

// Antigravity build-plugins strict/Marketplace naming rule: lowercase kebab-case.
const ANTIGRAVITY_MANIFEST_NAME_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

// Relative-path branch of the official Antigravity plugin schema's logo anyOf.
const ANTIGRAVITY_LOGO_PATH_PATTERN =
  /^(?![A-Za-z][A-Za-z0-9+.-]*:)(?!\/)\S.*\.(?:[Pp][Nn][Gg]|[Ss][Vv][Gg]|[Jj][Pp][Ee]?[Gg]|[Ww][Ee][Bb][Pp])$/;

const ANTIGRAVITY_SUGGESTED_PROMPTS_MAX = 3;

// Antigravity ships as a separate .antigravity-plugin/plugin.json manifest so plugins carry
// Antigravity presentation metadata until Antigravity reads it from
// extensions["com.google.antigravity"]
// (docs/adr/0008-antigravity-ships-target-extension-without-catalog.md).
export function antigravityExtensionPath(pluginPath: string): string {
  return path.join(pluginPath, ".antigravity-plugin", "plugin.json");
}

export type AntigravityExtensionOptions = {
  pluginPath: string;
};

// Validates .antigravity-plugin/plugin.json against Antigravity's v1 plugin schema plus this
// repository's stricter packaging rules (required $schema and displayName, canonical camelCase
// keys, object author aligned with plugin.json, and bundled local logo files). Returns the parsed
// manifest when readable and contained inside pluginPath.
export const validateAntigravityExtension = Effect.fn("validateAntigravityExtension")(function* (
  context: ValidationContext,
  options: AntigravityExtensionOptions,
) {
  const { pluginPath } = options;
  const manifestPath = antigravityExtensionPath(pluginPath);

  if ((yield* isFile(manifestPath)) && !(yield* isRealPathInside(pluginPath, manifestPath))) {
    const baseLabel = path.relative(context.repoRoot, pluginPath) || ".";
    error(
      context,
      "antigravity-manifest/path",
      manifestPath,
      `Antigravity extension must resolve inside ${baseLabel}.`,
    );
    return undefined;
  }

  const manifest = yield* readJsonObject(context, manifestPath);

  if (manifest === undefined) {
    return undefined;
  }

  for (const key of Object.keys(manifest)) {
    if (ANTIGRAVITY_MANIFEST_KEYS.has(key)) {
      continue;
    }

    const pointer = jsonPointer(key);
    if (key === "skills") {
      error(
        context,
        "antigravity-manifest/skills-path",
        manifestPath,
        'Do not set "skills" in the Antigravity extension; Antigravity auto-discovers skills/ and the field adds extra paths instead of replacing the default.',
        pointer,
      );
      continue;
    }

    const canonical = ANTIGRAVITY_MANIFEST_ALIAS_KEYS.get(key);
    if (canonical !== undefined) {
      error(
        context,
        "antigravity-manifest/key-alias",
        manifestPath,
        `Use "${canonical}" instead of the snake_case alias "${key}" in the Antigravity extension.`,
        pointer,
      );
      continue;
    }

    if (ANTIGRAVITY_MANIFEST_DEPRECATED_KEYS.has(key)) {
      error(
        context,
        "antigravity-manifest/deprecated-key",
        manifestPath,
        `Do not set deprecated import key "${key}" in the Antigravity extension.`,
        pointer,
      );
      continue;
    }

    error(
      context,
      "antigravity-manifest/key",
      manifestPath,
      `Unsupported Antigravity extension key "${key}" in this repository.`,
      pointer,
    );
  }

  // Repository policy: require the canonical Antigravity v1 schema URL (the schema itself leaves
  // $schema optional) so editor validation and manifest checks stay anchored to one version.
  if (manifest["$schema"] !== ANTIGRAVITY_MANIFEST_SCHEMA_URL) {
    error(
      context,
      "antigravity-manifest/schema",
      manifestPath,
      `Expected "$schema" to be "${ANTIGRAVITY_MANIFEST_SCHEMA_URL}" in this repository.`,
      "/$schema",
    );
  }

  // Repository policy: Antigravity's schema leaves displayName optional for local folders, but
  // this repository ships .antigravity-plugin/plugin.json specifically for presentation metadata.
  getString(context, manifest, "displayName", manifestPath, "/displayName");
  getOptionalBoolean(context, manifest, "disabled", manifestPath, "/disabled");

  const { author, name } = validateCommonManifestFields(context, manifest, {
    manifestPath,
    pluginPath,
  });

  if (name !== undefined && !ANTIGRAVITY_MANIFEST_NAME_PATTERN.test(name)) {
    error(
      context,
      "antigravity-manifest/name",
      manifestPath,
      `Antigravity plugin name "${name}" must be lowercase kebab-case matching ${ANTIGRAVITY_MANIFEST_NAME_PATTERN}.`,
      "/name",
    );
  }

  if (author !== undefined) {
    for (const key of Object.keys(author)) {
      if (!ANTIGRAVITY_MANIFEST_AUTHOR_KEYS.has(key)) {
        error(
          context,
          "antigravity-manifest/author-key",
          manifestPath,
          `Unsupported Antigravity plugin author key "${key}"; Antigravity permits name, email, and url.`,
          jsonPointer("author", key),
        );
      }
    }
  }

  const logo = getOptionalString(context, manifest, "logo", manifestPath, "/logo");
  if (logo !== undefined) {
    yield* validateAntigravityLogo(context, logo, pluginPath, manifestPath);
  }

  validateSuggestedPrompts(context, manifest["suggestedPrompts"], manifestPath);

  return manifest;
});

// Schema: suggestedPrompts is an array of 0-3 strings, each containing non-whitespace (\S).
// Validating the raw array directly preserves original item indices and total length when mixed
// invalid entries are present.
function validateSuggestedPrompts(
  context: ValidationContext,
  value: unknown,
  manifestPath: string,
): void {
  if (value === undefined) {
    return;
  }

  if (!isArray(value)) {
    error(
      context,
      "schema/string-array",
      manifestPath,
      'Expected "suggestedPrompts" to be a string array.',
      "/suggestedPrompts",
    );
    return;
  }

  if (value.length > ANTIGRAVITY_SUGGESTED_PROMPTS_MAX) {
    error(
      context,
      "antigravity-manifest/suggested-prompts-limit",
      manifestPath,
      `Expected suggestedPrompts to contain ${ANTIGRAVITY_SUGGESTED_PROMPTS_MAX} or fewer prompts.`,
      "/suggestedPrompts",
    );
  }

  for (const [index, item] of value.entries()) {
    const pointer = `/suggestedPrompts/${index}`;
    if (typeof item !== "string") {
      error(
        context,
        "schema/string-array",
        manifestPath,
        `Expected "suggestedPrompts[${index}]" to be a non-empty string.`,
        pointer,
      );
      continue;
    }
    if (!/\S/.test(item)) {
      error(
        context,
        "antigravity-manifest/suggested-prompt",
        manifestPath,
        `Expected suggestedPrompts[${index}] to contain non-whitespace text.`,
        pointer,
      );
    }
  }
}

// Repository policy (ADR 0001): plugins stay self-contained and offline-validatable, so only the
// bundled relative-path branch of the official logo schema is permitted here (not Google HTTPS
// URLs). Both lexical and symlink-resolved paths must remain inside pluginPath.
const validateAntigravityLogo = Effect.fn("validateAntigravityLogo")(function* (
  context: ValidationContext,
  logo: string,
  pluginPath: string,
  manifestPath: string,
) {
  if (!ANTIGRAVITY_LOGO_PATH_PATTERN.test(logo) || logo.split(/[/\\]/u).includes("..")) {
    error(
      context,
      "antigravity-manifest/logo",
      manifestPath,
      `Expected "logo" in this repository to be a plugin-relative .png, .svg, .jpg, .jpeg, or .webp path without ".." segments: ${logo}`,
      "/logo",
    );
    return;
  }

  const resolved = path.resolve(pluginPath, logo);
  if (!isInside(pluginPath, resolved)) {
    const baseLabel = path.relative(context.repoRoot, pluginPath) || ".";
    error(
      context,
      "antigravity-manifest/logo",
      manifestPath,
      `Path must stay inside ${baseLabel}: ${logo}`,
      "/logo",
    );
    return;
  }

  if (!(yield* isFile(resolved))) {
    error(
      context,
      "antigravity-manifest/logo-exists",
      manifestPath,
      `Expected "logo" to point to an existing file: ${logo}`,
      "/logo",
    );
    return;
  }

  if (!(yield* isRealPathInside(pluginPath, resolved))) {
    const baseLabel = path.relative(context.repoRoot, pluginPath) || ".";
    error(
      context,
      "antigravity-manifest/logo",
      manifestPath,
      `Resolved logo path must stay inside ${baseLabel}: ${logo}`,
      "/logo",
    );
  }
});
