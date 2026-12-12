import path from "node:path";

import * as NodeServices from "@effect/platform-node/NodeServices";
import { beforeEach, describe, expect, layer, test } from "@effect/vitest";
import { Effect, FileSystem } from "effect";
import { vi } from "vitest";

import { createClaudeLane, observeClaudeOutput } from "../../../src/trigger-evals/lanes/claude.ts";
import type {
  StreamingCliOptions,
  StreamingCliResult,
} from "../../../src/trigger-evals/lanes/exec.ts";
import { tempDir } from "../../temp-dir.ts";
import {
  makeLaneRunOptions,
  skillToolUseEvent,
  triggerCase,
  writeRepoFixture,
  writeRepoLocalSkillFixture,
  writeSeedFixture,
} from "../test-utils.ts";

const spawnCalls = vi.hoisted(
  () => [] as Array<{ command: string; args: string[]; options: StreamingCliOptions }>,
);

// The lane is tested against the real filesystem; only the process boundary is faked.
vi.mock(import("../../../src/trigger-evals/lanes/exec.ts"), async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    spawnStreamingCli: (command, args, options) =>
      Effect.sync((): StreamingCliResult => {
        spawnCalls.push({ command, args, options });
        const stdout = [
          assistantEvent([skillCall("demo:auto-skill")], "first"),
          assistantEvent([skillCall("other:other-skill")], "first"),
          assistantEvent([skillCall("demo:late")], "next"),
          JSON.stringify({ type: "result", subtype: "success", result: "Loaded the skill." }),
        ].join("\n");
        for (const line of stdout.trimEnd().split("\n")) options.onLine?.(line);
        return { exitCode: 0, stdout, stderr: "", endedBy: "completed" };
      }),
  };
});

// Every value passed after a flag, in argument order.
function flagValues(args: string[] | undefined, flag: string): string[] {
  return (args ?? []).flatMap((arg, index) => (args?.[index - 1] === flag ? [arg] : []));
}

function assistantEvent(content: Array<Record<string, unknown>>, messageId?: string): string {
  return JSON.stringify({
    type: "assistant",
    message: { ...(messageId === undefined ? {} : { id: messageId }), content },
  });
}

function skillCall(skillLabel: string): Record<string, unknown> {
  return { type: "tool_use", name: "Skill", input: { command: skillLabel } };
}

const AGENT_CALL_ID = "toolu_agent";

function agentCall(): Record<string, unknown> {
  return {
    type: "tool_use",
    id: AGENT_CALL_ID,
    name: "Agent",
    input: { description: "Find the test command", prompt: "Find the file." },
  };
}

// Recorded 2026-11-09 on Claude Code 2.1.321: a main-thread assistant event carries
// parent_tool_use_id null, and a sub-agent's assistant and user events carry the id of the Agent
// tool_use that dispatched it.
function subAgentEvent(content: Array<Record<string, unknown>>, messageId?: string): string {
  return JSON.stringify({
    type: "assistant",
    parent_tool_use_id: AGENT_CALL_ID,
    message: { ...(messageId === undefined ? {} : { id: messageId }), content },
  });
}

