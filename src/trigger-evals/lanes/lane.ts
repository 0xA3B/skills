import { Data, type Effect, type FileSystem, type PlatformError, type Scope } from "effect";
import type { ChildProcessSpawner } from "effect/process";

import type { Agent, Skill, SkillDirectory } from "../../skills/index.ts";
import type { TriggerCase } from "../fixtures/index.ts";
import { isRecord, parseJsonlEvents } from "../json.ts";
import type { MarketplacePluginEntry } from "../marketplace.ts";
import type { RuntimeResources } from "../runtime.ts";

export class LaneError extends Data.TaggedError("LaneError")<{
  message: string;
  cause?: unknown;
}> {}

// Trigger evals default to the models this repository's skills are used with day to day, so
// results predict real invocation behavior. Full-sweep comparisons showed trigger boundaries are
// model-specific, so proxying with smaller models measures the wrong thing. Override with
// --model/--effort to spot-check other models.
export const DEFAULT_EVAL_MODELS: Record<Agent, string> = {
  claude: "claude-opus-5-6",
  codex: "gpt-6.2-sol",
};
export const DEFAULT_EVAL_EFFORT = "medium";

// The trigger decision happens near the front of the turn, so once this many decision-bearing items
// complete without an invocation signal, the run is stopped and classified as a clean skip instead
// of waiting for the full workflow or the case timeout. Lanes exclude reasoning and any structured
// reconnaissance they can identify. Observed invocations surface within about three such items, so
// five keeps late invocations safe while cutting long skip runs short. A lane whose items include
// reconnaissance it cannot identify sets its own budget on LaneRun.skipDecisionItemBudget.
export const SKIP_DECISION_ITEM_BUDGET = 5;

// How a CLI run ended, so the caller can tell a run that finished naturally from one stopped by
// the stopWhen predicate or cut off by the case timeout.
export type CliEndReason = "completed" | "stop-when" | "timeout" | "abort" | "spawn-error";

export type CliRunResult = {
  exitCode: number | null;
  finalMessage: string;
  stdout: string;
  stderr: string;
  stdoutPath: string;
  stderrPath: string;
  finalMessagePath: string;
  endedBy?: CliEndReason;
  error?: string;
};

export type LaneEffect<A> = Effect.Effect<
  A,
  LaneError | PlatformError.PlatformError,
  FileSystem.FileSystem | ChildProcessSpawner.ChildProcessSpawner | Scope.Scope
>;

export type LaneRunOptions = {
  runDir: string;
  target: Skill;
  model: string;
  effort: string;
  // Track runtime directories in the scope that owns them, either the run or an attempt.
  runtime: RuntimeResources;
  // Plugins staged alongside the target's own surface (the default deployment-context staging).
  // Entries matching a plugin-skill target's own plugin are deduplicated.
  extraPlugins?: MarketplacePluginEntry[];
  // Sibling repo-local skills staged alongside a repo-local target, mirroring how this checkout
  // loads every repo-local skill together. Never set for plugin-skill targets: repo-local skills
  // do not exist in a plugin's deployment context.
  extraRepoLocalSkills?: SkillDirectory[];
};

// Runtime-only execution concerns; everything tied to the case's identity (prompt, staging) is
// fixed at prepareCase so a case cannot be executed against inputs it was not
// prepared for.
export type CaseExecuteOptions = {
  caseDir: string;
  timeoutMs: number;
  stopWhen?: (observations: CaseObservations) => boolean;
  abortSignal?: AbortSignal;
};

// The attempt scope owns the case, including credentials. execute drains output after stopWhen
// requests termination and returns the final observations, including any shutdown events.
export type LaneCase = {
  workspacePath: string;
  execute(
    options: CaseExecuteOptions,
  ): LaneEffect<CliRunResult & { observations: CaseObservations }>;
};

