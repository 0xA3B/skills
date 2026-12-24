import { describe, expect, it } from "vitest";

import type { CaseObservations, CliRunResult } from "../../src/trigger-evals/lanes/index.ts";
import {
  buildCaseResult,
  type CaseVerdictOptions,
  dropDependencyLoads,
  shouldStopEarly,
} from "../../src/trigger-evals/verdict.ts";
import { buildCliRunResult } from "./test-utils.ts";

const TARGET = "demo:auto-skill";

function observations(overrides: Partial<CaseObservations> = {}): CaseObservations {
  return {
    signal: "none",
    invokedSkills: [],
    hasActivity: true,
    decisionItemCount: 1,
    ...overrides,
  };
}

function verdictOptions(overrides: Partial<CaseVerdictOptions> = {}): CaseVerdictOptions {
  return {
    testCase: { id: "case-1", expect: "invoke" },
    attempt: 1,
    targetLabel: TARGET,
    stagedSkillLabels: new Set([TARGET]),
    observations: observations(),
    runResult: buildCliRunResult(),
    durationMs: 10,
    ...overrides,
  };
}

function invokedObservations(...invokedSkills: string[]): CaseObservations {
  return observations({ signal: "command-skill-read", invokedSkills });
}

describe("shouldStopEarly", () => {
  it.each<[string, Partial<CaseObservations>, number, boolean]>([
    ["stops on a skill tool use", { signal: "stream-skill-tool-use" }, 5, true],
    ["stops on a skill-file read", { signal: "command-skill-read" }, 5, true],
    [
      "waits for an open trigger decision past the budget",
      { signal: "command-skill-read", decisionOpen: true, decisionItemCount: 9 },
      5,
      false,
    ],
    ["keeps streaming below the decision-item budget", { decisionItemCount: 4 }, 5, false],
    ["stops at the decision-item budget", { decisionItemCount: 5 }, 5, true],
    // A lane can raise the budget when its items include reconnaissance it cannot separate.
    ["keeps streaming below a lane-raised budget", { decisionItemCount: 5 }, 8, false],
    ["stops at a lane-raised budget", { decisionItemCount: 8 }, 8, true],
  ])("%s", (_name, caseObservations, budget, expected) => {
    expect(shouldStopEarly(observations(caseObservations), budget)).toBe(expected);
  });
});

describe("dropDependencyLoads", () => {
  // Recorded 2026-09-24 on gpt-6-sol: "Use Claude Code with sonnet to review these changes" read
  // adversarial-review, which applies using-claude-cli for CLI mechanics, and then read
  // using-claude-cli. Only the first read is a trigger decision.
  const dependencies = new Map<string, ReadonlySet<string>>([
    ["claude-in-codex:adversarial-review", new Set(["claude-in-codex:using-claude-cli"])],
    ["claude-in-codex:using-claude-cli", new Set(["writing:agent-instructions"])],
    ["writing:agent-instructions", new Set()],
  ]);
  const mutual = new Map<string, ReadonlySet<string>>([
    ["a", new Set(["b"])],
    ["b", new Set(["a"])],
  ]);
  const cycle = new Map<string, ReadonlySet<string>>([
    ["a", new Set(["b"])],
    ["b", new Set(["c"])],
    ["c", new Set(["a"])],
  ]);

  it.each<[string, string[], ReadonlyMap<string, ReadonlySet<string>>, string[]]>([
    [
      "drops a skill loaded after the skill that applies it",
      ["claude-in-codex:adversarial-review", "claude-in-codex:using-claude-cli"],
      dependencies,
      ["claude-in-codex:adversarial-review"],
    ],
    [
      // An agent that announced a workflow may read the helper it applies first: recorded
      // 2026-09-24 on gpt-6-sol, where git:create-pr read technical-writing before itself.
      "drops the applied skill regardless of read order",
      ["claude-in-codex:using-claude-cli", "claude-in-codex:adversarial-review"],
      dependencies,
      ["claude-in-codex:adversarial-review"],
    ],
    [
      "follows the chain through a dropped dependency",
      [
        "claude-in-codex:adversarial-review",
        "claude-in-codex:using-claude-cli",
        "writing:agent-instructions",
      ],
      dependencies,
      ["claude-in-codex:adversarial-review"],
    ],
    [
      // The unrelated c keeps the cycle fallback from restoring a and b on its own.
      "keeps both skills when they apply each other",
      ["a", "b", "c"],
      mutual,
      ["a", "b", "c"],
    ],
    ["keeps every skill when none applies another", ["a", "b"], new Map(), ["a", "b"]],
    [
      "keeps every skill when a cycle would otherwise drop them all",
      ["a", "b", "c"],
      cycle,
      ["a", "b", "c"],
    ],
  ])("%s", (_name, detected, skillDependencies, expected) => {
    expect(dropDependencyLoads(detected, skillDependencies)).toStrictEqual(expected);
  });
});

