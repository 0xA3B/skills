import crypto from "node:crypto";
import path from "node:path";

import { Cause, Clock, Data, Effect, Exit, FileSystem } from "effect";

import { causeMessage } from "../error-message.ts";
import {
  listRepoLocalSkills,
  readAllowImplicitInvocation,
  resolveSkill,
  formatSkillLabel,
  type Agent,
  type Skill,
} from "../skills/index.ts";
import type { Checkout } from "./checkout.ts";
import { caseAttemptKey, loadTriggerFixture } from "./fixtures/index.ts";
import {
  type AgentLane,
  createLane,
  DEFAULT_EVAL_EFFORT,
  DEFAULT_EVAL_MODELS,
} from "./lanes/index.ts";
import { listMarketplacePlugins } from "./marketplace.ts";
import { createRuntimeResources } from "./runtime.ts";
import { buildCaseResult, shouldStopEarly, type TriggerCaseResult } from "./verdict.ts";

export type TriggerEvalResult = {
  runDir: string;
  reportPath: string;
  target: Skill;
  agent: Agent;
  // The checkout that supplied the staged skills, when the caller read it.
  checkout?: Checkout;
  // The requested model and effort.
  model: string;
  effort: string;
  // The agent CLI version and the model the requested one resolved to, as the lane reported them:
  // for the whole run, or from the first attempt that reported them. Each attempt's own values
  // stay on its result.
  agentVersion?: string;
  resolvedModel?: string;
  durationMs: number;
  results: TriggerCaseResult[];
  skippedReason?: string;
  // Runtime directories the run could not remove, one message each. Reported, never fatal.
  cleanupFailures?: string[];
};

export type RunTriggerEvalOptions = {
  repoRoot?: string;
  skillPath: string;
  agent?: Agent;
  fixturePath?: string;
  caseIds?: string[];
  model?: string;
  effort?: string;
  force?: boolean;
  timeoutMs?: number;
  concurrency?: number;
  // Attempts per case; a case passes only when every attempt passes. Defaults to 1.
  repeat?: number;
  // Retain staged workspaces and Codex homes after the run for debugging.
  keepRuntime?: boolean;
  sourceCodexHome?: string;
  claudeConfigDir?: string;
  // Copied into the report so it names the code the run measured. The CLI reads it once, before
  // any case of the invocation runs, and prints it once; a tree edited during a long selection
  // is not re-read for later skills.
  checkout?: Checkout;
  abortSignal?: AbortSignal;
  // Lane override for the agent seam; defaults to the agent's real lane. Primarily an
  // orchestration test seam.
  lane?: AgentLane;
};

const DEFAULT_TIMEOUT_MS = 60_000;
const DEFAULT_CONCURRENCY = 3;
const DEFAULT_REPEAT = 1;

class EvalOptionError extends Data.TaggedError("EvalOptionError")<{ message: string }> {}

export class EvalCleanupError extends Data.TaggedError("EvalCleanupError")<{
  message: string;
  cause: Cause.Cause<unknown>;
  cleanupFailures: readonly string[];
}> {}

