import path from "node:path";

import * as NodeServices from "@effect/platform-node/NodeServices";
import { describe, expect, layer, test } from "@effect/vitest";
import { Effect, Fiber, FileSystem, Latch } from "effect";

import {
  cliRunError,
  readCliVersion,
  spawnStreamingCli,
  type StreamingCliOptions,
  type StreamingCliResult,
} from "../../../src/trigger-evals/lanes/exec.ts";

const node = process.execPath;

function cliOptions(overrides: Partial<StreamingCliOptions> = {}): StreamingCliOptions {
  return {
    cwd: process.cwd(),
    env: process.env,
    timeoutMs: 5_000,
    label: "test cli",
    ...overrides,
  };
}

// The marker is emitted after the child installs its SIGTERM handler.
function abortWhenReady(controller: AbortController) {
  return (line: string) => {
    if (line === "ready") {
      controller.abort();
    }
    return false;
  };
}

layer(NodeServices.layer, { excludeTestServices: true })("spawnStreamingCli", (it) => {
  it.effect("trims the version line and reports stderr from a failed version command", () =>
    Effect.gen(function* () {
      expect(yield* readCliVersion(node)).toBe(process.version);
      const fs = yield* FileSystem.FileSystem;
      const command = path.join(yield* fs.makeTempDirectoryScoped(), "broken-cli");
      yield* fs.writeFileString(command, "#!/bin/sh\necho unavailable >&2\nexit 1\n", {
        mode: 0o700,
      });
      expect((yield* Effect.flip(readCliVersion(command))).message).toBe("unavailable");
    }),
  );

  it.effect(
    "delivers complete stdout lines once, including an unterminated last line",
    Effect.fn(function* () {
      const lines: string[] = [];
      const result = yield* spawnStreamingCli(
        node,
        [
          "-e",
          String.raw`
            const bytes = Buffer.from('\uFEFF{"text":"🍎"}\r\nlast');
            process.stdout.write(bytes.subarray(0, 14));
            process.stderr.write("diagnostic");
            setTimeout(() => process.stdout.write(bytes.subarray(14)), 30);
          `,
        ],
        cliOptions({
          onLine: (line) => {
            lines.push(line);
            return false;
          },
        }),
      );
      expect(lines).toStrictEqual(['\uFEFF{"text":"🍎"}', "last"]);
      expect(result.stdout).toBe('\uFEFF{"text":"🍎"}\r\nlast');
      expect(result.stderr).toBe("diagnostic");
    }),
  );

  it.effect(
    "captures output and exit code from a normal run",
    Effect.fn(function* () {
      const result = yield* spawnStreamingCli(node, ["-e", "console.log('done')"], cliOptions());

      expect(result.exitCode).toBe(0);
      expect(result.stdout).toContain("done");
      expect(result.endedBy).toBe("completed");
      expect(result.error).toBeUndefined();
    }),
  );

  it.effect(
    "drains stderr concurrently with stdout and preserves a nonzero exit",
    Effect.fn(function* () {
      const result = yield* spawnStreamingCli(
        node,
        [
          "-e",
          "process.stderr.write('x'.repeat(1024 * 1024), () => console.log('done')); process.exitCode = 3;",
        ],
        cliOptions(),
      );
      expect(result.endedBy).toBe("completed");
      expect(result.exitCode).toBe(3);
      expect(result.stderr).toHaveLength(1024 * 1024);
      expect(result.stdout).toBe("done\n");
    }),
  );

  it.effect(
    "waits for child shutdown before interruption releases the attempt",
    Effect.fn(function* () {
      const fs = yield* FileSystem.FileSystem;
      const marker = yield* fs.makeTempFileScoped();
      const ready = yield* Latch.make();
      const processRun = spawnStreamingCli(
        node,
        [
          "-e",
          String.raw`
          process.on("SIGTERM", () => setTimeout(() => {
            require("node:fs").writeFileSync(process.argv[1], "closed");
            process.exit(0);
          }, 30));
          console.log("ready");
          setInterval(() => {}, 1000);
        `,
          marker,
        ],
        cliOptions({
          onLine: (line) => {
            if (line === "ready") ready.openUnsafe();
            return false;
          },
        }),
      );
      const fiber = yield* Effect.forkChild(processRun);
      yield* ready.await;
      yield* Fiber.interrupt(fiber);
      expect(yield* fs.readFileString(marker)).toBe("closed");
    }),
  );

  it.effect(
    "remaps an early stop to a successful exit",
    Effect.fn(function* () {
      const result = yield* spawnStreamingCli(
        node,
        ["-e", "console.log('go'); setInterval(() => {}, 1000);"],
        cliOptions({ onLine: (output) => output.includes("go") }),
      );

      expect(result.exitCode).toBe(0);
      expect(result.endedBy).toBe("stop-when");
      expect(result.error).toBeUndefined();
    }),
  );

  it.effect(
    "drains the child's last event after an early stop",
    Effect.fn(function* () {
      const lines: string[] = [];
      const result = yield* spawnStreamingCli(
        node,
        [
          "-e",
          "process.on('SIGTERM', () => { console.log('last'); process.exit(0); }); console.log('ready'); setInterval(() => {}, 1000);",
        ],
        cliOptions({
          onLine: (line) => {
            lines.push(line);
            return line === "ready";
          },
        }),
      );
      expect(result.endedBy).toBe("stop-when");
      expect(lines).toStrictEqual(["ready", "last"]);
    }),
  );

  it.effect(
    "preserves timeout attribution when the child ignores SIGTERM",
    Effect.fn(function* () {
      const result = yield* spawnStreamingCli(
        node,
        ["-e", "process.on('SIGTERM', () => {}); setInterval(() => {}, 1000);"],
        cliOptions({ timeoutMs: 300, killGraceMs: 100 }),
      );
      expect(result.endedBy).toBe("timeout");
      expect(result.error).toBe("test cli timed out after 300ms.");
    }),
  );

  it.effect(
    "reports a timeout when the command outlives timeoutMs",
    Effect.fn(function* () {
      const result = yield* spawnStreamingCli(
        node,
        ["-e", "setInterval(() => {}, 1000);"],
        cliOptions({ timeoutMs: 300 }),
      );

      expect(result.exitCode).toBeNull();
      expect(result.endedBy).toBe("timeout");
      expect(result.error).toBe("test cli timed out after 300ms.");
    }),
  );

  it.effect(
    "reports a spawn error when the command cannot start",
    Effect.fn(function* () {
      const result = yield* spawnStreamingCli("./no-such-command", [], cliOptions());

      expect(result.exitCode).toBeNull();
      expect(result.endedBy).toBe("spawn-error");
      expect(result.error).toContain("ENOENT");
    }),
  );

  it.effect(
    "resolves an aborted run only after the child has exited",
    Effect.fn(function* () {
      const controller = new AbortController();

      // The child answers SIGTERM by writing a marker before it exits; the marker is in the
      // result only when the run drained the pipe through EOF.
      const result = yield* spawnStreamingCli(
        node,
        [
          "-e",
          "process.on('SIGTERM', () => { process.stdout.write('closing'); process.exit(0); }); console.log('ready'); setInterval(() => {}, 1000);",
        ],
        cliOptions({ abortSignal: controller.signal, onLine: abortWhenReady(controller) }),
      );

      expect(result.endedBy).toBe("abort");
      expect(result.stdout).toBe("ready\nclosing");
    }),
  );

  it.effect(
    "escalates to SIGKILL when an aborted child ignores SIGTERM",
    Effect.fn(function* () {
      const controller = new AbortController();

      // Without the escalation the child outlives the run and the test fails on its timeout.
      const result = yield* spawnStreamingCli(
        node,
        [
          "-e",
          "process.on('SIGTERM', () => {}); console.log('ready'); setInterval(() => {}, 1000);",
        ],
        cliOptions({
          abortSignal: controller.signal,
          killGraceMs: 200,
          onLine: abortWhenReady(controller),
        }),
      );

      expect(result.endedBy).toBe("abort");
      expect(result.error).toBe("test cli aborted.");
    }),
  );
});

describe("cliRunError", () => {
  test.each<[string, Omit<StreamingCliResult, "stdout" | "stderr">, string | undefined]>([
    ["returns undefined for a clean zero exit", { exitCode: 0, endedBy: "completed" }, undefined],
    [
      "describes a nonzero exit",
      { exitCode: 3, endedBy: "completed" },
      "test cli exited with code 3.",
    ],
    [
      "prefers the underlying execution error message",
      { exitCode: null, endedBy: "spawn-error", error: "boom" },
      "boom",
    ],
  ])("%s", (_name, result, expected) => {
    expect(cliRunError({ stdout: "", stderr: "", ...result }, "test cli")).toBe(expected);
  });
});
