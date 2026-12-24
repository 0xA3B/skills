import path from "node:path";

import { Effect, FileSystem, Result } from "effect";

import { readText } from "../../read-text.ts";
import { caseAttemptKey } from "../fixtures/index.ts";
import { isRecord } from "../json.ts";
import type { RuntimeResources } from "../runtime.ts";
import {
  EVAL_MARKETPLACE_NAME,
  prepareCodexHome,
  stageCodexPluginCaches,
  writeCodexMarketplaceCatalog,
} from "./codex-home.ts";
import {
  finishCliRun,
  prepareCaseArtifacts,
  readCliVersion,
  spawnStreamingCli,
  type StreamingCliOutput,
} from "./exec.ts";
import {
  type AgentLane,
  type CaseExecuteOptions,
  type CaseObservations,
  createObserver,
  LaneError,
  SKIP_DECISION_ITEM_BUDGET,
} from "./lane.ts";
import {
  decideCommandSkillLoads,
  type InvocableSkill,
  stagedSkillAtPath,
  touchesSkills,
} from "./skill-reads.ts";
import {
  createStagedLane,
  type LaneHooksCaseContext,
  type LaneHooksRunContext,
} from "./staged-lane.ts";
import type { StagedDeployment } from "./staging.ts";

export type { InvocableSkill } from "./skill-reads.ts";

// The Codex lane counts every non-reasoning item, including the workspace reconnaissance commands
// its generic command events cannot separate from decisions. Recorded gpt-6-sol runs on seeded
// workspaces read the skill file at the fifth or sixth item after two to four such commands, so
// the lane allows three items beyond the default before a run is stopped as a skip.
export const CODEX_SKIP_DECISION_ITEM_BUDGET = SKIP_DECISION_ITEM_BUDGET + 3;

type CodexLaneOptions = {
  sourceCodexHome?: string;
};

// Codex has no skill tool and its event stream has no skill event (checked on codex-cli 0.160.0:
// `exec --json`, the session rollout, and app-server all lack one), so an implicit invocation is a
// shell read of the staged SKILL.md, and this lane detects invocation from those reads. Staged
// skill copies are byte-identical to the committed skills.
export function createCodexLane(options: CodexLaneOptions = {}): AgentLane {
  return createStagedLane({
    repoLocalSurface: ".agents",
    skipDecisionItemBudget: CODEX_SKIP_DECISION_ITEM_BUDGET,
    prepareRun: Effect.fn("prepareCodexRun")(function* ({
      runDir,
      model,
      effort,
      runtime,
      deployment,
    }: LaneHooksRunContext) {
      // Codex's event stream names neither its version nor the model, so the version is read once
      // here; the requested model stands as the model.
      const agentVersion = yield* readCliVersion("codex");
      // Per-case homes nest under the run home, so tracking the run home covers a case whose
      // own tracking never happened.
      yield* runtime.track(path.join(runDir, "codex-home"));
      if (deployment.stagedPlugins.length > 0) {
        yield* writeCodexMarketplaceCatalog(deployment.deploymentPath, deployment.stagedPlugins);
      }
      return {
        agentVersion,
        prepareCase: (caseContext: LaneHooksCaseContext) =>
          prepareCodexCase({
            ...caseContext,
            runDir,
            deployment,
            model,
            effort,
            runtime,
            ...(options.sourceCodexHome === undefined
              ? {}
              : { sourceCodexHome: options.sourceCodexHome }),
          }),
      };
    }),
  });
}

type CodexCaseContext = LaneHooksCaseContext & {
  runDir: string;
  deployment: StagedDeployment;
  model: string;
  effort: string;
  runtime: RuntimeResources;
  sourceCodexHome?: string;
};

const prepareCodexCase = Effect.fn("prepareCodexCase")(function* (context: CodexCaseContext) {
  const { testCase, attempt, deployment, workspacePath } = context;
  if (workspacePath !== deployment.workspacePath) {
    yield* refuseShadowingSkillFiles(workspacePath, deployment.invocableSkills);
  }

  // Tracked before anything is written so a setup failure still leaves nothing behind.
  const attemptKey = caseAttemptKey(testCase.id, attempt);
  const codexHome = yield* context.runtime.track(
    path.join(context.runDir, "codex-home", "cases", attemptKey),
  );
  yield* prepareCodexHome({
    codexHome,
    workspacePath,
    model: context.model,
    effort: context.effort,
    ...(deployment.stagedPlugins.length > 0
      ? {
          marketplaceName: EVAL_MARKETPLACE_NAME,
          marketplaceSourcePath: deployment.deploymentPath,
          pluginNames: deployment.stagedPlugins.map((stagedPlugin) => stagedPlugin.pluginName),
        }
      : {}),
    ...(context.sourceCodexHome === undefined ? {} : { sourceCodexHome: context.sourceCodexHome }),
  });
  yield* stageCodexPluginCaches(codexHome, deployment.stagedPlugins);
  // Codex also loads skills from .agents/skills in the user's home directory, whatever CODEX_HOME
  // is. An empty home keeps the user's personal skills from competing with the staged ones.
  const userHome = path.join(codexHome, "home");
  yield* (yield* FileSystem.FileSystem).makeDirectory(userHome);
  return {
    execute: (executeOptions: CaseExecuteOptions) =>
      runCodexExec({
        ...executeOptions,
        prompt: testCase.prompt,
        codexHome,
        userHome,
        workspacePath,
        invocableSkills: deployment.invocableSkills,
        allowRead: testCase.allowRead ?? [],
      }),
  };
});

