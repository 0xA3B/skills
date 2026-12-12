import { Effect } from "effect";

import { error, type ValidationContext } from "../diagnostics.ts";
import { isFile } from "../files.ts";
import { jsonPointer, resolveRelativePath } from "../paths.ts";
import {
  getObject,
  getOptionalString,
  getString,
  isArray,
  isHexColor,
  isNonEmptyString,
  isObject,
  type JsonObject,
  validateStringArray,
} from "../schema.ts";
import { validateUrlString } from "../urls.ts";
import type { ManifestLocation } from "./manifest-fields.ts";

// Codex reads its plugin metadata from the extensions.com.openai namespace of the portable
// manifest. Source: https://developers.openai.com/codex/plugins/build ("Put OpenAI-specific
// presentation, registered MCP server mappings, and hook settings under extensions.com.openai");
// no JSON Schema is published for the namespace, so the key set follows that page's example.
export const CODEX_EXTENSION_NAMESPACE = "com.openai";

const CODEX_EXTENSION_KEYS = new Set(["apps", "hooks", "interface"]);

// The Codex extension's dotted field name as it appears in messages, and its JSON pointer.
export const CODEX_EXTENSION_FIELD = `extensions.${CODEX_EXTENSION_NAMESPACE}`;
export const CODEX_EXTENSION_POINTER = `/extensions/${CODEX_EXTENSION_NAMESPACE}`;

// A plugin-relative file path the Codex extension names.
type CodexPathRule = {
  fieldName: string;
  pointer: string;
  value: unknown;
};

// The Codex extension: the extensions.com.openai payload of the portable manifest. Codex reads
// interface (presentation), apps (registered MCP server mappings), and hooks from it and treats it
// as the whole Codex extension. Source: https://developers.openai.com/codex/plugins/build.
export const validateCodexExtension = Effect.fn("validateCodexExtension")(function* (
  context: ValidationContext,
  extension: JsonObject,
  location: ManifestLocation,
) {
  for (const key of Object.keys(extension)) {
    if (!CODEX_EXTENSION_KEYS.has(key)) {
      error(
        context,
        "codex-extension/key",
        location.manifestPath,
        `Unsupported Codex extension key "${key}"; Codex reads apps, hooks, and interface from ${CODEX_EXTENSION_FIELD}.`,
        `${CODEX_EXTENSION_POINTER}${jsonPointer(key)}`,
      );
    }
  }

  // Repository decision (plugins/AGENTS.md): the Codex extension carries the interface block, since
  // the extension alone makes the plugin Codex-targeted and Codex renders the plugin from it.
  const manifestInterface = getObject(
    context,
    extension,
    "interface",
    location.manifestPath,
    `${CODEX_EXTENSION_POINTER}/interface`,
  );
  if (manifestInterface !== undefined) {
    validatePluginInterface(context, manifestInterface, location, CODEX_EXTENSION_POINTER);
  }

  yield* validateComponentPaths(context, extension, location, CODEX_EXTENSION_POINTER);
});

// Codex plugin interface metadata. Source: https://developers.openai.com/codex/plugins/build,
// the extensions.com.openai.interface example, and the plugin-creator reference in
// https://github.com/openai/codex (codex-rs/skills/src/assets/samples/plugin-creator/references/plugin-json-spec.md).
function validatePluginInterface(
  context: ValidationContext,
  manifestInterface: JsonObject,
  location: ManifestLocation,
  pointerBase: string,
): void {
  const { manifestPath } = location;
  const pointer = `${pointerBase}/interface`;
  for (const fieldName of ["displayName", "shortDescription", "longDescription", "developerName"]) {
    getString(context, manifestInterface, fieldName, manifestPath, `${pointer}/${fieldName}`);
  }
  getString(context, manifestInterface, "category", manifestPath, `${pointer}/category`);

  validateStringArray(
    context,
    manifestInterface["capabilities"],
    "interface.capabilities",
    manifestPath,
    `${pointer}/capabilities`,
    { required: true },
  );
  const defaultPrompts = validateStringArray(
    context,
    manifestInterface["defaultPrompt"],
    "interface.defaultPrompt",
    manifestPath,
    `${pointer}/defaultPrompt`,
    { required: false },
  );
  if (defaultPrompts !== undefined && defaultPrompts.length > 3) {
    error(
      context,
      "manifest/default-prompt-limit",
      manifestPath,
      "Expected interface.defaultPrompt to contain 3 or fewer prompts because Codex UI surfaces only the first 3.",
      `${pointer}/defaultPrompt`,
    );
  }

  for (const fieldName of ["websiteURL", "privacyPolicyURL", "termsOfServiceURL"]) {
    const url = getOptionalString(
      context,
      manifestInterface,
      fieldName,
      manifestPath,
      `${pointer}/${fieldName}`,
    );
    validateUrlString(context, url, manifestPath, `${pointer}/${fieldName}`, "url/http");
  }

  const brandColor = getOptionalString(
    context,
    manifestInterface,
    "brandColor",
    manifestPath,
    `${pointer}/brandColor`,
  );
  if (brandColor !== undefined && !isHexColor(brandColor)) {
    error(
      context,
      "manifest/brand-color",
      manifestPath,
      "Expected interface.brandColor to be a 6-digit hex color.",
      `${pointer}/brandColor`,
    );
  }
}

