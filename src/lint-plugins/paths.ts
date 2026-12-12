import path from "node:path";

import { Effect, FileSystem } from "effect";

import { error, type ValidationContext } from "./diagnostics.ts";

export function relativeDisplay(
  context: ValidationContext,
  filePath: string,
  pointer?: string,
): string {
  const relativePath = path.relative(context.repoRoot, filePath);
  return pointer === undefined ? relativePath : `${relativePath}${pointer}`;
}

export function isInside(baseDir: string, targetPath: string): boolean {
  const relativePath = path.relative(baseDir, targetPath);
  return relativePath === "" || (!relativePath.startsWith("..") && !path.isAbsolute(relativePath));
}

// Resolves symlinks on both ends so a link inside baseDir cannot point outside the plugin root.
export const isRealPathInside = Effect.fn("isRealPathInside")(function* (
  baseDir: string,
  targetPath: string,
) {
  const fs = yield* FileSystem.FileSystem;
  const [realBase, realTarget] = yield* Effect.all([fs.realPath(baseDir), fs.realPath(targetPath)]);
  return isInside(realBase, realTarget);
});

// RFC 6901 JSON Pointer from path segments, escaping "~" as "~0" and "/" as "~1".
export function jsonPointer(...segments: ReadonlyArray<string | number>): string {
  return segments
    .map((segment) => `/${String(segment).replaceAll("~", "~0").replaceAll("/", "~1")}`)
    .join("");
}

export function resolveRelativePath(
  context: ValidationContext,
  reference: string,
  baseDir: string,
  filePath: string,
  pointer: string,
  ruleId: string,
): string | undefined {
  if (!reference.startsWith("./")) {
    error(context, ruleId, filePath, `Path must start with "./": ${reference}`, pointer);
    return undefined;
  }

  if (path.isAbsolute(reference)) {
    error(context, ruleId, filePath, `Path must be relative, not absolute: ${reference}`, pointer);
    return undefined;
  }

  const resolved = path.resolve(baseDir, reference);
  if (!isInside(baseDir, resolved)) {
    const baseLabel = path.relative(context.repoRoot, baseDir) || ".";
    error(context, ruleId, filePath, `Path must stay inside ${baseLabel}: ${reference}`, pointer);
    return undefined;
  }

  return resolved;
}

export function marketplaceRootFromPath(marketplacePath: string): string {
  return path.resolve(path.dirname(marketplacePath), "..", "..");
}