layer(NodeServices.layer)("createClaudeLane", (it) => {
  beforeEach(() => {
    spawnCalls.length = 0;
  });

  it.effect(
    "stages only Claude surfaces for plugin targets",
    Effect.fn(function* () {
      const fs = yield* FileSystem.FileSystem;
      const repoRoot = yield* Effect.promise(() => writeRepoFixture());
      const lane = createClaudeLane();

      const laneRun = yield* lane.prepareRun(
        yield* Effect.promise(() =>
          makeLaneRunOptions("claude", repoRoot, "plugins/demo/skills/auto-skill"),
        ),
      );
      const laneCase = yield* laneRun.prepareCase(triggerCase("invoke-case", "invoke"), 1);

      // The documented base budget: Claude invocations surface within about three decision items.
      expect(laneRun.skipDecisionItemBudget).toBe(5);
      expect(laneRun.stagedSkillLabels).toStrictEqual(new Set(["demo:auto-skill"]));
      const settings = JSON.parse(
        yield* fs.readFileString(path.join(laneCase.workspacePath, ".claude", "settings.json")),
      ) as unknown;
      expect(settings).toStrictEqual({ disableBundledSkills: true });
      expect(
        yield* fs.exists(
          path.join(laneCase.workspacePath, ".agents", "plugins", "marketplace.json"),
        ),
      ).toBe(false);
    }),
  );

  it.effect(
    "builds claude args with model, effort, and deployment plugin dirs",
    Effect.fn(function* () {
      const fs = yield* FileSystem.FileSystem;
      const repoRoot = yield* Effect.promise(() => writeRepoFixture({ marketplace: true }));
      const lane = createClaudeLane({ configDir: "/tmp/claude-config" });

      const laneRun = yield* lane.prepareRun(
        yield* Effect.promise(() =>
          makeLaneRunOptions("claude", repoRoot, "plugins/demo/skills/auto-skill", {
            extraPlugins: [
              { pluginName: "other", pluginPath: path.join(repoRoot, "plugins", "other") },
            ],
          }),
        ),
      );
      const caseDir = yield* Effect.promise(tempDir);
      const laneCase = yield* laneRun.prepareCase(triggerCase("invoke-case", "invoke"), 1);
      const decisions: string[][] = [];
      const runResult = yield* laneCase.execute({
        caseDir,
        timeoutMs: 60_000,
        stopWhen: (observations) => {
          decisions.push(observations.invokedSkills);
          return observations.signal !== "none";
        },
      });
      // Shutdown can deliver more blocks from the first message and a later message.
      expect(decisions).toStrictEqual([["demo:auto-skill"]]);
      expect(runResult.observations.invokedSkills).toStrictEqual([
        "demo:auto-skill",
        "other:other-skill",
      ]);

      const call = spawnCalls[0];
      expect(call?.command).toBe("claude");
      expect(flagValues(call?.args, "--model")).toStrictEqual(["opus"]);
      expect(flagValues(call?.args, "--effort")).toStrictEqual(["medium"]);
      // Only the workspace's project settings load, and the model gets the read-only tool surface
      // plus the Agent tool, so a case can dispatch a sub-agent as a real session can.
      expect(flagValues(call?.args, "--setting-sources")).toStrictEqual(["project"]);
      expect(flagValues(call?.args, "--tools")).toStrictEqual(["Skill,Read,Glob,Grep,Agent"]);
      expect(call?.args?.at(-1)).toBe("Invoke the skill.");
      const pluginDirs = flagValues(call?.args, "--plugin-dir");
      expect(pluginDirs.map((pluginDir) => path.basename(pluginDir))).toStrictEqual([
        "demo",
        "other",
      ]);
      for (const pluginDir of pluginDirs) {
        expect(pluginDir.startsWith(`${laneCase.workspacePath}${path.sep}`)).toBe(false);
      }
      expect(yield* fs.exists(path.join(laneCase.workspacePath, "plugins"))).toBe(false);
      expect(call?.options.cwd).toBe(laneCase.workspacePath);
      expect(call?.options.env["CLAUDE_CONFIG_DIR"]).toBe("/tmp/claude-config");
      expect(runResult.stdoutPath).toBe(path.join(caseDir, "events.jsonl"));
      expect(yield* fs.readFileString(runResult.stdoutPath)).toContain("demo:auto-skill");
      // The final message is the result event's text.
      expect(runResult.finalMessage).toBe("Loaded the skill.");
      expect(yield* fs.readFileString(runResult.finalMessagePath)).toBe("Loaded the skill.");
    }),
  );

  it.effect(
    "stages repo-local targets as pristine project skills without Codex surfaces",
    Effect.fn(function* () {
      const fs = yield* FileSystem.FileSystem;
      const repoRoot = yield* Effect.promise(() => writeRepoLocalSkillFixture());
      const lane = createClaudeLane();

      const runOptions = yield* Effect.promise(() =>
        makeLaneRunOptions("claude", repoRoot, ".agents/skills/auto-skill"),
      );
      const laneRun = yield* lane.prepareRun(runOptions);
      const laneCase = yield* laneRun.prepareCase(triggerCase("repo-local-case", "invoke"), 1);

      expect(laneRun.stagedSkillLabels).toStrictEqual(new Set(["auto-skill"]));
      const stagedProjectSkill = yield* fs.readFileString(
        path.join(laneCase.workspacePath, ".claude", "skills", "auto-skill", "SKILL.md"),
      );
      expect(stagedProjectSkill).toBe(yield* fs.readFileString(runOptions.target.skillFilePath));
      expect(
        yield* fs.exists(
          path.join(laneCase.workspacePath, ".agents", "skills", "auto-skill", "SKILL.md"),
        ),
      ).toBe(false);
    }),
  );

  it.effect(
    "stages plugins plus repo-local siblings for repo-local targets",
    Effect.fn(function* () {
      const fs = yield* FileSystem.FileSystem;
      const repoRoot = yield* Effect.promise(() =>
        writeRepoLocalSkillFixture({
          marketplace: true,
          siblingSkills: [{ name: "sibling-skill" }],
        }),
      );
      const lane = createClaudeLane();

      const laneRun = yield* lane.prepareRun(
        yield* Effect.promise(() =>
          makeLaneRunOptions("claude", repoRoot, ".agents/skills/auto-skill", {
            extraPlugins: [
              { pluginName: "other", pluginPath: path.join(repoRoot, "plugins", "other") },
            ],
            extraRepoLocalSkills: [
              {
                skillName: "sibling-skill",
                skillPath: path.join(repoRoot, ".agents", "skills", "sibling-skill"),
              },
            ],
          }),
        ),
      );
      const caseDir = yield* Effect.promise(tempDir);
      const laneCase = yield* laneRun.prepareCase(triggerCase("repo-local-case", "invoke"), 1);
      yield* laneCase.execute({ caseDir, timeoutMs: 60_000 });

      expect(laneRun.stagedSkillLabels).toStrictEqual(
        new Set(["other:other-skill", "auto-skill", "sibling-skill"]),
      );
      // Plain repo-local cases share the base workspace like plain plugin cases do; a per-case copy
      // is reserved for workspace_files mutations.
      const secondPlainCase = yield* laneRun.prepareCase(
        triggerCase("other-repo-local-case", "skip"),
        1,
      );
      expect(secondPlainCase.workspacePath).toBe(laneCase.workspacePath);
      expect(laneCase.workspacePath).not.toContain(`cases${path.sep}`);
      // Both repo-local skills stage as project skills; the staged plugin competes through
      // --plugin-dir.
      for (const skillName of ["auto-skill", "sibling-skill"]) {
        expect(
          yield* fs.readFileString(
            path.join(laneCase.workspacePath, ".claude", "skills", skillName, "SKILL.md"),
          ),
        ).toBeDefined();
      }
      const pluginDirs = flagValues(spawnCalls[0]?.args, "--plugin-dir");
      expect(pluginDirs.map((pluginDir) => path.basename(pluginDir))).toStrictEqual(["other"]);
      const stagedPluginDir = pluginDirs[0];
      if (stagedPluginDir === undefined) {
        throw new Error("expected a staged plugin directory");
      }
      expect(stagedPluginDir.startsWith(`${laneCase.workspacePath}${path.sep}`)).toBe(false);
    }),
  );

  it.effect(
    "stages a seeded git workspace for cases with a workspace block",
    Effect.fn(function* () {
      const fs = yield* FileSystem.FileSystem;
      const repoRoot = yield* Effect.promise(() => writeRepoFixture());
      yield* Effect.promise(() => writeSeedFixture(repoRoot, "demo-seed"));
      const lane = createClaudeLane();

      const laneRun = yield* lane.prepareRun(
        yield* Effect.promise(() =>
          makeLaneRunOptions("claude", repoRoot, "plugins/demo/skills/auto-skill"),
        ),
      );
      const seededCase = yield* laneRun.prepareCase(
        triggerCase("seeded-case", "invoke", {
          workspace: { seed: "demo-seed", branch: "main", committed: {}, staged: {} },
        }),
        1,
      );

      // A seeded case gets its own copy instead of the base workspace plain cases share.
      const plainCase = yield* laneRun.prepareCase(triggerCase("plain-case", "skip"), 1);
      expect(seededCase.workspacePath).not.toBe(plainCase.workspacePath);
      // Lane-staged surfaces still accompany the seeded project.
      expect(
        yield* fs.readFileString(path.join(seededCase.workspacePath, ".claude", "settings.json")),
      ).toContain("disableBundledSkills");
    }),
  );

  it.effect(
    "evaluates Claude-only plugins without Codex metadata",
    Effect.fn(function* () {
      const repoRoot = yield* Effect.promise(() => writeRepoFixture({ claudeOnly: true }));
      const lane = createClaudeLane();

      const laneRun = yield* lane.prepareRun(
        yield* Effect.promise(() =>
          makeLaneRunOptions("claude", repoRoot, "plugins/demo/skills/auto-skill"),
        ),
      );

      expect(laneRun.stagedSkillLabels).toStrictEqual(new Set(["demo:auto-skill"]));
    }),
  );
});

