import { Effect, Result } from "effect";
import { Command } from "effect/cli";

import { type CliIO, commandRunner } from "../cli.ts";
import { errorMessage } from "../error-message.ts";
import { syncThirdPartyNotices, UPSTREAM_STATE_RELATIVE_PATH } from "./notices.ts";

const command = Command.make("pnpm notices:generate", {}).pipe(
  Command.withDescription("Synchronize third-party notices from docs/upstream.yaml."),
);

export const runNoticesGenerate = commandRunner(
  command,
  Effect.fn("runNoticesGenerate")(function* (_: unknown, io: CliIO) {
    const synced = yield* Effect.result(syncThirdPartyNotices(io.cwd));
    if (Result.isFailure(synced)) {
      io.error(`Unable to generate third-party notices: ${errorMessage(synced.failure)}`);
      return 1;
    }

    const result = synced.success;
    if (!result.ok) {
      io.error(`Unable to generate third-party notices from ${UPSTREAM_STATE_RELATIVE_PATH}:`);
      for (const issue of result.issues) {
        const target = UPSTREAM_STATE_RELATIVE_PATH + (issue.pointer ?? "");
        io.error(`- ${issue.ruleId} ${target}: ${issue.message}`);
      }
      return 1;
    }

    if (result.updated.length === 0 && result.removed.length === 0) {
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
  }),
);
