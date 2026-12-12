import { Effect } from "effect";
import { describe, expect, it } from "vitest";

import {
  makeTriggerRunner,
  type TriggerEvalCliOptions,
} from "../../src/trigger-evals/cli-options.ts";
import { runEffect } from "../run-effect.ts";

const skill = "plugins/foo/skills/bar";
const other = "plugins/baz/skills/qux";

// Run the real command with a handler that records what would reach the eval runner.
async function invoke(...args: string[]) {
  const calls: TriggerEvalCliOptions[] = [];
  const stdout: string[] = [];
  const stderr: string[] = [];
  const run = makeTriggerRunner((options) =>
    Effect.sync(() => {
      calls.push(options);
      return 0;
    }),
  );
  const code = await runEffect(
    run(args, {
      cwd: "/repo",
      log: (line) => stdout.push(line),
      error: (line) => stderr.push(line),
    }),
  );
  return { code, calls, stdout, stderr };
}

describe("trigger eval command", () => {
  it("defaults to a single Codex run and leaves runner defaults intact", async () => {
    expect(await invoke("--", skill)).toStrictEqual({
      code: 0,
      calls: [
        {
          agents: ["codex"],
          selection: { mode: "skill", skillPath: skill },
          withDependents: false,
          evalOptions: { force: false, keepRuntime: false },
        },
      ],
      stdout: [],
      stderr: [],
    });
  });

  it("passes execution options through and collects repeated case IDs", async () => {
    const result = await invoke(
      skill,
      "--agent",
      "claude",
      "--fixture",
      "custom.yaml",
      "--case",
      "case-a",
      "--case=case-b",
      "--model",
      "gpt-5",
      "--effort",
      "high",
      "--timeout-ms",
      "5000",
      "--concurrency",
      "4",
      "--repeat",
      "5",
      "--codex-home",
      "/tmp/codex",
      "--claude-config-dir",
      "/tmp/claude-config",
      "--keep-runtime",
      "--force",
      "--with-dependents",
    );
    expect(result.calls).toStrictEqual([
      {
        agents: ["claude"],
        selection: { mode: "skill", skillPath: skill },
        withDependents: true,
        evalOptions: {
          fixturePath: "custom.yaml",
          caseIds: ["case-a", "case-b"],
          model: "gpt-5",
          effort: "high",
          timeoutMs: 5000,
          concurrency: 4,
          repeat: 5,
          sourceCodexHome: "/tmp/codex",
          claudeConfigDir: "/tmp/claude-config",
          keepRuntime: true,
          force: true,
        },
      },
    ]);
  });

  it.each([
    {
      args: ["--plugin", "--", "plugins/foo"],
      selection: { mode: "plugin", pluginPath: "plugins/foo" },
    },
    { args: ["--marketplace"], selection: { mode: "marketplace", skillPaths: [] } },
    {
      args: ["--marketplace", "--", skill, other],
      selection: { mode: "marketplace", skillPaths: [skill, other] },
    },
  ])("supports the suite scripts with $args", async ({ args, selection }) => {
    const result = await invoke(...args, "--agent", "both", "--with-dependents");
    expect(result.calls).toMatchObject([
      { agents: ["codex", "claude"], selection, withDependents: true },
    ]);
  });

  it("narrows a single-skill marketplace run", async () => {
    const result = await invoke("--marketplace", skill, "--case", "a", "--fixture", "custom.yaml");
    expect(result.calls).toMatchObject([
      {
        selection: { mode: "marketplace", skillPaths: [skill] },
        evalOptions: { caseIds: ["a"], fixturePath: "custom.yaml" },
      },
    ]);
  });

  it("keeps a boolean-looking path from selecting the entire marketplace", async () => {
    const result = await invoke("--marketplace", "--", "1");
    expect(result.calls).toMatchObject([{ selection: { mode: "marketplace", skillPaths: ["1"] } }]);
  });

  it.each([
    "node-service",
    "evals/seeds/node-service",
    "evals/seeds/node-service/",
    "./evals/seeds/node-service",
  ])("selects a workspace seed from %s", async (value) => {
    const result = await invoke("--seed", value);
    expect(result.calls).toMatchObject([{ selection: { mode: "seed", seedName: "node-service" } }]);
  });

  it.each([
    "Node_Service",
    "evals/node-service",
    "evals/seeds/node-service/src",
    "../node-service",
    "other/../node-service",
    "evals/seeds/../seeds/node-service",
    "evals/seeds//node-service",
  ])("rejects invalid seed %s", async (value) => {
    const result = await invoke("--seed", value);
    expect(result.calls).toStrictEqual([]);
    expect(result.stderr).toStrictEqual([expect.stringContaining("kebab-case seed name")]);
  });

  it.each([
    [[], "one skill path"],
    [[skill, other], "one skill path"],
    [["--plugin"], "one plugin path"],
    [["--plugin", "plugins/foo", "plugins/bar"], "one plugin path"],
    [["--plugin", "false", "plugins/foo"], "one plugin path"],
    [[skill, "--with-dependents", "yes"], "one skill path"],
    [[skill, "--keep-runtime", "on"], "one skill path"],
    [[skill, "--force", "0"], "one skill path"],
    [["--plugin", "--marketplace", "plugins/foo"], "Use one selection"],
    [["--seed", "node-service", skill], "Use one selection"],
    [["--seed", "node-service", "--plugin", "plugins/foo"], "Use one selection"],
    [["--seed", "node-service", "--marketplace"], "Use one selection"],
    [["--seed", "node-service", "--seed", "other"], "--seed"],
    [["--seed", "node-service", "--with-dependents"], "--with-dependents needs selected skills"],
    [["--plugin", "plugins/foo", "--case", "a"], "--case requires one target skill"],
    [["--marketplace", "--fixture", "custom.yaml"], "--fixture requires one target skill"],
    [["--marketplace", skill, other, "--case", "a"], "--case requires one target skill"],
    [["--seed", "node-service", "--case", "a"], "--case requires one target skill"],
    [["--seed", "node-service", "--fixture", "custom.yaml"], "--fixture requires one target skill"],
    [["--plugin", "plugins/foo", "--force"], "--force applies to single-skill runs"],
    [["--marketplace", "--force"], "--force applies to single-skill runs"],
    [["--marketplace", skill, "--force"], "--force applies to single-skill runs"],
    [["--seed", "node-service", "--force"], "--force applies to single-skill runs"],
    [[skill, "--agent", "gemini"], "--agent"],
    [[skill, "--agent", "claude", "--agent", "both"], "--agent"],
    [[skill, "--verbose"], "--verbose"],
    [[skill, "--fixture"], "--fixture"],
    [[skill, "--fixture="], "--fixture"],
    [[skill, "--case="], "--case"],
    [[skill, "--timeout-ms", "0"], "--timeout-ms"],
    [[skill, "--timeout-ms", "abc"], "--timeout-ms"],
    [[skill, "--timeout-ms", "100ms"], "--timeout-ms"],
    [[skill, "--timeout-ms", "1.5"], "--timeout-ms"],
    [[skill, "--timeout-ms", "9007199254740993"], "--timeout-ms"],
    [[skill, "--concurrency", "0"], "--concurrency"],
    [[skill, "--concurrency", "abc"], "--concurrency"],
    [[skill, "--repeat", "0"], "--repeat"],
    [[skill, "--repeat", "2.5"], "--repeat"],
    [[skill, "--repeat", "1e3"], "--repeat"],
    [[skill, "--concurrency", "0x10"], "--concurrency"],
  ] as const)("rejects %j before starting any eval", async (args, message) => {
    const result = await invoke(...args);
    expect(result).toStrictEqual({
      code: 1,
      calls: [],
      stdout: [],
      stderr: [expect.stringContaining(message)],
    });
  });

  it.each(["-h", "--help"])("shows generated help for %s without a selection", async (flag) => {
    const result = await invoke(flag);
    expect(result.code).toBe(0);
    expect(result.calls).toStrictEqual([]);
    expect(result.stderr).toStrictEqual([]);
    expect(result.stdout[0]).toContain("pnpm eval:trigger:plugin");
    expect(result.stdout[0]).toContain("--case");
    expect(result.stdout[0]).toContain("--with-dependents");
  });
});
