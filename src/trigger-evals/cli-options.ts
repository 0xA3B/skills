import { Effect, Option } from "effect";
import { Argument, CliError, Command, Flag } from "effect/cli";

import { commandRunner, type CliIO } from "../cli.ts";
import { parseSeedArgument } from "./fixtures/index.ts";
import { DEFAULT_EVAL_EFFORT, DEFAULT_EVAL_MODELS } from "./lanes/index.ts";
import type { SelectionRunOptions, TriggerEvalSelection } from "./selection/index.ts";

function toggle(name: string, description: string) {
  // Only accept attached values. Consuming the path in --marketplace 1 would run every skill.
  return Flag.Boolean(name).pipe(
    Flag.withOptionalValue("true"),
    Flag.withDescription(description),
    Flag.withDefault(false),
  );
}

function text(name: string, description: string) {
  return Flag.String(name).pipe(
    Flag.withDescription(description),
    Flag.filter(
      (value) => value.length > 0,
      () => "a nonempty value",
    ),
  );
}

function positiveInteger(name: string, description: string) {
  // A count can start real agent runs. Reject exponent notation such as --repeat 1e3.
  return Flag.String(name).pipe(
    Flag.withDescription(description),
    Flag.withMetavar("integer"),
    Flag.filter(
      (value) => /^[1-9]\d*$/u.test(value) && Number.isSafeInteger(Number(value)),
      () => "a positive integer",
    ),
    Flag.map(Number),
    Flag.withDefault(undefined),
  );
}

const inputs = {
  paths: Argument.String("path").pipe(
    Argument.withDescription(
      "A plugin skill or repo-local skill path, or a plugin path with --plugin.",
    ),
    Argument.variadic(),
  ),
  agent: Flag.Literals("agent", ["codex", "claude", "both"]).pipe(
    Flag.withDescription("Agent runtime to evaluate. Defaults to codex."),
    Flag.withDefault("codex"),
  ),
  plugin: toggle("plugin", "Run every trigger eval in the given plugin."),
  marketplace: toggle(
    "marketplace",
    "Run the agent's marketplace catalog, optionally limited to the listed skills.",
  ),
  seed: Flag.String("seed").pipe(
    Flag.withDescription(
      "Run every case using this workspace seed. Pass its name or evals/seeds/<name>.",
    ),
    Flag.filterMap(
      (value) => Option.fromUndefinedOr(parseSeedArgument(value)),
      () => "a kebab-case seed name or evals/seeds/<name>",
    ),
    Flag.withDefault(undefined),
  ),
  fixturePath: text("fixture", "Override evals/triggers.yaml for one skill.").pipe(
    Flag.withDefault(undefined),
  ),
  caseIds: text("case", "Select a case by ID for one skill. Repeat to select several cases.").pipe(
    Flag.atLeast(0),
  ),
  model: text(
    "model",
    `Model override. Defaults to ${DEFAULT_EVAL_MODELS.codex} for Codex and ${DEFAULT_EVAL_MODELS.claude} for Claude.`,
  ).pipe(Flag.withDefault(undefined)),
  effort: text("effort", `Reasoning effort. Defaults to ${DEFAULT_EVAL_EFFORT}.`).pipe(
    Flag.withDefault(undefined),
  ),
  timeoutMs: positiveInteger(
    "timeout-ms",
    "Timeout per attempt in milliseconds. Defaults to 60000.",
  ),
  concurrency: positiveInteger("concurrency", "Cases to run in parallel. Defaults to 3."),
  repeat: positiveInteger("repeat", "Attempts per case. Every attempt must pass. Defaults to 1."),
  sourceCodexHome: text(
    "codex-home",
    "Source Codex home for credentials and config. Defaults to ~/.codex.",
  ).pipe(Flag.withDefault(undefined)),
  claudeConfigDir: text("claude-config-dir", "Override CLAUDE_CONFIG_DIR for Claude runs.").pipe(
    Flag.withDefault(undefined),
  ),
  withDependents: toggle(
    "with-dependents",
    "Also run dependent cases in other fixtures that name a selected skill.",
  ),
  keepRuntime: toggle(
    "keep-runtime",
    "Keep staged workspaces and temporary homes after removing copied credentials.",
  ),
  force: toggle("force", "Run a single skill even when implicit invocation is disabled."),
};