// Plugin-relative paths the Codex extension may name: apps, hooks, and interface assets. Every
// path resolves from the plugin root.
const validateComponentPaths = Effect.fn("validateComponentPaths")(function* (
  context: ValidationContext,
  extension: JsonObject,
  location: ManifestLocation,
  pointerBase: string,
) {
  const pathRules: CodexPathRule[] = [
    {
      fieldName: "apps",
      pointer: `${pointerBase}/apps`,
      value: extension["apps"],
    },
  ];

  const manifestInterface = isObject(extension["interface"]) ? extension["interface"] : undefined;
  if (manifestInterface !== undefined) {
    const interfacePointer = `${pointerBase}/interface`;
    pathRules.push(
      {
        fieldName: "interface.composerIcon",
        pointer: `${interfacePointer}/composerIcon`,
        value: manifestInterface["composerIcon"],
      },
      {
        fieldName: "interface.logo",
        pointer: `${interfacePointer}/logo`,
        value: manifestInterface["logo"],
      },
    );

    const screenshots = manifestInterface["screenshots"];
    if (screenshots !== undefined) {
      const screenshotsPointer = `${interfacePointer}/screenshots`;
      validateStringArray(
        context,
        screenshots,
        "interface.screenshots",
        location.manifestPath,
        screenshotsPointer,
        { required: true },
      );
      if (isArray(screenshots)) {
        // Walk the raw array so path diagnostics keep each entry's original index even when an
        // earlier element failed the string check above.
        for (const [index, screenshot] of screenshots.entries()) {
          if (isNonEmptyString(screenshot)) {
            pathRules.push({
              fieldName: `interface.screenshots[${index}]`,
              pointer: `${screenshotsPointer}/${index}`,
              value: screenshot,
            });
          }
        }
      }
    }
  }

  yield* validateManifestPathRules(context, pathRules, location);
  yield* validateHooksPath(context, extension["hooks"], location, `${pointerBase}/hooks`);
});

const validateManifestPathRules = Effect.fn("validateManifestPathRules")(function* (
  context: ValidationContext,
  pathRules: CodexPathRule[],
  location: ManifestLocation,
) {
  for (const rule of pathRules) {
    if (rule.value === undefined) {
      continue;
    }

    if (!isNonEmptyString(rule.value)) {
      error(
        context,
        "manifest/path-type",
        location.manifestPath,
        `Expected "${rule.fieldName}" to be a non-empty string path.`,
        rule.pointer,
      );
      continue;
    }

    const resolved = resolveRelativePath(
      context,
      rule.value,
      location.pluginPath,
      location.manifestPath,
      rule.pointer,
      "manifest/path",
    );
    if (resolved === undefined) {
      continue;
    }

    if (!(yield* isFile(resolved))) {
      error(
        context,
        "manifest/path-exists",
        location.manifestPath,
        `Expected "${rule.fieldName}" to point to an existing file: ${rule.value}`,
        rule.pointer,
      );
    }
  }
});

const validateHooksPath = Effect.fn("validateHooksPath")(function* (
  context: ValidationContext,
  value: unknown,
  location: ManifestLocation,
  pointer: string,
) {
  if (value === undefined) {
    return;
  }

  if (typeof value === "string") {
    yield* validateManifestPathRules(context, [{ fieldName: "hooks", pointer, value }], location);
    return;
  }

  if (isArray(value)) {
    for (const [index, item] of value.entries()) {
      if (typeof item === "string") {
        yield* validateManifestPathRules(
          context,
          [
            {
              fieldName: `hooks[${index}]`,
              pointer: `${pointer}/${index}`,
              value: item,
            },
          ],
          location,
        );
      } else if (!isObject(item)) {
        error(
          context,
          "manifest/hooks",
          location.manifestPath,
          "Expected hooks array items to be file paths or inline lifecycle objects.",
          `${pointer}/${index}`,
        );
      }
    }
    return;
  }

  if (!isObject(value)) {
    error(
      context,
      "manifest/hooks",
      location.manifestPath,
      "Expected hooks to be a file path, inline lifecycle object, or array of those values.",
      pointer,
    );
  }
});
