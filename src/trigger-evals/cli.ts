#!/usr/bin/env node

import { Cause, Effect } from "effect";

import { runCli } from "../cli.ts";
import { causeMessage } from "../error-message.ts";
import { readCheckout } from "./checkout.ts";
import { makeTriggerRunner } from "./cli-options.ts";
import { printTriggerEvalResult } from "./output.ts";
import { EvalCleanupError } from "./runner.ts";
import { runSelection } from "./selection/index.ts";

// An interrupted eval drains active children and writes the partial report before exiting.
const abortController = new AbortController();
const handleSignal = (signal: NodeJS.Signals): void => {
  process.exitCode = signal === "SIGINT" ? 130 : 143;
  abortController.abort();
};
process.once("SIGINT", handleSignal);
process.once("SIGTERM", handleSignal);

const run = makeTriggerRunner((options, io) =>
  Effect.gen(function* () {
    const ok = yield* runSelection({
      ...options,
      repoRoot: io.cwd,
      evalOptions: { ...options.evalOptions, checkout: yield* readCheckout(io.cwd) },
      abortSignal: abortController.signal,
      reporter: { info: io.log, error: io.error, result: printTriggerEvalResult },
    });
    return ok ? 0 : 1;
  }).pipe(
    Effect.catchCause((cause) =>
      Effect.sync(() => {
        io.error(causeMessage(cause));
        for (const reason of cause.reasons) {
          if (Cause.isFailReason(reason) && reason.error instanceof EvalCleanupError) {
            for (const failure of reason.error.cleanupFailures) {
              io.error(`WARNING: runtime cleanup left ${failure}`);
            }
          }
        }
        return 1;
      }),
    ),
  ),
);

const status = await runCli(run);
process.exitCode ??= status;
