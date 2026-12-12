import { Channel, Data, Effect, Stream } from "effect";
import { ChildProcess } from "effect/process";

import { errorMessage } from "./error-message.ts";

export class GitError extends Data.TaggedError("GitError")<{
  message: string;
  code: number | undefined;
  cause?: unknown;
}> {}

// Use the checkout at cwd even from hooks, which export GIT_DIR and related variables.
export function gitEnvironment(base: NodeJS.ProcessEnv = process.env): Record<string, string> {
  const env: Record<string, string> = {};
  for (const [key, value] of Object.entries(base)) {
    if (value !== undefined && !key.startsWith("GIT_")) env[key] = value;
  }
  return env;
}

// Returns untrimmed stdout, including NUL separators. A nonzero exit fails with its status.
// Spawn and transport failures have no status.
export function git(cwd: string, ...args: string[]) {
  return Effect.suspend(() => gitWithEnvironment(cwd, args, gitEnvironment()));
}

// The supplied environment replaces the inherited one so workspace seeds can isolate Git config.
export const gitWithEnvironment = Effect.fn("git")(
  function* (cwd: string, args: readonly string[], env: NodeJS.ProcessEnv) {
    const child = yield* ChildProcess.make("git", args, { cwd, env, stdin: "ignore" });
    // Drain both pipes while Git runs. A leading U+FEFF can be part of the first filename.
    const [stdout, stderr, code] = yield* Effect.all(
      [
        child.stdout.pipe(
          Stream.pipeThroughChannel(Channel.decodeText("utf-8", { ignoreBOM: true })),
          Stream.mkString,
        ),
        child.stderr.pipe(
          Stream.pipeThroughChannel(Channel.decodeText("utf-8", { ignoreBOM: true })),
          Stream.mkString,
        ),
        child.exitCode,
      ],
      { concurrency: "unbounded" },
    );
    if (code !== 0) {
      return yield* new GitError({
        code,
        message: stderr.trim() || `git ${args[0]} exited with code ${code}.`,
      });
    }
    return stdout;
  },
  Effect.scoped,
  Effect.mapError((cause) =>
    cause instanceof GitError
      ? cause
      : new GitError({ code: undefined, message: errorMessage(cause), cause }),
  ),
);
