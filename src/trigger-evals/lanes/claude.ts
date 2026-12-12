import path from "node:path";

import { Effect, FileSystem } from "effect";

import { isRecord } from "../json.ts";
import { finishCliRun, prepareCaseArtifacts, spawnStreamingCli } from "./exec.ts";
import {
  type AgentLane,
  type CaseExecuteOptions,
  type CaseObservations,
  createObserver,
  SKIP_DECISION_ITEM_BUDGET,
} from "./lane.ts";
import {
  createStagedLane,
  type LaneHooksRunContext,
  type LaneHooksCaseContext,
} from "./staged-lane.ts";

// Trigger evals only observe whether the Skill tool fires, but the model may need to inspect
// case files before deciding, and a real session can dispatch a sub-agent, so a
// dispatch request meets the Agent tool instead of a surface that cannot honor it.
const EVAL_TOOLS = "Skill,Read,Glob,Grep,Agent";

type ClaudeLaneOptions = {
  configDir?: string;
};

// Claude Code invokes skills through the Skill tool, which is visible directly in the stream-json
// events. Plugin skills load through --plugin-dir; repo-local skills load as project skills from
// .claude/skills.
export function createClaudeLane(options: ClaudeLaneOptions = {}): AgentLane {
  return createStagedLane({
    repoLocalSurface: ".claude",
    skipDecisionItemBudget: SKIP_DECISION_ITEM_BUDGET,
    prepareRun: Effect.fn("prepareClaudeRun")(function* ({
      model,
      effort,
      deployment,
    }: LaneHooksRunContext) {
      yield* writeClaudeEvalSettings(deployment.workspacePath);
      const pluginDirs =
        deployment.stagedPlugins.length > 0
          ? deployment.stagedPlugins.map((stagedPlugin) =>
              path.join(deployment.deploymentPath, "plugins", stagedPlugin.pluginName),
            )
          : undefined;

      return {
        prepareCase: ({ testCase, workspacePath }: LaneHooksCaseContext) =>
          Effect.succeed({
            execute: (executeOptions: CaseExecuteOptions) =>
              runClaudeExec({
                ...executeOptions,
                prompt: testCase.prompt,
                workspacePath,
                model,
                effort,
                ...(pluginDirs === undefined ? {} : { pluginDirs }),
                ...(options.configDir === undefined ? {} : { configDir: options.configDir }),
              }),
          }),
      };
    }),
  });
}

// Bundled skills would compete with the staged ones, so the workspace's project settings turn
// them off; the verdict's isolation check reports any that load anyway.
const writeClaudeEvalSettings = Effect.fn("writeClaudeEvalSettings")(function* (
  workspacePath: string,
) {
  const fs = yield* FileSystem.FileSystem;
  const settingsPath = path.join(workspacePath, ".claude", "settings.json");
  yield* fs.makeDirectory(path.dirname(settingsPath), { recursive: true });
  yield* fs.writeFileString(
    settingsPath,
    `${JSON.stringify({ disableBundledSkills: true }, null, 2)}\n`,
  );
});

// Single pass over the stream-json events: Skill tool_use targets, the init event's loaded-skills
// list, agent activity, and decision-bearing assistant events. Thinking and structured
// reconnaissance do not show that Claude declined a skill, so they do not consume the skip budget.
export function observeClaudeOutput(stdout: string): CaseObservations {
  const observer = createClaudeObserver();
  observer.onLine(stdout);
  return observer.output.observations;
}

function createClaudeObserver(stopWhen?: CaseExecuteOptions["stopWhen"]) {
  let decisionMessageId: string | undefined;
  let sawInitEvent = false;
  return createObserver((event, output) => {
    const { observations } = output;
    const { invokedSkills } = observations;
    if (event["type"] === "result" && typeof event["result"] === "string") {
      output.finalMessage = event["result"];
    }
    // The trigger decision and the decision-item budget belong to the main thread. A dispatched
    // sub-agent's events carry the Agent tool_use id in parent_tool_use_id, and its Skill calls
    // serve the dispatched task, not the case's prompt; the main thread's Agent call already
    // counts as a decision item.
    if (isSubAgentEvent(event)) {
      return;
    }

    if (!sawInitEvent && event["type"] === "system" && event["subtype"] === "init") {
      sawInitEvent = true;
      const skills = event["skills"];
      if (Array.isArray(skills)) {
        observations.loadedSkills = skills.filter(
          (skill): skill is string => typeof skill === "string",
        );
      }
      const model = event["model"];
      if (typeof model === "string") observations.resolvedModel = model;
      const version = event["claude_code_version"];
      if (typeof version === "string") observations.agentVersion = `Claude Code ${version}`;
    }

    if (event["type"] === "assistant" || event["type"] === "result") {
      observations.hasActivity = true;
    }
    // A result with is_error carries the runtime's failure text as its result string; the
    // synthetic assistant event before it repeats that text, so it looks like a normal reply.
    if (event["type"] === "result" && event["is_error"] === true) {
      const text = event["result"];
      observations.errorSignal =
        typeof text === "string" && text.length > 0 ? text : "result reported an error";
    }
    if (isClaudeDecisionItem(event)) {
      observations.decisionItemCount += 1;
    }

    // The first assistant message with Skill calls is the trigger decision; a later one can land
    // before the runner's stop takes effect, and it is workflow behavior. stream-json emits each
    // content block as its own assistant event under the shared message id, so the decision keeps
    // every event of that message, or only the first event when it carries no id.
    const skillTargets = listSkillToolUseTargets(event);
    if (skillTargets.length > 0) {
      const messageId = assistantMessageId(event);
      if (invokedSkills.length === 0) {
        decisionMessageId = messageId;
        observations.signal = "stream-skill-tool-use";
        invokedSkills.push(...skillTargets);
      } else if (messageId !== undefined && messageId === decisionMessageId) {
        invokedSkills.push(...skillTargets);
      }
    }
  }, stopWhen);
}

