import { Data, Effect, Option, Schema } from "effect";

import { git } from "../git.ts";
import { nextVersions, shippedChangesByPlugin } from "./policy.ts";

class HistoryError extends Data.TaggedError("HistoryError")<{ message: string }> {}

export const DEFAULT_BASE = "origin/main";

export type VersionViolation = {
  plugin: string;
  baseVersion: string;
  headVersion: string;
  // Empty when the base version is not x.y.z, so no increment can be computed.
  allowedVersions: string[];
  // Shipped paths that changed, relative to the plugin directory.
  changedPaths: string[];
};

export type VersionCheckResult = {
  base: string;
  mergeBase: string;
  // Plugins whose shipped content changed and that exist at both the merge base and HEAD.
  checkedPlugins: string[];
  violations: VersionViolation[];
};

export type VersionCheckOptions = {
  // Any directory inside the repository; git resolves the top level.
  repoRoot: string;
  base?: string | undefined;
};

// Plugin version policy (plugins/AGENTS.md): every change to a plugin's shipped content needs
// exactly one version increment relative to the merge base. The check reads committed history
// only, so it judges what a push would send; the plugin linter stays free of git.
export const checkPluginVersions = Effect.fn("checkPluginVersions")(function* (
  options: VersionCheckOptions,
) {
  const { repoRoot, base = DEFAULT_BASE } = options;
  if ((yield* git(repoRoot, "rev-parse", "--is-shallow-repository")).trim() === "true") {
    return yield* new HistoryError({
      message: "the repository is a shallow clone; run git fetch --unshallow and retry.",
    });
  }
  yield* git(
    repoRoot,
    "rev-parse",
    "--verify",
    "--quiet",
    "--end-of-options",
    `${base}^{commit}`,
  ).pipe(
    Effect.catchIf(
      (error) => error.code === 1,
      () =>
        Effect.fail(
          new HistoryError({
            message: `base ref "${base}" does not exist; fetch it or pass --base <ref>.`,
          }),
        ),
    ),
  );
  const mergeBase = (yield* git(repoRoot, "merge-base", "--end-of-options", base, "HEAD").pipe(
    Effect.catchIf(
      (error) => error.code === 1,
      () =>
        Effect.fail(
          new HistoryError({
            message: `HEAD shares no history with base ref "${base}".`,
          }),
        ),
    ),
  )).trim();
  const diff = yield* git(
    repoRoot,
    "diff",
    "--name-only",
    "-z",
    "--no-renames",
    "--no-relative",
    mergeBase,
    "HEAD",
    "--",
    // Anchored at the top level, and printed from it even under diff.relative, so the result does
    // not depend on which directory runs the check.
    ":(top)plugins/",
  );
  const changes = shippedChangesByPlugin(diff.split("\0").filter((entry) => entry.length > 0));

  const checkedPlugins: string[] = [];
  const violations: VersionViolation[] = [];
  for (const [plugin, changedPaths] of changes) {
    const baseVersion = yield* readVersion(repoRoot, mergeBase, plugin);
    const headVersion = yield* readVersion(repoRoot, "HEAD", plugin);
    // A plugin added or removed on the branch has no version to step from or to. A manifest that
    // is missing or unreadable while the plugin remains is the plugin linter's diagnostic.
    if (baseVersion === undefined || headVersion === undefined) {
      continue;
    }
    checkedPlugins.push(plugin);
    const allowedVersions = nextVersions(baseVersion);
    if (!allowedVersions.includes(headVersion)) {
      violations.push({ plugin, baseVersion, headVersion, allowedVersions, changedPaths });
    }
  }
  return { base, mergeBase, checkedPlugins, violations } satisfies VersionCheckResult;
});

const decodeVersion = Schema.decodeUnknownOption(
  Schema.fromJsonString(Schema.Struct({ version: Schema.String })),
);

const readVersion = Effect.fn("readVersion")(function* (
  repoRoot: string,
  revision: string,
  plugin: string,
) {
  const file = `plugins/${plugin}/plugin.json`;
  // A missing file is expected for an added or removed plugin. Other Git failures must not
  // silently exempt a changed plugin from the version check.
  const text = yield* git(repoRoot, "show", `${revision}:${file}`).pipe(
    Effect.catchIf(
      (error) => error.code === 128,
      (error) =>
        git(repoRoot, "ls-tree", "--name-only", revision, "--", `:(top,literal)${file}`).pipe(
          Effect.flatMap((paths) => (paths === "" ? Effect.succeed("") : Effect.fail(error))),
        ),
    ),
  );
  // A byte-order mark in either revision must not exempt the plugin from the version check.
  return Option.getOrUndefined(decodeVersion(text.trim()))?.version;
});