type Input = Command.Command.Config.Infer<typeof inputs>;

function invalid(message: string) {
  return Effect.fail(new CliError.ValidationError({ message }));
}

function validateSelection({
  paths,
  plugin,
  marketplace,
  seed,
  fixturePath,
  caseIds,
  force,
  withDependents,
}: Input) {
  if (
    (plugin && marketplace) ||
    (seed !== undefined && (plugin || marketplace || paths.length > 0))
  ) {
    return invalid("Use one selection: a skill path, --plugin, --marketplace, or --seed.");
  }
  if (!marketplace && seed === undefined && paths.length !== 1) {
    return invalid(
      plugin
        ? "--plugin requires exactly one plugin path."
        : "Pass exactly one skill path or select --plugin, --marketplace, or --seed.",
    );
  }
  if (plugin || paths.length !== 1) {
    if (fixturePath !== undefined) return invalid("--fixture requires one target skill.");
    if (caseIds.length > 0) return invalid("--case requires one target skill.");
  }
  if (force && (plugin || marketplace || seed !== undefined)) {
    return invalid("--force applies to single-skill runs, not --plugin, --marketplace, or --seed.");
  }
  if (seed !== undefined && withDependents) {
    return invalid("--with-dependents needs selected skills; a --seed selection has none.");
  }
  return Effect.void;
}

const command = Command.make("pnpm eval:trigger", inputs).pipe(
  Command.withDescription(
    "Check implicit invocation against trigger fixtures in the agent's deployment context.",
  ),
  Command.withExamples([
    { command: "pnpm eval:trigger -- plugins/<plugin>/skills/<skill> --agent both" },
    { command: "pnpm eval:trigger -- .agents/skills/<skill> --case <id>" },
    { command: "pnpm eval:trigger:plugin -- plugins/<plugin>" },
    { command: "pnpm eval:trigger:marketplace -- [skill-path ...]" },
    { command: "pnpm eval:trigger -- --seed <name>" },
  ]),
  Command.validate(validateSelection),
);

function selection({ paths, seed, marketplace, plugin }: Input): TriggerEvalSelection {
  if (seed !== undefined) return { mode: "seed", seedName: seed };
  if (marketplace) return { mode: "marketplace", skillPaths: [...paths] };
  // validateSelection requires exactly one path for both remaining modes.
  return plugin
    ? { mode: "plugin", pluginPath: paths[0]! }
    : { mode: "skill", skillPath: paths[0]! };
}

export type TriggerEvalCliOptions = Pick<
  SelectionRunOptions,
  "agents" | "selection" | "withDependents" | "evalOptions"
>;

export function makeTriggerRunner<R>(
  execute: (options: TriggerEvalCliOptions, io: CliIO) => Effect.Effect<number, never, R>,
) {
  return commandRunner(command, (input, io) => {
    const {
      agent,
      fixturePath,
      caseIds,
      model,
      effort,
      timeoutMs,
      concurrency,
      repeat,
      sourceCodexHome,
      claudeConfigDir,
      force,
      keepRuntime,
      withDependents,
    } = input;
    return execute(
      {
        agents: agent === "both" ? ["codex", "claude"] : [agent],
        selection: selection(input),
        withDependents,
        evalOptions: {
          force,
          keepRuntime,
          ...(fixturePath !== undefined && { fixturePath }),
          ...(caseIds.length > 0 && { caseIds: [...caseIds] }),
          ...(model !== undefined && { model }),
          ...(effort !== undefined && { effort }),
          ...(timeoutMs !== undefined && { timeoutMs }),
          ...(concurrency !== undefined && { concurrency }),
          ...(repeat !== undefined && { repeat }),
          ...(sourceCodexHome !== undefined && { sourceCodexHome }),
          ...(claudeConfigDir !== undefined && { claudeConfigDir }),
        },
      },
      io,
    );
  });
}
