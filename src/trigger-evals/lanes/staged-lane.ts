import { needsCaseWorkspace, stageCaseWorkspace, type TriggerCase } from "../fixtures/index.js";
import type { RuntimeResources } from "../runtime.js";
import type { AgentLane, LaneCase, LaneRun, LaneRunOptions } from "./lane.js";
import { type StagedDeployment, stageDeployment } from "./staging.js";

export type LaneHooksRunContext = {
  runDir: string;
  model: string;
  effort: string;
  // The run's registry of runtime directories. The hooks track every directory they create: for
  // the run, or under the attempt's caseAttemptKey when it belongs to one attempt, because the
  // runner releases that scope as soon as the attempt ends.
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
  // Prepares what the agent needs to run one attempt in the given workspace. A rejection must
  // leave nothing behind that the runtime does not track.
  prepareCase(context: LaneHooksCaseContext): Promise<Omit<LaneCase, "workspacePath">>;
  // Runs once when the run ends, however it ends, before the runtime releases its directories,
  // and only after prepareRun resolved. For state that must go even when the runtime keeps its
  // directories for debugging.
  cleanup(): Promise<void>;
};

// What differs between agents, supplied to the staging every eval lane shares: where the agent
// discovers project skills, how a staged deployment reaches its CLI, how a case executes, and how
// raw output reads as observations. A prepareRun that rejects must leave nothing behind that the
// runtime does not track, because cleanup does not run for it.
export type LaneHooks = {
  repoLocalSurface: ".agents" | ".claude";
  // See LaneRun.skipDecisionItemBudget.
  skipDecisionItemBudget: number;
  prepareRun(context: LaneHooksRunContext): Promise<LaneRunHooks>;
};

// Builds an eval lane from one agent's hooks. The lane stages the target's deployment context once
// per run, before the hooks prepare the run, and stages each attempt's workspace before the hooks
// prepare the case.
export function createStagedLane(hooks: LaneHooks): AgentLane {
  return {
    async prepareRun(options: LaneRunOptions): Promise<LaneRun> {
      const { runDir, target, model, effort, runtime } = options;
      const deployment = await stageDeployment({
        target,
        plugins: options.extraPlugins ?? [],
        repoLocalSkills: options.extraRepoLocalSkills ?? [],
        repoLocalSurface: hooks.repoLocalSurface,
        runtime,
      });
      const runHooks = await hooks.prepareRun({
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
        async prepareCase(testCase, attempt) {
          // Cases run read-only, so a case without its own workspace content shares the base
          // workspace.
          const workspacePath = needsCaseWorkspace(testCase)
            ? await stageCaseWorkspace({
                baseWorkspacePath: deployment.workspacePath,
                workspaceRoot: deployment.workspaceRoot,
                repoRoot: target.repoRoot,
                testCase,
                attempt,
              })
            : deployment.workspacePath;
          const caseHooks = await runHooks.prepareCase({ testCase, attempt, workspacePath });
          return { workspacePath, ...caseHooks };
        },
        cleanup: () => runHooks.cleanup(),
      };
    },
  };
}
