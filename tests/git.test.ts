import path from "node:path";

import { Effect } from "effect";
import { expect, it } from "vitest";

import { git } from "../src/git.ts";
import { tempRepo } from "./git-fixtures.ts";
import { runEffect } from "./run-effect.ts";

it("preserves Git's exit status and stderr for an unreadable revision", async () => {
  const root = await tempRepo();
  const error = await runEffect(Effect.flip(git(root, "show", "missing-revision")));
  expect(error.code).toBe(128);
  expect(error.message).toContain("missing-revision");
});

it("distinguishes a failed spawn from a nonzero Git exit", async () => {
  const root = await tempRepo();
  const error = await runEffect(Effect.flip(git(path.join(root, "absent"), "status")));
  expect(error.code).toBeUndefined();
  expect(error.message).toContain("ENOENT");
});
