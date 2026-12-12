import path from "node:path";

import { expect, it } from "vitest";

import { runScript } from "./run-script.ts";
import { tempDir } from "./temp-dir.ts";

const commands = [
  ["lint-plugins", "lint:plugins", "--help"],
  ["plugin-versions", "lint:plugin-versions", "--base"],
  ["upstream", "notices:generate", "--help"],
  ["trigger-evals", "eval:trigger", "--agent"],
] as const;

it.each(commands)("prints %s help without a checkout", async (directory, script, flag) => {
  const entry = path.resolve(import.meta.dirname, "../src", directory, "cli.ts");
  const result = await runScript(process.execPath, [entry, "--", "--help"], {
    cwd: await tempDir(),
    env: process.env,
  });
  expect(result.exitCode).toBe(0);
  expect(result.stderr).toBe("");
  expect(result.stdout).toContain(`pnpm ${script}`);
  expect(result.stdout).toContain(flag);
});

it.each(commands)("returns a failing process status for an invalid %s flag", async (directory) => {
  const entry = path.resolve(import.meta.dirname, "../src", directory, "cli.ts");
  const result = await runScript(process.execPath, [entry, "--", "--bogus"], {
    cwd: await tempDir(),
    env: process.env,
  });
  expect(result.exitCode).toBe(1);
  expect(result.stdout).toBe("");
  expect(result.stderr).toContain("--bogus");
});
