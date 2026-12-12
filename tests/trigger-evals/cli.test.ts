import { chmod, glob, realpath, writeFile } from "node:fs/promises";
import path from "node:path";

import { expect, it } from "vitest";

import { commitFiles, git } from "../git-fixtures.ts";
import { runScript, withStubsOnPath } from "../run-script.ts";
import { tempDir } from "../temp-dir.ts";
import { writeRepoFixture } from "./test-utils.ts";

it.each([
  { caseId: "invoke-case", status: "FAIL", code: 1 },
  { caseId: "skip-case", status: "PASS", code: 0 },
])("exits with $code when the agent skips $caseId", async ({ caseId, status, code }) => {
  const result = await runCase(caseId, "clean");
  expect(result.stderr).toBe("");
  expect(result.stdout).toContain(`${status} ${caseId}:`);
  expect(result.exitCode).toBe(code);
});

it.each([
  { scenario: "after a completed case", mode: "cleanup" },
  { scenario: "alongside an artifact write failure with --keep-runtime", mode: "keep" },
  { scenario: "alongside a write failure and a leftover directory warning", mode: "locked" },
] as const)("reports a credential cleanup failure $scenario", async ({ mode }) => {
  const result = await runCase("skip-case", mode);
  expect(result.exitCode).toBe(1);
  const lines = result.stderr.trim().split("\n");
  const cleanup = expect.stringMatching(/^ENOTEMPTY: .*auth\.json/u);
  const write = expect.stringMatching(/^EISDIR: .*events\.jsonl/u);
  const warning = expect.stringMatching(/^WARNING: runtime cleanup left .*\/codex-home: EACCES:/u);
  const expected = {
    cleanup: [cleanup],
    keep: [write, cleanup],
    locked: [write, cleanup, warning],
  };
  expect(lines).toStrictEqual(expected[mode]);
});

async function runCase(caseId: string, mode: "clean" | "cleanup" | "keep" | "locked") {
  const cwd = await writeRepoFixture({ marketplace: true });
  await git(cwd, "init", "--quiet");
  await commitFiles(cwd, "test: initial checkout", {});
  const home = await tempDir();
  await writeFile(path.join(home, "auth.json"), "{}");
  // A nonempty directory at auth.json forces the credential finalizer to fail even when
  // the enclosing scope can still remove the whole home recursively.
  await writeFile(
    path.join(home, "codex"),
    `#!/bin/sh
set -eu
if [ "$1" = "--version" ]; then echo "codex test"; exit; fi
case "$CODEX_HOME" in "$REPO_ROOT"/.local/*) ;; *) exit 2 ;; esac
if [ "$MODE" = clean ]; then
  echo '{"type":"turn.completed"}'
  exit 0
fi
mv "$CODEX_HOME/auth.json" "$CODEX_HOME/moved"
mkdir "$CODEX_HOME/auth.json"
echo blocked > "$CODEX_HOME/auth.json/child"
if [ "$MODE" != cleanup ]; then
  while [ "$1" != -o ]; do shift; done
  mkdir "$(dirname "$2")/events.jsonl"
fi
if [ "$MODE" = locked ]; then
  chmod 555 "$REPO_ROOT"/.local/skill-evals/trigger/*
fi
echo '{"type":"turn.completed"}'
`,
    { mode: 0o700 },
  );

  try {
    return await runScript(
      process.execPath,
      [
        path.resolve(import.meta.dirname, "../../src/trigger-evals/cli.ts"),
        "plugins/demo/skills/auto-skill",
        "--agent",
        "codex",
        "--codex-home",
        home,
        "--case",
        caseId,
        ...(mode === "keep" ? ["--keep-runtime"] : []),
      ],
      {
        cwd,
        env: withStubsOnPath(
          {
            PATH: "/usr/bin:/bin",
            MODE: mode,
            HOME: home,
            TMPDIR: home,
            REPO_ROOT: await realpath(cwd),
          },
          home,
        ),
      },
    );
  } finally {
    if (mode === "locked") {
      for await (const dir of glob(".local/skill-evals/trigger/*", { cwd })) {
        await chmod(path.join(cwd, dir), 0o755);
      }
    }
  }
}
