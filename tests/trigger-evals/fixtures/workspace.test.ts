import { execFile } from "node:child_process";
import path from "node:path";
import { promisify } from "node:util";

import * as NodeServices from "@effect/platform-node/NodeServices";
import { describe, expect, layer, test } from "@effect/vitest";
import { Effect, FileSystem } from "effect";

import {
  needsCaseWorkspace,
  stageCaseWorkspace,
} from "../../../src/trigger-evals/fixtures/index.ts";
import { seedGitEnvironment } from "../../../src/trigger-evals/fixtures/seeds.ts";
import { writeSeedFixture } from "../test-utils.ts";

const execFileAsync = promisify(execFile);

// A base workspace as an eval lane leaves it: the lane-owned surfaces staged, nothing else.
const writeBaseWorkspace = Effect.fnUntraced(function* () {
  const fs = yield* FileSystem.FileSystem;
  const workspaceRoot = yield* fs.makeTempDirectoryScoped();
  const workspacePath = path.join(workspaceRoot, "workspace");
  const skillPath = path.join(workspacePath, ".agents", "skills", "auto-skill");
  yield* fs.makeDirectory(skillPath, { recursive: true });
  yield* fs.writeFileString(path.join(skillPath, "SKILL.md"), "---\nname: auto-skill\n---\n");
  return { workspaceRoot, workspacePath };
});

// A case workspace is the case's own copy: inside the workspace root, outside the base workspace.
function expectCaseWorkspace(
  caseWorkspacePath: string,
  base: { workspaceRoot: string; workspacePath: string },
): void {
  expect(caseWorkspacePath.startsWith(base.workspaceRoot + path.sep)).toBe(true);
  expect(path.relative(base.workspacePath, caseWorkspacePath).startsWith("..")).toBe(true);
}

describe("needsCaseWorkspace", () => {
  test("copies the base workspace only for a workspace block or declared files", () => {
    const base = { id: "case", prompt: "Do it.", expect: "invoke" as const };
    expect(needsCaseWorkspace(base)).toBe(false);
    expect(needsCaseWorkspace({ ...base, workspaceFiles: {} })).toBe(false);
    expect(needsCaseWorkspace({ ...base, workspaceFiles: { "notes.md": "x" } })).toBe(true);
    expect(
      needsCaseWorkspace({
        ...base,
        workspace: { seed: "node-service", branch: "main", committed: {}, staged: {} },
      }),
    ).toBe(true);
  });
});

layer(NodeServices.layer)("stageCaseWorkspace", (it) => {
  it.effect(
    "seeds a git repository for a case with a workspace block",
    Effect.fnUntraced(function* () {
      const fs = yield* FileSystem.FileSystem;
      const { workspaceRoot, workspacePath } = yield* writeBaseWorkspace();
      const repoRoot = yield* fs.makeTempDirectoryScoped();
      yield* Effect.promise(() => writeSeedFixture(repoRoot, "demo-seed"));

      const caseWorkspacePath = yield* stageCaseWorkspace({
        baseWorkspacePath: workspacePath,
        workspaceRoot,
        repoRoot,
        testCase: {
          id: "seeded-case",
          prompt: "Anything",
          expect: "invoke",
          workspace: { seed: "demo-seed", branch: "main", committed: {}, staged: {} },
          workspaceFiles: { "notes.md": "unstaged\n" },
        },
        attempt: 1,
      });

      expectCaseWorkspace(caseWorkspacePath, { workspaceRoot, workspacePath });
      expect(yield* fs.exists(path.join(caseWorkspacePath, ".git"))).toBe(true);
      expect(yield* fs.readFileString(path.join(caseWorkspacePath, "src", "index.js"))).toContain(
        "seed",
      );
      expect(yield* fs.readFileString(path.join(caseWorkspacePath, "notes.md"))).toBe("unstaged\n");
      // The lane-staged surfaces copied from the base workspace join the seed commit, so the only
      // dirty path the agent can see is the case's unstaged workspace file.
      const { stdout } = yield* Effect.promise(() =>
        execFileAsync("git", ["status", "--porcelain"], {
          cwd: caseWorkspacePath,
          env: seedGitEnvironment(),
        }),
      );
      expect(stdout.trimEnd().split("\n")).toStrictEqual(["?? notes.md"]);
    }),
  );

  it.effect(
    "copies the base workspace and applies fixture workspace files",
    Effect.fnUntraced(function* () {
      const fs = yield* FileSystem.FileSystem;
      const { workspaceRoot, workspacePath } = yield* writeBaseWorkspace();

      const caseWorkspacePath = yield* stageCaseWorkspace({
        baseWorkspacePath: workspacePath,
        workspaceRoot,
        // A case without a workspace block reads nothing from the repository.
        repoRoot: yield* fs.makeTempDirectoryScoped(),
        testCase: {
          id: "agents-case",
          prompt: "Anything",
          expect: "skip",
          workspaceFiles: { "AGENTS.md": "Use Gitmoji.\n" },
        },
        attempt: 1,
      });

      expectCaseWorkspace(caseWorkspacePath, { workspaceRoot, workspacePath });
      expect(yield* fs.readFileString(path.join(caseWorkspacePath, "AGENTS.md"))).toBe(
        "Use Gitmoji.\n",
      );
      expect(
        yield* fs.readFileString(
          path.join(caseWorkspacePath, ".agents", "skills", "auto-skill", "SKILL.md"),
        ),
      ).toContain("auto-skill");
    }),
  );

  it.effect(
    "gives each case its own copy of the base workspace",
    Effect.fnUntraced(function* () {
      const fs = yield* FileSystem.FileSystem;
      const { workspaceRoot, workspacePath } = yield* writeBaseWorkspace();
      const repoRoot = yield* fs.makeTempDirectoryScoped();
      const stage = (id: string, workspaceFiles: Record<string, string>) =>
        stageCaseWorkspace({
          baseWorkspacePath: workspacePath,
          workspaceRoot,
          repoRoot,
          testCase: { id, prompt: "Anything", expect: "skip", workspaceFiles },
          attempt: 1,
        });

      const firstPath = yield* stage("first-case", { "first.md": "first\n" });
      const secondPath = yield* stage("second-case", { "second.md": "second\n" });

      expect(secondPath).not.toBe(firstPath);
      expect(yield* fs.exists(path.join(secondPath, "first.md"))).toBe(false);
    }),
  );

  it.effect(
    "gives each attempt of a case its own copy of the base workspace",
    Effect.fnUntraced(function* () {
      const fs = yield* FileSystem.FileSystem;
      const { workspaceRoot, workspacePath } = yield* writeBaseWorkspace();
      const repoRoot = yield* fs.makeTempDirectoryScoped();
      const testCase = {
        id: "agents-case",
        prompt: "Anything",
        expect: "skip" as const,
        workspaceFiles: { "AGENTS.md": "Use Gitmoji.\n" },
      };
      const stage = (attempt: number) =>
        stageCaseWorkspace({
          baseWorkspacePath: workspacePath,
          workspaceRoot,
          repoRoot,
          testCase,
          attempt,
        });

      const firstPath = yield* stage(1);
      // An agent that edits its workspace in one attempt cannot leak the edit into the next.
      yield* fs.writeFileString(path.join(firstPath, "AGENTS.md"), "Edited by attempt 1.\n");
      const secondPath = yield* stage(2);

      expect(secondPath).not.toBe(firstPath);
      expect(yield* fs.readFileString(path.join(secondPath, "AGENTS.md"))).toBe("Use Gitmoji.\n");
    }),
  );
});
