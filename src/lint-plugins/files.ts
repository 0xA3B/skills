import { Effect, FileSystem, Result } from "effect";
import { parse as parseYaml } from "yaml";

import { errorMessage } from "../error-message.ts";
import { readText } from "../read-text.ts";
import { error, type ValidationContext } from "./diagnostics.ts";
import { isObject } from "./schema.ts";

// Presence checks treat any failed stat as absence. Reading or listing an existing path may
// still fail the run.
const pathType = Effect.fnUntraced(function* (filePath: string) {
  const fs = yield* FileSystem.FileSystem;
  const info = yield* fs.stat(filePath).pipe(Effect.orElseSucceed(() => undefined));
  return info?.type;
});

export function pathExists(filePath: string) {
  return Effect.map(pathType(filePath), (type) => type !== undefined);
}

export function isDirectory(filePath: string) {
  return Effect.map(pathType(filePath), (type) => type === "Directory");
}

export function isFile(filePath: string) {
  return Effect.map(pathType(filePath), (type) => type === "File");
}

const readObject = Effect.fn("readObject")(function* (
  context: ValidationContext,
  filePath: string,
  format: "json" | "yaml",
) {
  const parsed = yield* readText(filePath).pipe(
    Effect.mapError(errorMessage),
    Effect.flatMap((text) =>
      Effect.try({
        try: (): unknown => (format === "json" ? JSON.parse(text) : parseYaml(text)),
        catch: errorMessage,
      }),
    ),
    Effect.result,
  );
  if (Result.isFailure(parsed)) {
    error(
      context,
      `parse/${format}`,
      filePath,
      `Unable to parse ${format.toUpperCase()}: ${parsed.failure}`,
    );
    return undefined;
  }
  if (!isObject(parsed.success)) {
    error(context, "schema/root-object", filePath, "Expected root value to be an object.");
    return undefined;
  }
  return parsed.success;
});

export function readJsonObject(context: ValidationContext, filePath: string) {
  return readObject(context, filePath, "json");
}

export function readYamlObject(context: ValidationContext, filePath: string) {
  return readObject(context, filePath, "yaml");
}

// Sorted child directory names, skipping dot-prefixed entries. Plugin and skill names are
// lowercase kebab-case by convention, so a dot-prefixed directory is scratch (an agent-host
// worktree, .cc-writes) rather than content, and gitignore is not consulted because lint results
// must not depend on git configuration.
export const readdirNames = Effect.fn("readdirNames")(function* (directoryPath: string) {
  const fs = yield* FileSystem.FileSystem;
  const entries = yield* fs.readDirectoryEntries(directoryPath);
  return entries
    .filter((entry) => entry.type === "Directory" && !entry.name.startsWith("."))
    .map((entry) => entry.name)
    .sort();
});
