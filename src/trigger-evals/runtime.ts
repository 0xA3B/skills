import { Effect, FileSystem, type Scope } from "effect";

import { errorMessage } from "../error-message.ts";

export type RuntimeResources = {
  // Track only temporary directories. Each belongs to the scope that staged it, so an
  // attempt can release its own workspace without affecting the run or a sibling attempt.
  track(directoryPath: string): Effect.Effect<string, never, FileSystem.FileSystem | Scope.Scope>;
  // Read after the run scope closes. Failed removals never replace an eval result or error.
  readonly cleanupFailures: readonly string[];
};

// One per run. Retention applies to directories only. Lanes always finalize copied credentials.
export function createRuntimeResources(options: { keep?: boolean } = {}): RuntimeResources {
  const cleanupFailures: string[] = [];
  return {
    cleanupFailures,
    track: Effect.fnUntraced(function* (directoryPath: string) {
      if (!options.keep) {
        const fs = yield* FileSystem.FileSystem;
        yield* Effect.addFinalizer(() =>
          fs.remove(directoryPath, { recursive: true, force: true }).pipe(
            Effect.catch((error) =>
              Effect.sync(() => {
                cleanupFailures.push(`${directoryPath}: ${errorMessage(error)}`);
              }),
            ),
          ),
        );
      }
      return directoryPath;
    }),
  };
}
