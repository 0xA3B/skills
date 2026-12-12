import { Effect } from "effect";

import { errorMessage } from "../../error-message.ts";
import { needsCaseWorkspace, stageCaseWorkspace, type TriggerCase } from "../fixtures/index.ts";
import type { RuntimeResources } from "../runtime.ts";
import {
  type AgentLane,
  type LaneCase,
  type LaneEffect,
  LaneError,
  type LaneRunOptions,
} from "./lane.ts";
import { type StagedDeployment, stageDeployment } from "./staging.ts";

export type LaneHooksRunContext = {
  runDir: string;
  model: string;
  effort: string;
  // Track directories in the scope of the hook that creates them.
  runtime: RuntimeResources;
  // Already staged and tracked. The hooks may add their agent's own files to it.
  deployment: StagedDeployment;
};

export type LaneHooksCaseContext = {
  testCase: TriggerCase;
  attempt: number;
  // The attempt's workspace, complete before the hooks see it: the deployment's base
  // workspace, or the attempt's own copy when the case brings workspace content.
  workspacePath: string;
};

export type LaneRunHooks = {
  // The agent CLI version, when the hooks read it once for the run.
  agentVersion?: string;
  // Register resources in the attempt scope before any fallible setup that uses them.
  prepareCase(context: LaneHooksCaseContext): LaneEffect<Omit<LaneCase, "workspacePath">>;
};

// What differs between agents, supplied to the staging every eval lane shares: where the agent
// discovers project skills, how a staged deployment reaches its CLI, how a case executes, and how
// raw output reads as observations. The run scope owns resources shared between attempts.
export type LaneHooks = {
  repoLocalSurface: ".agents" | ".claude";
  // See LaneRun.skipDecisionItemBudget.
  skipDecisionItemBudget: number;
  prepareRun(context: LaneHooksRunContext): LaneEffect<LaneRunHooks>;
};

function stagingError(cause: Error): LaneError {
  return cause instanceof LaneError
    ? cause
    : new LaneError({ message: errorMessage(cause), cause });
}

// Builds an eval lane from one agent's hooks. The lane stages the target's deployment context once
// per run, before the hooks prepare the run, and stages each attempt's workspace before the hooks
// prepare the case.
export function createStagedLane(hooks: LaneHooks): AgentLane {
  return {
    prepareRun: Effect.fn("prepareRun")(function* (options: LaneRunOptions) {
      const { runDir, target, model, effort, runtime } = options;
      const deployment = yield* stageDeployment({
        target,
        plugins: options.extraPlugins ?? [],
        repoLocalSkills: options.extraRepoLocalSkills ?? [],
        repoLocalSurface: hooks.repoLocalSurface,
        runtime,
      }).pipe(Effect.mapError(stagingError));
      const runHooks = yield* hooks.prepareRun({
        runDir,
        model,
        effort,
        runtime,
        deployment,
      });
      return {
        stagedSkillLabels: deployment.stagedSkillLabels,
        skillDependencies: deployment.skillDependencies,
        skipDecisionItemBudget: hooks.skipDecisionItemBudget,
        ...(runHooks.agentVersion === undefined ? {} : { agentVersion: runHooks.agentVersion }),
        prepareCase: Effect.fn("prepareCase")(function* (testCase: TriggerCase, attempt: number) {
          // Cases run read-only, so a case without its own workspace content shares the base
          // workspace.
          const workspacePath = needsCaseWorkspace(testCase)
            ? yield* stageCaseWorkspace({
                baseWorkspacePath: deployment.workspacePath,
                workspaceRoot: deployment.workspaceRoot,
                repoRoot: target.repoRoot,
                testCase,
                attempt,
              }).pipe(Effect.mapError(stagingError))
            : deployment.workspacePath;
          const caseHooks = yield* runHooks.prepareCase({ testCase, attempt, workspacePath });
          return { workspacePath, ...caseHooks };
        }),
      };
    }),
  };
}
