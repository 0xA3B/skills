import path from "node:path";

import * as NodeServices from "@effect/platform-node/NodeServices";
import { expect, layer } from "@effect/vitest";
import { Effect, FileSystem } from "effect";

import {
  createStagedLane,
  type LaneHooks,
  type LaneHooksCaseContext,
  type LaneHooksRunContext,
} from "../../../src/trigger-evals/lanes/staged-lane.ts";
import {
  buildCliRunResult,
  makeLaneRunOptions,
  triggerCase,
  triggerFixtureYaml,
  writeRepoFixture,
} from "../test-utils.ts";

type HookCalls = {
  runs: LaneHooksRunContext[];
  runCleanups: number;
  // Each case context, with whether its workspace held notes.md when the hooks saw it.
  cases: Array<LaneHooksCaseContext & { sawNotes: boolean }>;
};

// Hooks that stage nothing of their own, so a test sees only what the shared step does.
function createRecordingHooks(): { hooks: LaneHooks; calls: HookCalls } {
  const calls: HookCalls = { runs: [], runCleanups: 0, cases: [] };
  const hooks: LaneHooks = {
    repoLocalSurface: ".claude",
    skipDecisionItemBudget: 7,
    prepareRun: Effect.fn(function* (context: LaneHooksRunContext) {
      calls.runs.push(context);
      yield* Effect.addFinalizer(() =>
        Effect.sync(() => {
          calls.runCleanups += 1;
        }),
      );
      return {
        agentVersion: "fake-cli 1.2.3",
        prepareCase: Effect.fn(function* (caseContext: LaneHooksCaseContext) {
          const fs = yield* FileSystem.FileSystem;
          const sawNotes = yield* fs.exists(path.join(caseContext.workspacePath, "notes.md"));
          calls.cases.push({ ...caseContext, sawNotes });
          return {
            execute: () =>
              Effect.succeed({
                ...buildCliRunResult(),
                observations: {
                  signal: "none" as const,
                  invokedSkills: [],
                  hasActivity: true,
                  decisionItemCount: 0,
                },
              }),
          };
        }),
      };
    }),
  };
  return { hooks, calls };
}

layer(NodeServices.layer)("createStagedLane", (it) => {
  it.effect(
    "stages the deployment once and reports it with the hooks' budget and version",
    Effect.fn(function* () {
      const fs = yield* FileSystem.FileSystem;
      const repoRoot = yield* Effect.promise(() =>
        writeRepoFixture({ siblingSkills: [{ name: "helper-skill" }] }),
      );
      const runOptions = yield* Effect.promise(() =>
        makeLaneRunOptions("claude", repoRoot, "plugins/demo/skills/auto-skill"),
      );
      yield* fs.writeFileString(
        runOptions.target.fixturePath,
        `applies:\n  - demo:helper-skill\n${triggerFixtureYaml()}`,
      );
      const { hooks, calls } = createRecordingHooks();

      const laneRun = yield* createStagedLane(hooks).prepareRun(runOptions);

      expect(laneRun.stagedSkillLabels).toStrictEqual(
        new Set(["demo:auto-skill", "demo:helper-skill"]),
      );
      expect(laneRun.skillDependencies.get("demo:auto-skill")).toStrictEqual(
        new Set(["demo:helper-skill"]),
      );
      expect(laneRun.skipDecisionItemBudget).toBe(7);
      expect(laneRun.agentVersion).toBe("fake-cli 1.2.3");
      expect(calls.runs).toHaveLength(1);
      expect(
        calls.runs[0]?.deployment.stagedPlugins.map((plugin) => plugin.pluginName),
      ).toStrictEqual(["demo"]);
    }),
  );

  it.effect(
    "shares the base workspace between plain cases and copies it per attempt for a case with files",
    Effect.fn(function* () {
      const repoRoot = yield* Effect.promise(() => writeRepoFixture());
      const { hooks, calls } = createRecordingHooks();
      const laneRun = yield* createStagedLane(hooks).prepareRun(
        yield* Effect.promise(() =>
          makeLaneRunOptions("claude", repoRoot, "plugins/demo/skills/auto-skill"),
        ),
      );
      const notesCase = triggerCase("notes-case", "skip", {
        workspaceFiles: { "notes.md": "hi\n" },
      });

      const plainCase = yield* laneRun.prepareCase(triggerCase("plain-case", "skip"), 1);
      const otherPlainCase = yield* laneRun.prepareCase(triggerCase("other-plain-case", "skip"), 1);
      const firstAttempt = yield* laneRun.prepareCase(notesCase, 1);
      const secondAttempt = yield* laneRun.prepareCase(notesCase, 2);

      const baseWorkspacePath = calls.runs[0]?.deployment.workspacePath;
      expect(plainCase.workspacePath).toBe(baseWorkspacePath);
      expect(otherPlainCase.workspacePath).toBe(baseWorkspacePath);
      expect(firstAttempt.workspacePath).not.toBe(baseWorkspacePath);
      expect(secondAttempt.workspacePath).not.toBe(firstAttempt.workspacePath);
      // The case workspace is complete before the hooks prepare the case in it.
      expect(
        calls.cases.map(({ attempt, sawNotes, testCase }) => [testCase.id, attempt, sawNotes]),
      ).toStrictEqual([
        ["plain-case", 1, false],
        ["other-plain-case", 1, false],
        ["notes-case", 1, true],
        ["notes-case", 2, true],
      ]);
      expect(calls.cases.map((caseContext) => caseContext.workspacePath)).toStrictEqual([
        plainCase.workspacePath,
        otherPlainCase.workspacePath,
        firstAttempt.workspacePath,
        secondAttempt.workspacePath,
      ]);
    }),
  );

  it.effect(
    "releases hook resources at run scope close",
    Effect.fn(function* () {
      const repoRoot = yield* Effect.promise(() => writeRepoFixture());
      const { hooks, calls } = createRecordingHooks();
      yield* Effect.scoped(
        createStagedLane(hooks).prepareRun(
          yield* Effect.promise(() =>
            makeLaneRunOptions("claude", repoRoot, "plugins/demo/skills/auto-skill"),
          ),
        ),
      );

      expect(calls.runCleanups).toBe(1);
    }),
  );
});
