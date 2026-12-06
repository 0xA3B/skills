import path from "node:path";

import { describe, expect, it } from "vitest";

import { runScript } from "../run-script.js";

const repositoryRoot = path.resolve(import.meta.dirname, "../..");
const pnpmBin = process.platform === "win32" ? "pnpm.cmd" : "pnpm";

async function lintPrTitle(title: string) {
  return runScript(pnpmBin, ["run", "--silent", "lint:pr-title"], {
    cwd: repositoryRoot,
    env: process.env,
    input: `${title}\n`,
  });
}

describe.concurrent("pnpm lint:pr-title", () => {
  it.each([
    [
      "standard conventional title",
      "chore(ci): lint pull request titles instead of branch commits",
    ],
    ["breaking change marker", "feat(git)!: make tidy-history manual-only"],
    ["conventional revert", "revert: restore branch commit linting"],
    ["Renovate dependency update", "chore(deps): update dependency jdx/mise to v2026.12.0"],
    ["exact 100-character header", `feat(ci): ${"a".repeat(90)}`],
  ])("accepts %s", async (_label, title) => {
    const { exitCode } = await lintPrTitle(title);

    expect(exitCode).toBe(0);
  });

  it.each([
    ["101-character header", `feat(ci): ${"a".repeat(91)}`, "header-max-length"],
    [
      "101-character header containing a semver string",
      `chore(deps): ${"a".repeat(78)} to v1.2.3`,
      "header-max-length",
    ],
    ["missing type", "Lint pull request titles", "type-empty"],
    ["trailing period", "chore(ci): lint pull request titles.", "subject-full-stop"],
  ])("rejects %s", async (_label, title, rule) => {
    const { exitCode, stdout, stderr } = await lintPrTitle(title);

    expect(exitCode).not.toBe(0);
    expect(`${stdout}\n${stderr}`).toContain(rule);
  });

  it.each([
    ["git revert message", "Revert previous change"],
    ["bare semantic version", "v1.2.3"],
    ["autosquash fixup subject", "fixup! chore(ci): lint pull request titles"],
    ["merge message", "Merge branch 'main' into chore/lint-pr-title"],
  ])("rejects default-ignored pattern: %s", async (_label, title) => {
    const { exitCode } = await lintPrTitle(title);

    expect(exitCode).not.toBe(0);
  });

  it("rejects empty input", async () => {
    const { exitCode } = await lintPrTitle("");

    expect(exitCode).not.toBe(0);
  });
});
