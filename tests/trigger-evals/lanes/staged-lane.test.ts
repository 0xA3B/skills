import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";

import { describe, expect, it } from "vitest";

import {
  createStagedLane,
  type LaneHooks,
  type LaneHooksCaseContext,
  type LaneHooksRunContext,
} from "../../../src/trigger-evals/lanes/staged-lane.js";
import {
  buildCliRunResult,
  makeLaneRunOptions,
  triggerCase,
  triggerFixtureYaml,
  writeRepoFixture,
} from "../test-utils.js";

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
    async prepareRun(context) {
      calls.runs.push(context);
      return {
        agentVersion: "fake-cli 1.2.3",
        async prepareCase(caseContext) {
          const notes = await readFile(path.join(caseContext.workspacePath, "notes.md"), "utf8")
            .then(() => true)
            .catch(() => false);
          calls.cases.push({ ...caseContext, sawNotes: notes });
          return {
            execute: async () => buildCliRunResult(),
            observe: () => ({
              signal: "none",
              invokedSkills: [],
              hasActivity: true,
              decisionItemCount: 0,
            }),
            cleanup: async () => undefined,
          };
        },
        cleanup: async () => {
          calls.runCleanups += 1;
        },
      };
    },
  };
  return { hooks, calls };
}

describe("createStagedLane", () => {
  it("stages the deployment once and reports it with the hooks' budget and version", async () => {
    const repoRoot = await writeRepoFixture({ siblingSkills: [{ name: "helper-skill" }] });
    const runOptions = await makeLaneRunOptions(
      "claude",
      repoRoot,
      "plugins/demo/skills/auto-skill",
    );
    await writeFile(
      runOptions.target.fixturePath,
      `applies:\n  - demo:helper-skill\n${triggerFixtureYaml()}`,
    );
    const { hooks, calls } = createRecordingHooks();

    const laneRun = await createStagedLane(hooks).prepareRun(runOptions);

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
  });

  it("shares the base workspace between plain cases and copies it per attempt for a case with files", async () => {
    const repoRoot = await writeRepoFixture();
    const { hooks, calls } = createRecordingHooks();
    const laneRun = await createStagedLane(hooks).prepareRun(
      await makeLaneRunOptions("claude", repoRoot, "plugins/demo/skills/auto-skill"),
    );
    const notesCase = triggerCase("notes-case", "skip", { workspaceFiles: { "notes.md": "hi\n" } });

    const plainCase = await laneRun.prepareCase(triggerCase("plain-case", "skip"), 1);
    const otherPlainCase = await laneRun.prepareCase(triggerCase("other-plain-case", "skip"), 1);
    const firstAttempt = await laneRun.prepareCase(notesCase, 1);
    const secondAttempt = await laneRun.prepareCase(notesCase, 2);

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
  });

  it("runs the hooks' run cleanup when the lane run is cleaned up", async () => {
    const repoRoot = await writeRepoFixture();
    const { hooks, calls } = createRecordingHooks();
    const laneRun = await createStagedLane(hooks).prepareRun(
      await makeLaneRunOptions("claude", repoRoot, "plugins/demo/skills/auto-skill"),
    );

    await laneRun.cleanup();

    expect(calls.runCleanups).toBe(1);
  });
});
