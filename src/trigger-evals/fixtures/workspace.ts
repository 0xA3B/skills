import path from "node:path";

import { Effect, FileSystem } from "effect";

import type { TriggerCase } from "./fixture.ts";
import { stageSeededWorkspace, writeWorkspaceFiles } from "./seeds.ts";

// Artifacts, runtime directories, and workspaces use the same relative path for an attempt.
// Attempt numbers start at 1.
export function caseAttemptKey(caseId: string, attempt: number): string {
  return path.join(caseId, `attempt-${attempt}`);
}

// A case needs its own workspace copy when the fixture mutates it: a seeded git repository, or
// unstaged workspace files. Other cases share the base workspace.
// An empty workspace_files map declares no files, so it needs no per-case copy.
export function needsCaseWorkspace(testCase: TriggerCase): boolean {
  return (
    testCase.workspace !== undefined ||
    (testCase.workspaceFiles !== undefined && Object.keys(testCase.workspaceFiles).length > 0)
  );
}

// Copies the shared base workspace into a case-isolated one, then layers the fixture's workspace:
// a seeded git repository when the case declares one (its lane-staged surfaces join the seed
// commit), and the unstaged workspace files last. Callers that need no per-case mutation should
// keep using the base workspace instead.
export const stageCaseWorkspace = Effect.fn("stageCaseWorkspace")(function* (options: {
  baseWorkspacePath: string;
  workspaceRoot: string;
  repoRoot: string;
  testCase: TriggerCase;
  attempt: number;
}) {
  const fs = yield* FileSystem.FileSystem;
  const { testCase } = options;
  const workspacePath = path.join(
    options.workspaceRoot,
    "cases",
    caseAttemptKey(testCase.id, options.attempt),
    "workspace",
  );
  yield* fs.copy(options.baseWorkspacePath, workspacePath, { overwrite: true });

  if (testCase.workspace === undefined) {
    yield* writeWorkspaceFiles(workspacePath, testCase.workspaceFiles ?? {});
  } else {
    yield* stageSeededWorkspace({
      repoRoot: options.repoRoot,
      workspacePath,
      workspace: testCase.workspace,
      ...(testCase.workspaceFiles === undefined ? {} : { workspaceFiles: testCase.workspaceFiles }),
    });
  }

  return workspacePath;
});
