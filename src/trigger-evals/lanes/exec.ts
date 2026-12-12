import path from "node:path";

import {
  Channel,
  Effect,
  FileSystem,
  Option,
  type PlatformError,
  Result,
  type Scope,
  Stream,
} from "effect";
import { ChildProcess, type ChildProcessSpawner } from "effect/process";

import { errorMessage } from "../../error-message.ts";
import { LaneError, type CaseObservations, type CliEndReason } from "./lane.ts";

// The agent CLI's own version line, such as "codex-cli 0.159.3".
export const readCliVersion = Effect.fn("readCliVersion")(function* (command: string) {
  const label = `${command} --version`;
  const result = yield* spawnStreamingCli(command, ["--version"], {
    cwd: process.cwd(),
    env: process.env,
    label,
    timeoutMs: 10_000,
  });
  const error = cliRunError(result, label);
  if (error !== undefined) {
    return yield* Effect.fail(new LaneError({ message: result.stderr.trim() || error }));
  }
  return result.stdout.trim();
});

export type StreamingCliOutput = {
  stdout: string;
  stderr: string;
};

export type StreamingCliResult = {
  exitCode: number | null;
  stdout: string;
  stderr: string;
  endedBy: CliEndReason;
  error?: string;
};

export type CaseArtifactPaths = {
  stdoutPath: string;
  stderrPath: string;
  finalMessagePath: string;
};

// Creates the per-case artifact directory and names the three artifact files every lane writes.
export const prepareCaseArtifacts = Effect.fn("prepareCaseArtifacts")(function* (caseDir: string) {
  const fs = yield* FileSystem.FileSystem;
  yield* fs.makeDirectory(caseDir, { recursive: true });
  return {
    stdoutPath: path.join(caseDir, "events.jsonl"),
    stderrPath: path.join(caseDir, "stderr.log"),
    finalMessagePath: path.join(caseDir, "final.txt"),
  };
});

// Persists the raw streams and assembles the lane-agnostic case run result.
export const finishCliRun = Effect.fn("finishCliRun")(function* (options: {
  result: StreamingCliResult;
  observations: CaseObservations;
  label: string;
  paths: CaseArtifactPaths;
  finalMessage: string;
}) {
  const fs = yield* FileSystem.FileSystem;
  yield* fs.writeFileString(options.paths.stdoutPath, options.result.stdout);
  yield* fs.writeFileString(options.paths.stderrPath, options.result.stderr);
  const error = cliRunError(options.result, options.label);
  return {
    exitCode: options.result.exitCode,
    observations: options.observations,
    finalMessage: options.finalMessage,
    stdout: options.result.stdout,
    stderr: options.result.stderr,
    ...options.paths,
    endedBy: options.result.endedBy,
    ...(error === undefined ? {} : { error }),
  };
});

export function cliRunError(result: StreamingCliResult, label: string): string | undefined {
  if (result.error === undefined && result.exitCode === 0) {
    return undefined;
  }

  return result.error ?? `${label} exited with code ${result.exitCode}.`;
}

export type StreamingCliOptions = {
  cwd: string;
  env: NodeJS.ProcessEnv;
  timeoutMs: number;
  label: string;
  // Receives each stdout line once, including lines drained after the first true requests a stop.
  onLine?: (line: string) => boolean;
  abortSignal?: AbortSignal;
  // How long to wait after SIGTERM before sending SIGKILL, regardless of what stopped the child.
  killGraceMs?: number;
};

const DEFAULT_KILL_GRACE_MS = 2_000;

function awaitAbort(signal: AbortSignal) {
  return Effect.callback<void>((resume) => {
    const abort = () => resume(Effect.void);
    if (signal.aborted) {
      abort();
      return;
    }
    signal.addEventListener("abort", abort, { once: true });
    return Effect.sync(() => signal.removeEventListener("abort", abort));
  });
}

// Drain both pipes through EOF even when the child has already exited. A stop or abort can
// produce more events while the CLI handles SIGTERM, and those events belong to this attempt.
export const spawnStreamingCli = Effect.fn("spawnStreamingCli")(function* (
  command: string,
  args: string[],
  options: StreamingCliOptions,
): Effect.fn.Return<
  StreamingCliResult,
  PlatformError.PlatformError,
  ChildProcessSpawner.ChildProcessSpawner | Scope.Scope
> {
  const forceKillAfter = options.killGraceMs ?? DEFAULT_KILL_GRACE_MS;
  const spawned = yield* Effect.result(
    ChildProcess.make(command, args, {
      cwd: options.cwd,
      env: options.env,
      stdin: "ignore",
      detached: false,
      forceKillAfter,
    }),
  );
  if (Result.isFailure(spawned)) {
    return {
      exitCode: null,
      stdout: "",
      stderr: "",
      endedBy: "spawn-error",
      error: errorMessage(spawned.failure),
    };
  }
  const child = spawned.success;
  // A process can exit between a stop request and the signal. The exit status remains authoritative.
  const terminate = Effect.ignore(child.kill({ forceKillAfter }));
  if (options.abortSignal !== undefined) {
    yield* Effect.forkScoped(Effect.andThen(awaitAbort(options.abortSignal), terminate));
  }
  const waitForExit = Effect.gen(function* () {
    if (options.timeoutMs === 0) return { status: yield* child.exitStatus, timedOut: false };
    const exit = yield* Effect.timeoutOption(child.exitStatus, options.timeoutMs);
    if (Option.isSome(exit)) return { status: exit.value, timedOut: false };
    yield* terminate;
    return { status: yield* child.exitStatus, timedOut: true };
  });

  const stdoutChunks: string[] = [];
  let earlyStopped = false;
  const stdout = child.stdout.pipe(
    // Keep the BOM so live observations see exactly what replaying the raw file would see.
    Stream.pipeThroughChannel(Channel.decodeText("utf-8", { ignoreBOM: true })),
    Stream.tap((chunk) =>
      Effect.sync(() => {
        stdoutChunks.push(chunk);
      }),
    ),
    Stream.splitLines,
    Stream.runForEach((line) => {
      if (options.onLine?.(line) && !earlyStopped) {
        earlyStopped = true;
        return Effect.asVoid(Effect.forkScoped(terminate));
      }
      return Effect.void;
    }),
  );
  const [{ status, timedOut }, stderr] = yield* Effect.all(
    [waitForExit, Stream.runCollect(child.stderr), stdout],
    { concurrency: "unbounded" },
  );
  const aborted = options.abortSignal?.aborted === true;
  const endedBy = aborted
    ? "abort"
    : earlyStopped
      ? "stop-when"
      : timedOut
        ? "timeout"
        : "completed";
  const error =
    endedBy === "abort"
      ? `${options.label} aborted.`
      : endedBy === "timeout"
        ? `${options.label} timed out after ${options.timeoutMs}ms.`
        : undefined;
  return {
    exitCode: earlyStopped ? 0 : status._tag === "Exited" ? status.code : null,
    stdout: stdoutChunks.join(""),
    stderr: Buffer.concat(stderr).toString("utf8"),
    endedBy,
    ...(error === undefined ? {} : { error }),
  };
}, Effect.scoped);
