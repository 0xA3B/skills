import { chmod, mkdir } from "node:fs/promises";
import path from "node:path";

import { Effect } from "effect";
import { describe, expect, it } from "vitest";

import { createRuntimeResources } from "../../src/trigger-evals/runtime.ts";
import { runEffect } from "../run-effect.ts";
import { tempDir } from "../temp-dir.ts";
import { exists } from "./test-utils.ts";

describe("createRuntimeResources", () => {
  it("releases attempt directories before the run's shared workspace", async () => {
    const runtime = createRuntimeResources();
    const root = await tempDir();
    const workspace = path.join(root, "workspace");
    const attempt = path.join(root, "attempt");
    await mkdir(workspace);
    await mkdir(attempt);
    await runEffect(
      Effect.scoped(
        Effect.gen(function* () {
          yield* runtime.track(workspace);
          yield* Effect.scoped(runtime.track(attempt));
          expect(yield* Effect.promise(() => exists(attempt))).toBe(false);
          expect(yield* Effect.promise(() => exists(workspace))).toBe(true);
        }),
      ),
    );
    expect(await exists(workspace)).toBe(false);
  });

  it("keeps tracked paths when retention is requested", async () => {
    const runtime = createRuntimeResources({ keep: true });
    const root = await tempDir();
    await runEffect(Effect.scoped(runtime.track(root)));
    expect(await exists(root)).toBe(true);
  });

  it("reports a failed removal once and continues releasing other paths", async () => {
    const root = await tempDir();
    const locked = path.join(root, "locked");
    const stuck = path.join(locked, "stuck");
    const free = path.join(root, "free");
    await mkdir(stuck, { recursive: true });
    await mkdir(free);
    const runtime = createRuntimeResources();
    await chmod(locked, 0o555);
    try {
      await runEffect(
        Effect.scoped(
          Effect.gen(function* () {
            yield* runtime.track(free);
            yield* runtime.track(stuck);
          }),
        ),
      );
      expect(runtime.cleanupFailures).toHaveLength(1);
      expect(runtime.cleanupFailures[0]).toContain(`${stuck}: EACCES:`);
      expect(await exists(free)).toBe(false);
    } finally {
      await chmod(locked, 0o755);
    }
  });
});
