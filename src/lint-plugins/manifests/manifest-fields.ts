import path from "node:path";
import { isDeepStrictEqual } from "node:util";

import { error, type ValidationContext } from "../diagnostics.ts";
import {
  getOptionalObject,
  getOptionalString,
  getString,
  type JsonObject,
  validateStringArray,
} from "../schema.ts";
import { validateUrlString } from "../urls.ts";

// Agent Plugins 1.0.0 portable manifest closed key set (additionalProperties: false). Source:
// https://agent-plugins.org/schemas/1.0.0/plugin.schema.json.
export const PORTABLE_MANIFEST_KEYS = new Set([
  "$schema",
  "author",
  "description",
  "extensions",
  "homepage",
  "keywords",
  "license",
  "name",
  "repository",
  "version",
]);

export type ManifestLocation = {
  manifestPath: string;
  pluginPath: string;
};

export type CommonManifestFields = {
  author?: JsonObject;
  name?: string;
};

// The manifest-field contract shared by the portable manifest and file-based target extensions
// (Claude and Antigravity). All manifest validators call this so field, directory-alignment, and
// author rules cannot drift across targets.
export function validateCommonManifestFields(
  context: ValidationContext,
  manifest: JsonObject,
  location: ManifestLocation,
): CommonManifestFields {
  const { manifestPath } = location;
  const manifestName = getString(context, manifest, "name", manifestPath, "/name");
  // Repository decision: Agent Plugins 1.0.0 leaves version and description optional, but version
  // lockstep and the catalogs depend on both, so this repository requires them in every manifest.
  getString(context, manifest, "version", manifestPath, "/version");
  getString(context, manifest, "description", manifestPath, "/description");

  const repository = getOptionalString(
    context,
    manifest,
    "repository",
    manifestPath,
    "/repository",
  );
  validateUrlString(context, repository, manifestPath, "/repository", "url/http");

  const homepage = getOptionalString(context, manifest, "homepage", manifestPath, "/homepage");
  validateUrlString(context, homepage, manifestPath, "/homepage", "url/http");

  if (manifestName !== undefined && path.basename(location.pluginPath) !== manifestName) {
    error(
      context,
      "alignment/directory-name",
      manifestPath,
      `Plugin directory "${path.basename(location.pluginPath)}" does not match manifest name "${manifestName}".`,
      "/name",
    );
  }

  const author = getOptionalObject(context, manifest, "author", manifestPath, "/author");
  if (author !== undefined) {
    getString(context, author, "name", manifestPath, "/author/name");
    const authorUrl = getOptionalString(context, author, "url", manifestPath, "/author/url");
    validateUrlString(context, authorUrl, manifestPath, "/author/url", "url/http");
    getOptionalString(context, author, "email", manifestPath, "/author/email");
  }

  getOptionalString(context, manifest, "license", manifestPath, "/license");
  validateStringArray(context, manifest["keywords"], "keywords", manifestPath, "/keywords", {
    required: false,
  });

  return {
    ...(author === undefined ? {} : { author }),
    ...(manifestName === undefined ? {} : { name: manifestName }),
  };
}

// Fields a target extension manifest may duplicate from the portable manifest. $schema is
// per-manifest (each extension declares its own schema URL when one exists) and extensions is
// portable-only, so every other portable key is compared against plugin.json.
const SHARED_PORTABLE_KEYS = new Set(
  [...PORTABLE_MANIFEST_KEYS].filter((key) => key !== "$schema" && key !== "extensions"),
);

export type PortableAlignmentOptions = {
  extensionLabel: string;
  extensionManifest: JsonObject;
  manifestPath: string;
  portableManifest: JsonObject;
  ruleId: string;
};

// The portable manifest (plugin.json) is authoritative; any shared field a target extension
// duplicates must match it structurally so metadata and versions stay in lockstep across targets.
export function validatePortableManifestAlignment(
  context: ValidationContext,
  options: PortableAlignmentOptions,
): void {
  const { extensionLabel, extensionManifest, manifestPath, portableManifest, ruleId } = options;
  for (const key of Object.keys(extensionManifest)) {
    if (!SHARED_PORTABLE_KEYS.has(key)) {
      continue;
    }
    const extensionValue = extensionManifest[key];
    const portableValue = portableManifest[key];
    if (!isDeepStrictEqual(extensionValue, portableValue)) {
      error(
        context,
        ruleId,
        manifestPath,
        `${extensionLabel} "${key}" (${JSON.stringify(extensionValue)}) does not match the portable manifest (${portableValue === undefined ? "absent" : JSON.stringify(portableValue)}); plugin.json is authoritative.`,
        `/${key}`,
      );
    }
  }
}

export type DisplayNameDeclaration = {
  displayName: string;
  label: string;
  manifestPath: string;
  pointer: string;
};

// Every target extension that exposes a display name for one plugin must agree so each target
// presents the same plugin name. The first declaration serves as the baseline for comparison.
export function validateDisplayNameAlignment(
  context: ValidationContext,
  declarations: readonly DisplayNameDeclaration[],
): void {
  const baseline = declarations[0];
  if (baseline === undefined) {
    return;
  }
  for (const declaration of declarations.slice(1)) {
    if (declaration.displayName !== baseline.displayName) {
      error(
        context,
        "alignment/display-name",
        declaration.manifestPath,
        `${declaration.label} displayName "${declaration.displayName}" does not match ${baseline.label} displayName "${baseline.displayName}".`,
        declaration.pointer,
      );
    }
  }
}