export type LaneRun = {
  // Every staged skill's label regardless of invocation policy — manual-only skills also surface
  // in loaded-skills observations, so the isolation check must expect them.
  stagedSkillLabels: ReadonlySet<string>;
  // For each staged skill with a trigger fixture, the skills its fixture says it applies.
  skillDependencies: ReadonlyMap<string, ReadonlySet<string>>;
  // Decision items a case may complete without an invocation signal before it is stopped as a
  // skip; see SKIP_DECISION_ITEM_BUDGET for the base budget and what a lane counts as an item.
  skipDecisionItemBudget: number;
  // The agent CLI version, when the lane reads it once for the run rather than from each case's
  // output.
  agentVersion?: string;
  // Use a fresh scope per attempt so releasing a case never releases a sibling attempt.
  prepareCase(testCase: TriggerCase, attempt: number): LaneEffect<LaneCase>;
};

// The agent seam: everything that varies between Claude and Codex — which surfaces to stage, how
// to execute a case, and how to read raw CLI output into normalized observations — lives behind
// this interface. The runner and verdict stay agent-agnostic.
export type AgentLane = {
  prepareRun(options: LaneRunOptions): LaneEffect<LaneRun>;
};

export type InvocationSignal = "command-skill-read" | "stream-skill-tool-use" | "none";

// Normalized observations parsed from one case's raw CLI output. Lanes produce these; verdict
// classification consumes them without knowing any agent's stream format.
export type CaseObservations = {
  signal: InvocationSignal;
  // Labels of the skills in the trigger decision, in detection order. May name skills other than
  // the target; attribution to target vs wrong skill happens in the verdict. Later invocations are
  // workflow behavior and stay out.
  invokedSkills: string[];
  // Labels of the skills the agent read that the case's allow-read names, each once. They are not
  // part of the trigger decision.
  allowedReads?: string[];
  // True while a running command or tool call can still add a skill to the trigger decision, so the
  // run must not stop yet.
  decisionOpen?: boolean;
  hasActivity: boolean;
  // Lane-specific events that show the agent moved beyond reasoning or typed reconnaissance toward
  // a response or action. This is not a raw stream-event count.
  decisionItemCount: number;
  // Skills the agent reported loading at session start (Claude's init event); undefined when the
  // lane has no such signal.
  loadedSkills?: string[];
  // The model the requested model resolved to, and the agent CLI version, as the agent reported
  // them at session start (Claude's init event); undefined when the lane has no such signal.
  resolvedModel?: string;
  agentVersion?: string;
  // The agent runtime's own report that the turn failed (an API error, a dropped stream), quoted
  // from the lane's terminal error event. Such a run never reached a settled trigger decision.
  errorSignal?: string;
  // Commands up to and including the trigger decision that named a staged skill file in a form the
  // lane can classify neither as a load nor as an inspection, or that failed after a load without
  // showing whether the load ran (unless Codex reported it as denied), one per line. Such a command
  // may or may not have invoked the skill, so the verdict trusts neither reading of the run.
  unclassifiedSkillAccess?: string;
};

// One observer per execution. After a stop request, keep recording shutdown events without
// rechecking the predicate. Each call consumes only complete JSONL lines or the final EOF tail.
export function createObserver(
  consume: (
    event: Record<string, unknown>,
    output: { observations: CaseObservations; finalMessage: string },
  ) => void,
  stopWhen?: CaseExecuteOptions["stopWhen"],
) {
  const observations: CaseObservations = {
    signal: "none",
    invokedSkills: [],
    hasActivity: false,
    decisionItemCount: 0,
  };
  const output = { observations, finalMessage: "" };
  let stopped = false;
  return {
    output,
    onLine(line: string) {
      for (const event of parseJsonlEvents(line)) {
        if (!isRecord(event)) continue;
        consume(event, output);
        stopped ||=
          stopWhen?.({ ...observations, invokedSkills: [...observations.invokedSkills] }) ?? false;
      }
      return stopped;
    },
  };
}
