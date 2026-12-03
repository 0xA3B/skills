import {
  syncThirdPartyNotices,
  UPSTREAM_STATE_RELATIVE_PATH,
  type SyncNoticesResult,
} from "./notices.js";

export type CliIO = {
  cwd: string;
  log: (line: string) => void;
  error: (line: string) => void;
};

// CLI runner behind `pnpm notices:generate`. Accepts no positional arguments or flags; returns
// process exit code 0 when notices are synchronized and 1 on unexpected arguments, validation
// failures (without modifying notice files), or filesystem errors.
export async function runNoticesGenerate(argv: readonly string[], io: CliIO): Promise<number> {
  if (argv.length > 0) {
    io.error(`Unexpected argument(s): ${argv.join(" ")}`);
    return 1;
  }

  let result: SyncNoticesResult;
  try {
    result = await syncThirdPartyNotices(io.cwd);
  } catch (caught: unknown) {
    const message = caught instanceof Error ? caught.message : String(caught);
    io.error(`Unable to generate third-party notices: ${message}`);
    return 1;
  }

  if (!result.ok) {
    io.error(`Unable to generate third-party notices from ${UPSTREAM_STATE_RELATIVE_PATH}:`);
    for (const issue of result.issues) {
      const target =
        issue.pointer === undefined
          ? UPSTREAM_STATE_RELATIVE_PATH
          : `${UPSTREAM_STATE_RELATIVE_PATH}${issue.pointer}`;
      io.error(`- ${issue.ruleId} ${target}: ${issue.message}`);
    }
    return 1;
  }

  const changes = [...result.updated, ...result.removed];
  if (changes.length === 0) {
    io.log(
      `Third-party notices are up to date (${result.unchanged.length} file(s) checked, 0 changed).`,
    );
    return 0;
  }

  for (const filePath of result.updated) {
    io.log(`Updated ${filePath}`);
  }
  for (const filePath of result.removed) {
    io.log(`Removed ${filePath}`);
  }
  return 0;
}