// A run owns the staged deployment. Each attempt closes its scope before returning its result.
// The durable report is written after all cleanup so it includes any leftover directories.
export const runTriggerEval = Effect.fn("runTriggerEval")(function* (
  options: RunTriggerEvalOptions,
) {
  const runStartedAt = yield* Clock.currentTimeMillis;
  const repeat = yield* positiveInteger(options.repeat ?? DEFAULT_REPEAT, "repeat");
  const repoRoot = path.resolve(options.repoRoot ?? process.cwd());
  const agent: Agent = options.agent ?? "codex";
  const target = yield* resolveSkill(repoRoot, options.skillPath);
  const model = options.model ?? DEFAULT_EVAL_MODELS[agent];
  const effort = options.effort ?? DEFAULT_EVAL_EFFORT;
  const runIdentity = {
    target,
    agent,
    ...(options.checkout === undefined ? {} : { checkout: options.checkout }),
    model,
    effort,
  };
  const allowImplicitInvocation = yield* readAllowImplicitInvocation(target, agent);

  if (!allowImplicitInvocation && options.force !== true) {
    const runDir = yield* createRunDir(repoRoot, target.skillName, agent);
    const manualOnlySource =
      agent === "claude"
        ? '"disable-model-invocation: true" in SKILL.md frontmatter'
        : "policy.allow_implicit_invocation: false in agents/openai.yaml";
    const skippedReason = `${formatSkillLabel(target)} is manual-only (${manualOnlySource}). Trigger optimization is intended for implicitly invokable skills.`;
    const reportPath = path.join(runDir, "report.json");
    const result = {
      runDir,
      reportPath,
      ...runIdentity,
      durationMs: (yield* Clock.currentTimeMillis) - runStartedAt,
      results: [],
      skippedReason,
    };
    return yield* writeReport(result);
  }

  const fixtureOptions = options.caseIds === undefined ? {} : { caseIds: options.caseIds };
  const fixture = yield* loadTriggerFixture(
    options.fixturePath ?? target.fixturePath,
    fixtureOptions,
  );
  const runDir = yield* createRunDir(repoRoot, target.skillName, agent);
  const lane =
    options.lane ??
    createLane(agent, {
      ...(options.sourceCodexHome === undefined
        ? {}
        : { sourceCodexHome: options.sourceCodexHome }),
      ...(options.claudeConfigDir === undefined
        ? {}
        : { claudeConfigDir: options.claudeConfigDir }),
    });
  // Staging is the target's deployment context: every catalog plugin, plus this checkout's other
  // repo-local skills when the target is repo-local.
  const extraRepoLocalSkills =
    target.kind === "repo-local"
      ? (yield* listRepoLocalSkills(repoRoot)).filter(
          (skill) => skill.skillName !== target.skillName,
        )
      : [];
  const runtime = createRuntimeResources({ keep: options.keepRuntime === true });
  const targetLabel = formatSkillLabel(target);
  const attempts = fixture.cases.flatMap((testCase) =>
    Array.from({ length: repeat }, (_, index) => ({ testCase, attempt: index + 1 })),
  );
  const concurrency = yield* positiveInteger(
    options.concurrency ?? DEFAULT_CONCURRENCY,
    "concurrency",
  );

  const run = Effect.gen(function* () {
    const prepared = yield* lane.prepareRun({
      runDir,
      target,
      model,
      effort,
      runtime,
      extraPlugins: yield* listMarketplacePlugins(repoRoot, agent),
      ...(extraRepoLocalSkills.length > 0 ? { extraRepoLocalSkills } : {}),
    });
    // An explicit --fixture overrides the committed fixture staged with the target.
    const skillDependencies = new Map(prepared.skillDependencies).set(
      targetLabel,
      new Set(fixture.applies),
    );
    const execute = Effect.fn("executeAttempt")(function* ({
      testCase,
      attempt,
    }: (typeof attempts)[number]) {
      const laneCase = yield* prepared.prepareCase(testCase, attempt);
      const startedAt = yield* Clock.currentTimeMillis;
      const runResult = yield* laneCase.execute({
        caseDir: path.join(runDir, "cases", caseAttemptKey(testCase.id, attempt)),
        timeoutMs: options.timeoutMs ?? DEFAULT_TIMEOUT_MS,
        stopWhen: (observations) => shouldStopEarly(observations, prepared.skipDecisionItemBudget),
        ...(options.abortSignal === undefined ? {} : { abortSignal: options.abortSignal }),
      });
      return buildCaseResult({
        testCase,
        attempt,
        targetLabel,
        stagedSkillLabels: prepared.stagedSkillLabels,
        skillDependencies,
        observations: runResult.observations,
        runResult,
        durationMs: (yield* Clock.currentTimeMillis) - startedAt,
      });
    }, Effect.scoped);
    const results = yield* runAttempts(attempts, concurrency, options.abortSignal, execute);
    return { results, agentVersion: prepared.agentVersion };
  });

  const completed = yield* Effect.scoped(run).pipe(
    Effect.catchCauseIf(
      () => runtime.cleanupFailures.length > 0,
      (cause) =>
        Effect.fail(
          new EvalCleanupError({
            message: causeMessage(cause),
            cause,
            cleanupFailures: runtime.cleanupFailures,
          }),
        ),
    ),
  );
  const agentVersion =
    completed.agentVersion ??
    completed.results.find((r) => r.agentVersion !== undefined)?.agentVersion;
  const resolvedModel = completed.results.find((r) => r.resolvedModel !== undefined)?.resolvedModel;
  return yield* writeReport({
    runDir,
    reportPath: path.join(runDir, "report.json"),
    ...runIdentity,
    ...(agentVersion === undefined ? {} : { agentVersion }),
    ...(resolvedModel === undefined ? {} : { resolvedModel }),
    durationMs: (yield* Clock.currentTimeMillis) - runStartedAt,
    results: completed.results,
    ...(runtime.cleanupFailures.length === 0
      ? {}
      : { cleanupFailures: [...runtime.cleanupFailures] }),
  });
});

// Capture failures inside forEach so active attempts can finish writing artifacts
// (docs/adr/0010-effect-owns-command-execution.md).
function runAttempts<T, E, R>(
  attempts: T[],
  concurrency: number,
  signal: AbortSignal | undefined,
  execute: (attempt: T) => Effect.Effect<TriggerCaseResult, E, R>,
) {
  return Effect.gen(function* () {
    let failures: Cause.Cause<E> = Cause.empty;
    const results = yield* Effect.forEach(
      attempts,
      (attempt) =>
        Effect.gen(function* () {
          if (failures.reasons.length > 0 || signal?.aborted) return;
          const exit = yield* Effect.exit(execute(attempt));
          if (Exit.isSuccess(exit)) return exit.value;
          failures = Cause.combine(failures, exit.cause);
          return undefined;
        }),
      { concurrency },
    );
    if (failures.reasons.length > 0) return yield* Effect.failCause(failures);
    return results.filter((result) => result !== undefined);
  });
}

function positiveInteger(value: number, optionName: string) {
  return Number.isSafeInteger(value) && value > 0
    ? Effect.succeed(value)
    : Effect.fail(new EvalOptionError({ message: `${optionName} must be a positive integer.` }));
}

const writeReport = Effect.fn("writeReport")(function* (result: TriggerEvalResult) {
  const fs = yield* FileSystem.FileSystem;
  yield* fs.writeFileString(result.reportPath, JSON.stringify(result, null, 2));
  return result;
});

const createRunDir = Effect.fn("createRunDir")(function* (
  repoRoot: string,
  skillName: string,
  agent: Agent,
) {
  const fs = yield* FileSystem.FileSystem;
  const timestamp = new Date(yield* Clock.currentTimeMillis)
    .toISOString()
    .replaceAll(":", "-")
    .replace(/\.\d{3}Z$/, "Z");
  const suffix = crypto.randomUUID().slice(0, 8);
  const runDir = path.join(
    repoRoot,
    ".local",
    "skill-evals",
    "trigger",
    `${timestamp}-${sanitize(skillName)}-${agent}-${suffix}`,
  );
  yield* fs.makeDirectory(runDir, { recursive: true });
  return runDir;
});

function sanitize(value: string): string {
  return value.replace(/[^A-Za-z0-9]+/g, "_").replace(/^_+|_+$/g, "");
}
