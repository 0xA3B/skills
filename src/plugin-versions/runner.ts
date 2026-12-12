import { Effect, Result } from "effect";
import { Command, Flag } from "effect/cli";

import { type CliIO, commandRunner } from "../cli.ts";
import { checkPluginVersions, DEFAULT_BASE, type VersionViolation } from "./check.ts";

const LISTED_PATHS = 3;

const command = Command.make("pnpm lint:plugin-versions", {
  base: Flag.String("base").pipe(
    Flag.filter(
      (ref) => ref.length > 0,
      () => "a Git ref",
    ),
    Flag.withDescription(
      `Compare against the merge base with this Git ref. Defaults to ${DEFAULT_BASE}.`,
    ),
    Flag.withDefault(DEFAULT_BASE),
  ),
}).pipe(Command.withDescription("Check version bumps for plugins with shipped changes."));

export const runPluginVersionCheck = commandRunner(
  command,
  Effect.fn("runPluginVersionCheck")(function* ({ base }: { base: string }, io: CliIO) {
    const checked = yield* Effect.result(checkPluginVersions({ repoRoot: io.cwd, base }));
    if (Result.isFailure(checked)) {
      io.error(`Plugin version check could not run: ${checked.failure.message}`);
      return 1;
    }
    const result = checked.success;

    const since = `since the merge base with ${result.base}`;
    if (result.violations.length > 0) {
      const mergeBase = result.mergeBase.slice(0, 7);
      io.error(
        `Plugin version check failed for ${result.violations.length} plugin(s) ${since} (${mergeBase}):`,
      );
      for (const violation of result.violations) {
        io.error(`- ${violationMessage(violation)}`);
      }
      io.error(
        "Bump each plugin once per branch, sized by the plugin version policy in plugins/AGENTS.md, in plugin.json and every shipped file-based target extension.",
      );
      return 1;
    }

    io.log(
      result.checkedPlugins.length === 0
        ? `Plugin versions: no shipped plugin content changed ${since}.`
        : `Plugin versions: ${result.checkedPlugins.length} plugin(s) with shipped changes ${since}, each one increment ahead.`,
    );
    return 0;
  }),
);

function violationMessage(violation: VersionViolation): string {
  const { allowedVersions, baseVersion, changedPaths, headVersion, plugin } = violation;
  const listed = changedPaths.slice(0, LISTED_PATHS);
  const more = changedPaths.length - listed.length;
  const paths = more > 0 ? `${listed.join(", ")}, and ${more} more` : listed.join(", ");
  const changed = `${plugin}: shipped content changed (${paths})`;
  if (allowedVersions.length === 0) {
    return `${changed}, but base version ${baseVersion} is not x.y.z, so no single increment exists; found ${headVersion}.`;
  }
  const choices = `${allowedVersions.slice(0, -1).join(", ")}, or ${allowedVersions.at(-1)}`;
  return `${changed}, so version ${baseVersion} must become ${choices}; found ${headVersion}.`;
}