// A seed or fixture file at a staged skill's path would turn a read of project content into a
// credited load, so the case is refused instead. Fixture content cannot reach the lane-owned
// .agents and .claude entries, where the staged repo-local copies live.
const refuseShadowingSkillFiles = Effect.fn("refuseShadowingSkillFiles")(function* (
  workspacePath: string,
  skills: readonly InvocableSkill[],
) {
  const fs = yield* FileSystem.FileSystem;
  for (const name of yield* fs.readDirectory(workspacePath, { recursive: true })) {
    if (path.basename(name) !== "SKILL.md") continue;
    const relativePath = name.split(path.sep).join("/");
    if ([".agents", ".claude", ".git"].includes(relativePath.split("/")[0] ?? "")) continue;
    const skillLabel = stagedSkillAtPath(relativePath, skills);
    if (
      skillLabel !== undefined &&
      (yield* fs.lstat(path.join(workspacePath, name))).type === "File"
    ) {
      return yield* Effect.fail(
        new LaneError({
          message: `workspace file "${relativePath}" sits at the path of staged skill ${skillLabel}, so the Codex lane would credit a read of it as a load; move it to another path.`,
        }),
      );
    }
  }
});

// Single pass over the JSONL events for agent activity, completed decision items (reasoning items
// are excluded because they arrive before the model has committed to acting), and the trigger
// decision: the staged skills loaded by the first command that loads any, plus those loaded by the
// other commands of the tool call that ran it. The model writes one tool call before it sees any
// result, and its commands can finish in any order, so the first load alone can name an applied
// helper and miss the skill that applies it. Later tool calls are workflow behavior, such as a
// skill the workflow reads as data, so neither their loads nor their unclassified accesses count.
// Load order is preserved for reporting and for the verdict's wrong-skill selection; the
// dependency rule itself is order-free. A load of a skill in allowRead is a read of the prompt's
// subject, not an invocation, so it neither starts nor joins the decision.
export function observeCodexOutput(
  output: StreamingCliOutput,
  invocableSkills: readonly InvocableSkill[],
  allowRead: readonly string[] = [],
): CaseObservations {
  const observer = createCodexObserver(invocableSkills, allowRead);
  observer.onLine(output.stdout);
  return observer.output.observations;
}

function createCodexObserver(
  invocableSkills: readonly InvocableSkill[],
  allowRead: readonly string[],
  stopWhen?: CaseExecuteOptions["stopWhen"],
) {
  const openToolCalls: unknown[] = [];
  // The tool call that started each running command that can reach a skill file. The command is
  // tracked apart from the call because a tool call can complete before its commands do. Events do
  // not name a command's tool call, so the owner is the latest open one; no recorded run overlaps
  // two. Every recorded command has a start event.
  const skillCommandOwners = new Map<unknown, unknown>();
  // The tool call that holds the first load; undefined when that command ran outside any.
  let decidingToolCall: unknown;
  return createObserver((event, output) => {
    const { observations } = output;
    if (event["type"] === "item.completed" || event["type"] === "turn.completed") {
      observations.hasActivity = true;
    }
    // turn.failed is the terminal failure event of `codex exec --json`. Top-level error events are
    // not terminal: they also carry retry notices ("Reconnecting... 2/5") after which the turn
    // continues, so they never set the signal.
    if (event["type"] === "turn.failed") {
      observations.errorSignal = codexErrorMessage(event) ?? "turn.failed event";
    }
    const item = event["item"];
    if (!isRecord(item)) {
      return;
    }
    const command = item["type"] === "command_execution" ? item["command"] : undefined;
    if (event["type"] === "item.started") {
      if (item["type"] === "tool_call") {
        openToolCalls.push(item["id"]);
      }
      if (typeof command === "string" && touchesSkills(command, invocableSkills)) {
        skillCommandOwners.set(item["id"], openToolCalls.at(-1));
        // Any running skill read could still become the first load.
        observations.decisionOpen ||= observations.signal === "none";
      }
    }
    if (event["type"] !== "item.completed") {
      return;
    }
    // In one-line-dispatch (#301, codex-cli 0.177.4), the parent's `exec --json` stream included
    // its spawn and wait calls but omitted the child's commands. Neither the budget nor skill
    // attribution needs a thread filter on that stream.
    if (item["type"] !== "reasoning") {
      observations.decisionItemCount += 1;
    }
    if (item["type"] === "agent_message") {
      output.finalMessage = typeof item["text"] === "string" ? item["text"] : "";
    }
    if (item["type"] === "tool_call" && openToolCalls.includes(item["id"])) {
      openToolCalls.splice(openToolCalls.indexOf(item["id"]), 1);
    }
    if (typeof command === "string") {
      const owner = skillCommandOwners.has(item["id"])
        ? skillCommandOwners.get(item["id"])
        : openToolCalls.at(-1);
      skillCommandOwners.delete(item["id"]);
      const undecided = observations.signal === "none";
      if (undecided || (owner !== undefined && owner === decidingToolCall)) {
        recordSkillAccess(item, command, observations, invocableSkills, allowRead);
      }
      if (undecided && observations.signal !== "none") {
        decidingToolCall = owner;
      }
    }
    // Before the first load, only a running skill read holds the decision open. A command that has
    // not started is past the decision-item budget, whichever tool call it would run in.
    observations.decisionOpen =
      observations.signal === "none"
        ? skillCommandOwners.size > 0
        : decidingToolCall !== undefined &&
          (openToolCalls.includes(decidingToolCall) ||
            [...skillCommandOwners.values()].includes(decidingToolCall));
  }, stopWhen);
}