describe("observeClaudeOutput", () => {
  test("reports an is_error result as a runtime error signal", () => {
    // Recorded shape from the run in #168: init, one synthetic assistant text event carrying the
    // error, then a result with subtype success but is_error true.
    const errorText =
      "API Error: 500 Internal server error. This is a server-side issue, usually temporary.";
    const stdout = [
      JSON.stringify({ type: "system", subtype: "init", skills: ["demo:auto-skill"] }),
      JSON.stringify({
        type: "assistant",
        message: { model: "<synthetic>", content: [{ type: "text", text: errorText }] },
      }),
      JSON.stringify({
        type: "result",
        subtype: "success",
        is_error: true,
        terminal_reason: "api_error",
        result: errorText,
      }),
    ].join("\n");

    const observations = observeClaudeOutput(stdout);

    expect(observations.signal).toBe("none");
    expect(observations.errorSignal).toBe(errorText);
    expect(observations.hasActivity).toBe(true);
  });

  test.each([
    [
      "quotes a fallback when an is_error result carries no text",
      {
        subtype: "error_during_execution",
        is_error: true,
        terminal_reason: "aborted_tools",
        result: "",
      },
      "result reported an error",
    ],
    [
      "reports no error signal for a completed result",
      { subtype: "success", is_error: false, result: "done" },
      undefined,
    ],
  ])("%s", (_label, result, errorSignal) => {
    const stdout = JSON.stringify({ type: "result", ...result });

    expect(observeClaudeOutput(stdout).errorSignal).toBe(errorSignal);
  });

  test("collects Skill tool_use targets from the command key", () => {
    const stdout = [
      "non-json noise",
      JSON.stringify({ type: "system", subtype: "init" }),
      skillToolUseEvent("demo:auto-skill").trim(),
    ].join("\n");

    const observations = observeClaudeOutput(stdout);

    expect(observations.signal).toBe("stream-skill-tool-use");
    expect(observations.invokedSkills).toStrictEqual(["demo:auto-skill"]);
    expect(observations.hasActivity).toBe(true);
  });

  test("accepts the skill key as a fallback shape", () => {
    const stdout = assistantEvent([
      { type: "tool_use", name: "Skill", input: { skill: "demo:auto-skill" } },
    ]);

    expect(observeClaudeOutput(stdout).invokedSkills).toStrictEqual(["demo:auto-skill"]);
  });

  // The trigger decision is the first assistant message with Skill calls; a later Skill message
  // that lands before the runner's stop takes effect is workflow behavior. Recorded 2026-09-24 on
  // Claude Code 2.1.281 (tdd documentation-only-change): stream-json emits each content block of
  // one message as its own assistant event under the shared message id, with tool results between
  // them.
  test("keeps only the Skill calls of the first assistant message that has any", () => {
    const stdout = [
      assistantEvent([{ type: "text", text: "Looking around first." }], "msg_0"),
      assistantEvent([skillCall("demo:auto-skill")], "msg_1"),
      JSON.stringify({ type: "user", message: { content: [{ type: "tool_result" }] } }),
      assistantEvent([skillCall("demo:helper-skill")], "msg_1"),
      assistantEvent([skillCall("demo:other-skill")], "msg_2"),
    ].join("\n");

    expect(observeClaudeOutput(stdout).invokedSkills).toStrictEqual([
      "demo:auto-skill",
      "demo:helper-skill",
    ]);
  });

  // The trigger decision belongs to the main thread: a sub-agent that loads a skill does so for
  // the dispatched task, not for the case's prompt.
  test("ignores Skill calls a dispatched sub-agent makes", () => {
    const stdout = [
      assistantEvent([agentCall()], "msg_main"),
      subAgentEvent([skillCall("demo:auto-skill")], "msg_sub"),
    ].join("\n");

    const observations = observeClaudeOutput(stdout);

    expect(observations.signal).toBe("none");
    expect(observations.invokedSkills).toStrictEqual([]);
  });

  test("keeps a main-thread Skill call sent with or after a dispatch", () => {
    const stdout = [
      JSON.stringify({
        type: "assistant",
        parent_tool_use_id: null,
        message: { id: "msg_main", content: [skillCall("demo:auto-skill"), agentCall()] },
      }),
      subAgentEvent([skillCall("demo:other-skill")], "msg_sub"),
    ].join("\n");

    expect(observeClaudeOutput(stdout).invokedSkills).toStrictEqual(["demo:auto-skill"]);
  });

  test("counts the main-thread Agent call as a decision item and no sub-agent event", () => {
    const stdout = [
      assistantEvent([agentCall()]),
      subAgentEvent([{ type: "text", text: "Searching." }]),
      subAgentEvent([{ type: "tool_use", name: "Agent", input: {} }]),
      subAgentEvent([{ type: "text", text: "The path is package.json." }]),
    ].join("\n");

    expect(observeClaudeOutput(stdout).decisionItemCount).toBe(1);
  });

  test("keeps only the first Skill event when assistant events carry no message id", () => {
    const stdout = [
      assistantEvent([skillCall("demo:auto-skill")]),
      assistantEvent([skillCall("demo:other-skill")]),
    ].join("\n");

    expect(observeClaudeOutput(stdout).invokedSkills).toStrictEqual(["demo:auto-skill"]);
  });

  test.each([
    [
      "reconnaissance paired with narration and text mentioning a label",
      0,
      [
        [
          { type: "text", text: "I could use demo:auto-skill here." },
          { type: "tool_use", name: "Read", input: { file_path: "demo:auto-skill" } },
        ],
      ],
    ],
    [
      "thinking and read-only reconnaissance",
      0,
      [
        [{ type: "thinking", thinking: "inspect first" }],
        [{ type: "tool_use", name: "Read", input: {} }],
        [{ type: "tool_use", name: "Glob", input: {} }],
        [{ type: "tool_use", name: "Grep", input: {} }],
      ],
    ],
    [
      "assistant text messages",
      3,
      [
        [{ type: "text", text: "step" }],
        [{ type: "text", text: "step" }],
        [{ type: "text", text: "step" }],
      ],
    ],
    ["a non-read tool call", 1, [[{ type: "tool_use", name: "Bash", input: { command: "pwd" } }]]],
  ])("gives %s a decision count of %i", (_label, decisionItemCount, messages) => {
    const observations = observeClaudeOutput(
      messages.map((content) => assistantEvent(content)).join("\n"),
    );

    expect(observations.decisionItemCount).toBe(decisionItemCount);
    // Neither text naming a label nor a read of it is a Skill tool call.
    expect(observations.signal).toBe("none");
    expect(observations.invokedSkills).toStrictEqual([]);
  });

  test("reads loaded skills from the first init event only", () => {
    const stdout = [
      JSON.stringify({ type: "system", subtype: "init", skills: ["demo:auto-skill", "doctor"] }),
      JSON.stringify({ type: "system", subtype: "init", skills: ["code-review"] }),
      JSON.stringify({ type: "result", result: "done" }),
    ].join("\n");

    const observations = observeClaudeOutput(stdout);

    expect(observations.loadedSkills).toStrictEqual(["demo:auto-skill", "doctor"]);
    expect(observations.hasActivity).toBe(true);
    expect(observations.decisionItemCount).toBe(0);
  });

  test("reads the resolved model and Claude Code version from the init event", () => {
    // Recorded 2026-10-02: the opus alias as Claude Code 2.1.286 reports it.
    const stdout = JSON.stringify({
      type: "system",
      subtype: "init",
      model: "claude-opus-5-5",
      claude_code_version: "2.1.286",
      skills: [],
    });

    const observations = observeClaudeOutput(stdout);

    expect(observations.resolvedModel).toBe("claude-opus-5-5");
    expect(observations.agentVersion).toBe("Claude Code 2.1.286");
  });

  test("reports no loaded skills or activity for an empty run", () => {
    const observations = observeClaudeOutput("");

    expect(observations.loadedSkills).toBeUndefined();
    expect(observations.hasActivity).toBe(false);
    expect(observations.decisionItemCount).toBe(0);
  });

  test("preserves a skill invocation at the decision-item budget", () => {
    const assistantText = assistantEvent([{ type: "text", text: "step" }]);
    const stdout = [
      assistantText,
      assistantText,
      assistantText,
      assistantText,
      skillToolUseEvent("demo:auto-skill").trim(),
    ].join("\n");

    const observations = observeClaudeOutput(stdout);

    expect(observations.decisionItemCount).toBe(5);
    expect(observations.invokedSkills).toStrictEqual(["demo:auto-skill"]);
  });
});