const CLAUDE_RECONNAISSANCE_TOOLS = new Set(["Read", "Glob", "Grep"]);

// A text-only reply or a non-read tool call shows that Claude moved past skill selection. Narration
// paired with a read tool remains reconnaissance, and thinking-only assistant events remain
// reasoning. Skill calls also satisfy this predicate, but the invocation signal stops them first.
function isClaudeDecisionItem(event: Record<string, unknown>): boolean {
  if (event["type"] !== "assistant") {
    return false;
  }

  const message = event["message"];
  const content = isRecord(message) ? message["content"] : undefined;
  if (!Array.isArray(content)) {
    return false;
  }

  let hasText = false;
  let hasToolUse = false;
  for (const block of content) {
    if (!isRecord(block)) {
      continue;
    }
    if (block["type"] === "text") {
      hasText ||= typeof block["text"] === "string" && block["text"].trim().length > 0;
      continue;
    }
    if (block["type"] !== "tool_use") {
      continue;
    }

    hasToolUse = true;
    const toolName = block["name"];
    if (typeof toolName !== "string" || !CLAUDE_RECONNAISSANCE_TOOLS.has(toolName)) {
      return true;
    }
  }

  return hasText && !hasToolUse;
}

// The Skill tool names its target under the "command" key in stream-json events; "skill" is
// accepted as a fallback shape. Attribution downstream is exact-label only: substring matching
// against the serialized tool input would credit a target for a prefix-named sibling (foo:bar
// matching inside foo:bar-baz).
function listSkillToolUseTargets(event: Record<string, unknown>): string[] {
  const message = event["message"];
  const content = isRecord(message) ? message["content"] : undefined;
  if (!Array.isArray(content)) {
    return [];
  }

  const skillLabels: string[] = [];
  for (const block of content) {
    if (!isRecord(block) || block["type"] !== "tool_use" || block["name"] !== "Skill") {
      continue;
    }
    const input = block["input"];
    if (!isRecord(input)) {
      continue;
    }
    const skillLabel = input["command"] ?? input["skill"];
    if (typeof skillLabel === "string" && skillLabel.length > 0) {
      skillLabels.push(skillLabel);
    }
  }

  return skillLabels;
}

// Recorded 2026-11-09 on Claude Code 2.1.321: a sub-agent's assistant and user events carry the
// dispatching Agent tool_use id in parent_tool_use_id, and main-thread events carry null.
function isSubAgentEvent(event: Record<string, unknown>): boolean {
  const parentToolUseId = event["parent_tool_use_id"];
  return typeof parentToolUseId === "string" && parentToolUseId.length > 0;
}

function assistantMessageId(event: Record<string, unknown>): string | undefined {
  const message = event["message"];
  const id = isRecord(message) ? message["id"] : undefined;
  return typeof id === "string" && id.length > 0 ? id : undefined;
}

type ClaudeExecOptions = CaseExecuteOptions & {
  prompt: string;
  workspacePath: string;
  model: string;
  effort: string;
  pluginDirs?: string[];
  configDir?: string;
};

const runClaudeExec = Effect.fn("runClaudeExec")(function* (options: ClaudeExecOptions) {
  const fs = yield* FileSystem.FileSystem;
  const observer = createClaudeObserver(options.stopWhen);
  const paths = yield* prepareCaseArtifacts(options.caseDir);

  const args = [
    "-p",
    "--output-format",
    "stream-json",
    "--verbose",
    "--permission-mode",
    "dontAsk",
    "--tools",
    EVAL_TOOLS,
    "--setting-sources",
    "project",
    "--model",
    options.model,
    "--effort",
    options.effort,
  ];

  for (const pluginDir of options.pluginDirs ?? []) {
    args.push("--plugin-dir", pluginDir);
  }

  args.push(options.prompt);

  const result = yield* spawnStreamingCli("claude", args, {
    cwd: options.workspacePath,
    env: {
      ...process.env,
      ...(options.configDir === undefined ? {} : { CLAUDE_CONFIG_DIR: options.configDir }),
    },
    timeoutMs: options.timeoutMs,
    label: "claude -p",
    onLine: observer.onLine,
    ...(options.abortSignal === undefined ? {} : { abortSignal: options.abortSignal }),
  });

  const { finalMessage, observations } = observer.output;
  yield* fs.writeFileString(paths.finalMessagePath, finalMessage);
  return yield* finishCliRun({ result, label: "claude -p", paths, finalMessage, observations });
});