function recordSkillAccess(
  item: Record<string, unknown>,
  command: string,
  observations: CaseObservations,
  invocableSkills: readonly InvocableSkill[],
  allowRead: readonly string[],
) {
  const decision = decideCommandSkillLoads(
    {
      command,
      output: typeof item["aggregated_output"] === "string" ? item["aggregated_output"] : "",
      failed: commandFailed(item),
    },
    invocableSkills,
  );
  if (decision.unclassified.length > 0) {
    const previous = observations.unclassifiedSkillAccess;
    observations.unclassifiedSkillAccess = [
      ...(previous === undefined ? [] : [previous]),
      ...decision.unclassified,
    ].join("\n");
  }
  const allowedReads = decision.loads.filter((label) => allowRead.includes(label));
  if (allowedReads.length > 0) {
    observations.allowedReads = [
      ...new Set([...(observations.allowedReads ?? []), ...allowedReads]),
    ];
  }
  const loads = decision.loads.filter((label) => !allowRead.includes(label));
  if (loads.length > 0) {
    observations.signal = "command-skill-read";
    observations.invokedSkills = [...new Set([...observations.invokedSkills, ...loads])];
  }
}

function codexErrorMessage(event: Record<string, unknown>): string | undefined {
  const error = event["error"];
  return isRecord(error) && typeof error["message"] === "string" ? error["message"] : undefined;
}

function commandFailed(item: Record<string, unknown>): boolean {
  const exitCode = item["exit_code"];
  return item["status"] === "failed" || (typeof exitCode === "number" && exitCode !== 0);
}

type CodexExecOptions = CaseExecuteOptions & {
  prompt: string;
  invocableSkills: readonly InvocableSkill[];
  allowRead: readonly string[];
  codexHome: string;
  userHome: string;
  workspacePath: string;
};

const runCodexExec = Effect.fn("runCodexExec")(function* (options: CodexExecOptions) {
  const observer = createCodexObserver(
    options.invocableSkills,
    options.allowRead,
    options.stopWhen,
  );
  const paths = yield* prepareCaseArtifacts(options.caseDir);

  const args = [
    "-a",
    "never",
    // A trigger decision needs only reads, and a read-only case cannot change the workspace its
    // sibling cases share.
    "-s",
    "read-only",
    "exec",
    "--json",
    "--ephemeral",
    "--skip-git-repo-check",
    "--ignore-rules",
    "--color",
    "never",
    "-C",
    options.workspacePath,
    "-o",
    paths.finalMessagePath,
  ];

  args.push("--", options.prompt);

  const result = yield* spawnStreamingCli("codex", args, {
    cwd: options.workspacePath,
    env: { ...process.env, CODEX_HOME: options.codexHome, HOME: options.userHome },
    timeoutMs: options.timeoutMs,
    label: "codex exec",
    onLine: observer.onLine,
    ...(options.abortSignal === undefined ? {} : { abortSignal: options.abortSignal }),
  });

  const finalMessage = yield* readFinalMessage(
    paths.finalMessagePath,
    observer.output.finalMessage,
  );
  return yield* finishCliRun({
    result,
    label: "codex exec",
    paths,
    finalMessage,
    observations: observer.output.observations,
  });
});

// A run stopped at the invocation signal or the decision-item budget is killed before codex exec
// writes its -o file, so the lane writes the last agent message there itself: every case directory
// then carries the same artifact set, and finalMessagePath always names a file that exists.
const readFinalMessage = Effect.fn("readFinalMessage")(function* (
  finalMessagePath: string,
  fallback: string,
) {
  const fs = yield* FileSystem.FileSystem;
  const result = yield* Effect.result(readText(finalMessagePath));
  if (Result.isSuccess(result)) return result.success;
  if (result.failure.reason._tag === "NotFound") {
    yield* fs.writeFileString(finalMessagePath, fallback);
  }
  return fallback;
});