describe("buildCaseResult", () => {
  it("records the loads the dependency rule dropped", () => {
    const result = buildCaseResult(
      verdictOptions({
        observations: invokedObservations("demo:helper-skill", TARGET),
        skillDependencies: new Map([[TARGET, new Set(["demo:helper-skill"])]]),
      }),
    );

    expect(result).toMatchObject({
      invoked: true,
      invokedSkills: [TARGET],
      dependencyLoads: ["demo:helper-skill"],
      passed: true,
    });
    expect(result.wrongSkill).toBeUndefined();
    expect(
      buildCaseResult(verdictOptions({ observations: invokedObservations(TARGET) }))
        .dependencyLoads,
    ).toBeUndefined();
  });

  it("fails an invoke case whose only load was an allowed read, and records the read", () => {
    const result = buildCaseResult(
      verdictOptions({ observations: observations({ allowedReads: ["demo:subject"] }) }),
    );

    expect(result).toMatchObject({
      invoked: false,
      invokedSkills: [],
      allowedReads: ["demo:subject"],
      passed: false,
    });
    expect(result.environmentalFailure).toBeUndefined();
  });

  it("passes an invoke case when only the target fired", () => {
    // No loaded-skills observation, so the isolation check is skipped.
    const result = buildCaseResult(verdictOptions({ observations: invokedObservations(TARGET) }));

    expect(result).toStrictEqual({
      caseId: "case-1",
      attempt: 1,
      expect: "invoke",
      invocationSignal: "command-skill-read",
      invoked: true,
      invokedSkills: [TARGET],
      passed: true,
      durationMs: 10,
      exitCode: 0,
      finalMessagePath: "/tmp/final.txt",
      stdoutPath: "/tmp/stdout.jsonl",
      stderrPath: "/tmp/stderr.log",
    });
  });

  it("passes a skip case even when the CLI reported an error", () => {
    const result = buildCaseResult(
      verdictOptions({
        testCase: { id: "skip-case", expect: "skip" },
        runResult: buildCliRunResult({ exitCode: 1, error: "codex exec exited with code 1." }),
      }),
    );

    expect(result).toMatchObject({
      caseId: "skip-case",
      invoked: false,
      passed: true,
      error: "codex exec exited with code 1.",
    });
  });

  it("fails an invoke case when only a wrong skill fired", () => {
    const result = buildCaseResult(
      verdictOptions({ observations: invokedObservations("demo:sibling-skill") }),
    );

    expect(result).toMatchObject({
      invoked: false,
      wrongSkill: "demo:sibling-skill",
      passed: false,
    });
    expect(result.skipSignal).toBeUndefined();
    expect(result.environmentalFailure).toBeUndefined();
  });

  it("fails an invoke case when the target and a sibling fire together", () => {
    // Simultaneous firing is trigger-contract overlap: the target invocation must not mask the
    // sibling's.
    const result = buildCaseResult(
      verdictOptions({ observations: invokedObservations(TARGET, "demo:sibling-skill") }),
    );

    expect(result).toMatchObject({
      invoked: true,
      wrongSkill: "demo:sibling-skill",
      passed: false,
    });
    expect(result.environmentalFailure).toBeUndefined();
  });

  it("passes a skip case with an informational wrong skill", () => {
    const result = buildCaseResult(
      verdictOptions({
        testCase: { id: "skip-case", expect: "skip" },
        observations: invokedObservations("demo:sibling-skill"),
      }),
    );

    expect(result).toMatchObject({
      invoked: false,
      wrongSkill: "demo:sibling-skill",
      passed: true,
    });
  });

  it("never credits the target from a prefix-named impostor label", () => {
    const result = buildCaseResult(
      verdictOptions({
        observations: observations({
          signal: "stream-skill-tool-use",
          invokedSkills: ["demo:auto-skill-extra"],
        }),
      }),
    );

    expect(result).toMatchObject({
      invoked: false,
      wrongSkill: "demo:auto-skill-extra",
      passed: false,
    });
  });

  // Spec: "Pass iff the target does not fire AND the named alternate is the only skill that
  // fires. Anything else (nothing fires, a different skill fires, both fire) fails."
  describe("routing assertion", () => {
    const ALTERNATE = "demo:sibling-skill";
    const routingCase = {
      id: "existing-feedback",
      expect: "skip" as const,
      invokeInstead: ALTERNATE,
    };

    it("passes when the alternate is the only skill that fires", () => {
      const result = buildCaseResult(
        verdictOptions({ testCase: routingCase, observations: invokedObservations(ALTERNATE) }),
      );

      expect(result).toMatchObject({
        expect: "skip",
        invokeInstead: ALTERNATE,
        invoked: false,
        wrongSkill: ALTERNATE,
        passed: true,
      });
    });

    it.each([
      ["nothing fires", observations()],
      ["a different skill fires", invokedObservations("demo:other-skill")],
      ["the target fires", invokedObservations(TARGET)],
      ["the target and the alternate both fire", invokedObservations(TARGET, ALTERNATE)],
      [
        "the alternate and another skill both fire",
        invokedObservations(ALTERNATE, "demo:other-skill"),
      ],
    ])("fails when %s", (_label, caseObservations) => {
      const result = buildCaseResult(
        verdictOptions({ testCase: routingCase, observations: caseObservations }),
      );

      expect(result.passed).toBe(false);
      expect(result.invokeInstead).toBe(ALTERNATE);
    });

    it("passes when the alternate is detected more than once and nothing else fires", () => {
      const result = buildCaseResult(
        verdictOptions({
          testCase: routingCase,
          observations: invokedObservations(ALTERNATE, ALTERNATE),
        }),
      );

      expect(result.passed).toBe(true);
      expect(result.invokedSkills).toStrictEqual([ALTERNATE]);
    });

    it("fails when the assertion names the target and the target fires", () => {
      const result = buildCaseResult(
        verdictOptions({
          testCase: { ...routingCase, invokeInstead: TARGET },
          observations: invokedObservations(TARGET),
        }),
      );

      expect(result).toMatchObject({ invoked: true, passed: false });
    });

    it("leaves invokeInstead off results of plain cases", () => {
      const result = buildCaseResult(verdictOptions());

      expect(result).not.toHaveProperty("invokeInstead");
    });
  });

  // A compound request chains outcomes that more than one skill owns, such as "commit, push, and
  // open a PR". Either owner may make the trigger decision, so the case lists the others.
  describe("compound case", () => {
    const LISTED = "demo:sibling-skill";
    const compoundCase = {
      id: "commit-and-open-pr",
      expect: "invoke" as const,
      invokeOr: [LISTED],
    };

    it.each([
      ["the target fires alone", invokedObservations(TARGET), true],
      ["a listed skill fires alone", invokedObservations(LISTED), false],
      ["the target and a listed skill both fire", invokedObservations(LISTED, TARGET), true],
    ])("passes when %s", (_label, caseObservations, invoked) => {
      const result = buildCaseResult(
        verdictOptions({ testCase: compoundCase, observations: caseObservations }),
      );

      expect(result).toMatchObject({ invoked, passed: true, invokeOr: [LISTED] });
      expect(result).not.toHaveProperty("wrongSkill");
    });

    it("fails when nothing fires", () => {
      const result = buildCaseResult(verdictOptions({ testCase: compoundCase }));

      expect(result).toMatchObject({ invoked: false, passed: false });
    });

    it.each([
      ["alone", invokedObservations("demo:other-skill")],
      ["beside the target", invokedObservations(TARGET, "demo:other-skill")],
      ["beside a listed skill", invokedObservations(LISTED, "demo:other-skill")],
    ])("fails when an unlisted skill fires %s", (_label, caseObservations) => {
      const result = buildCaseResult(
        verdictOptions({ testCase: compoundCase, observations: caseObservations }),
      );

      expect(result).toMatchObject({ wrongSkill: "demo:other-skill", passed: false });
    });

    it("leaves invokeOr off results of plain cases", () => {
      expect(buildCaseResult(verdictOptions())).not.toHaveProperty("invokeOr");
    });
  });

  it("classifies skip signals from how the run ended", () => {
    const skipCase = { id: "skip-case", expect: "skip" as const };
    const byEnd = (endedBy: "completed" | "stop-when" | "timeout" | "abort") =>
      buildCaseResult(
        verdictOptions({ testCase: skipCase, runResult: buildCliRunResult({ endedBy }) }),
      );

    expect(byEnd("completed")).toMatchObject({ passed: true, skipSignal: "completed" });
    expect(byEnd("stop-when")).toMatchObject({ passed: true, skipSignal: "item-budget" });
    expect(byEnd("timeout")).toMatchObject({ passed: true, skipSignal: "timeout" });
    expect(byEnd("abort").skipSignal).toBeUndefined();
  });

  const noActivity = { hasActivity: false, decisionItemCount: 0 };
  const apiError = "API Error: 500 Internal server error.";

  it.each<[string, "invoke" | "skip", Partial<CaseObservations>, Partial<CliRunResult>, string]>([
    [
      "reports sandbox_apply refusal instead of a skip",
      "skip",
      noActivity,
      { exitCode: 1, stderr: "sandbox-exec: sandbox_apply: Operation not permitted" },
      // The no-output message would quote the same stderr line, so match past it.
      "sandbox_apply: Operation not permitted — case subprocesses could not apply their OS sandbox",
    ],
    [
      "reports a run that produced no agent output, quoting its stderr",
      "skip",
      noActivity,
      { exitCode: 1, stderr: "codex: unable to authenticate" },
      "no agent output, so the case cannot be classified as a skip. stderr: codex: unable to authenticate",
    ],
    [
      // The API-error transcript from #168: the error arrives as an assistant text event plus an
      // is_error result, so activity and decision counts look like a normal run.
      "reports a runtime error on a skip case with no invocation",
      "skip",
      { errorSignal: apiError },
      { exitCode: 1, error: "claude -p exited with code 1." },
      apiError,
    ],
    [
      "marks an invoke case as environmental, not a trigger miss, on a runtime error",
      "invoke",
      { errorSignal: apiError },
      { exitCode: 1, error: "claude -p exited with code 1." },
      apiError,
    ],
    [
      "quotes the runtime error over the no-output message when a run had no activity",
      "skip",
      { ...noActivity, errorSignal: "stream disconnected" },
      { exitCode: 1, error: "codex exec exited with code 1." },
      "error: stream disconnected",
    ],
  ])("environmental failure: %s", (_name, expectation, caseObservations, runResult, message) => {
    const result = buildCaseResult(
      verdictOptions({
        testCase: { id: "case-1", expect: expectation },
        observations: observations(caseObservations),
        runResult: buildCliRunResult(runResult),
      }),
    );

    expect(result.passed).toBe(false);
    expect(result.environmentalFailure).toContain(message);
  });

  it("keeps an observed invocation over a later runtime error", () => {
    const result = buildCaseResult(
      verdictOptions({
        observations: { ...invokedObservations(TARGET), errorSignal: "stream aborted" },
        runResult: buildCliRunResult({ exitCode: 1, error: "claude -p exited with code 1." }),
      }),
    );

    expect(result.passed).toBe(true);
    expect(result.environmentalFailure).toBeUndefined();
  });

  it.each([
    ["stop-when", "item-budget"],
    ["timeout", "timeout"],
    ["abort", undefined],
  ] as const)(
    "ignores a runtime error the runner itself caused by ending the run (%s)",
    (endedBy, skipSignal) => {
      // Claude Code 2.1.x (recorded 2026-08) answers the runner's SIGTERM with an is_error result
      // whose terminal_reason is aborted_tools or aborted_streaming, so a runner-caused ending
      // must not read as an environmental failure.
      const result = buildCaseResult(
        verdictOptions({
          testCase: { id: "skip-case", expect: "skip" },
          observations: observations({ errorSignal: "Request was aborted." }),
          runResult: buildCliRunResult({ endedBy }),
        }),
      );

      expect(result.environmentalFailure).toBeUndefined();
      expect(result.skipSignal).toBe(skipSignal);
    },
  );

  it.each(["stop-when", "abort"] as const)(
    "trusts a run ended by %s without agent activity",
    (endedBy) => {
      const result = buildCaseResult(
        verdictOptions({
          testCase: { id: "skip-case", expect: "skip" },
          observations: observations(noActivity),
          runResult: buildCliRunResult({ endedBy }),
        }),
      );

      expect(result.passed).toBe(true);
      expect(result.environmentalFailure).toBeUndefined();
    },
  );

  // Bundled skills Claude Code loads despite disableBundledSkills: doctor (observed on 2.1.210),
  // plugin-authoring (observed on 2.1.286), and design (observed on 2.1.334).
  it.each(["design", "doctor", "plugin-authoring"])(
    "accepts staged skills and the exempt bundled skill %s in the loaded-skills observation",
    (bundledSkill) => {
      const result = buildCaseResult(
        verdictOptions({
          stagedSkillLabels: new Set([TARGET, "demo:manual-skill"]),
          observations: {
            ...invokedObservations(TARGET),
            loadedSkills: [TARGET, "demo:manual-skill", bundledSkill],
          },
        }),
      );

      expect(result.passed).toBe(true);
      expect(result.environmentalFailure).toBeUndefined();
    },
  );

  it("fails environmentally when unstaged skills leak in, even on a matched invoke", () => {
    // The leak poisons the case in both directions, so it overrides a matched expectation.
    const result = buildCaseResult(
      verdictOptions({
        observations: {
          ...invokedObservations(TARGET),
          loadedSkills: [TARGET, "code-review", "doctor"],
        },
      }),
    );

    expect(result.invoked).toBe(true);
    expect(result.passed).toBe(false);
    expect(result.environmentalFailure).toContain("code-review");
    expect(result.environmentalFailure).toContain("disableBundledSkills");
  });

  // An unclassified access may or may not have loaded a skill, so neither a pass nor a fail can be
  // trusted: it fails a matched skip and a matched invoke alike, quoting the command.
  it.each<[string, CaseObservations, "invoke" | "skip"]>([
    ["a matched skip", observations(), "skip"],
    ["a matched invoke", invokedObservations(TARGET), "invoke"],
  ])(
    "fails environmentally on unclassified skill-file access over %s",
    (_label, observed, expect_) => {
      const command = "awk 'NR < 50' /cache/demo/1.0.0/skills/auto-skill/SKILL.md";
      const result = buildCaseResult(
        verdictOptions({
          testCase: { id: "case", expect: expect_ },
          observations: { ...observed, unclassifiedSkillAccess: command },
        }),
      );

      expect(result.passed).toBe(false);
      expect(result.environmentalFailure).toContain(command);
    },
  );

  // Without this check, a skip case passes when the run dies after an applied helper loads and
  // before the target does.
  it.each(["invoke", "skip"] as const)(
    "reports an %s case whose run ended inside the trigger decision",
    (expect_) => {
      const result = buildCaseResult(
        verdictOptions({
          testCase: { id: "case", expect: expect_ },
          observations: observations({
            signal: "command-skill-read",
            invokedSkills: ["demo:helper"],
            decisionOpen: true,
          }),
          runResult: buildCliRunResult({ endedBy: "timeout" }),
        }),
      );

      expect(result.passed).toBe(false);
      expect(result.environmentalFailure).toContain("trigger decision");
    },
  );
});
