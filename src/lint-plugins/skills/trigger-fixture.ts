import path from "node:path";

import { Effect, Result } from "effect";

import { readText } from "../../read-text.ts";
import {
  parseSkillLabel,
  readSkillFileAllowImplicitInvocation,
  resolveSkill,
  resolveSkillLabel,
  type Skill,
  formatSkillLabel,
  triggerFixturePath,
} from "../../skills/index.ts";
import {
  type FixturePath,
  listCaseAlternates,
  parseTriggerFixture,
  type TriggerFixture,
} from "../../trigger-evals/fixtures/index.ts";
import { error, type ValidationContext } from "../diagnostics.ts";
import { isDirectory, pathExists } from "../files.ts";
import { jsonPointer } from "../paths.ts";
import type { FindMissingPluginTargets } from "../repository.ts";
import { evalLaneTargets, type PluginTargets } from "../targets.ts";

// The two skill layouts a fixture can live in. Skills named by invoke-instead or invoke-or are
// resolved against the same layouts, so a plugin fixture names <plugin>:<skill> and a repo-local
// fixture names a bare skill name.
type FixtureKind = Skill["kind"];

// Lints evals/triggers.yaml when a skill ships one: every loader finding becomes a
// trigger-fixture/schema diagnostic, and a fixture that parses cleanly is cross-checked against
// the skills and seeds it names. Skills without a fixture are not linted here.
export const validateTriggerFixture = Effect.fn("validateTriggerFixture")(function* (
  context: ValidationContext,
  skillPath: string,
  skillContent: string,
  targets: PluginTargets,
  missingTargets: FindMissingPluginTargets,
) {
  const fixturePath = triggerFixturePath(skillPath);
  if (!(yield* pathExists(fixturePath))) {
    return;
  }

  const content = yield* readText(fixturePath);
  const { fixture, findings } = parseTriggerFixture(content);
  for (const finding of findings) {
    error(
      context,
      "trigger-fixture/schema",
      fixturePath,
      finding.message,
      toJsonPointer(finding.path),
    );
  }
  if (fixture === undefined) {
    return;
  }

  // Standalone skills outside the repository layouts still get schema and seed checks.
  const ownTarget = yield* resolveSkill(context.repoRoot, skillPath).pipe(
    Effect.orElseSucceed(() => undefined),
  );
  if (ownTarget !== undefined) {
    const ownLabel = formatSkillLabel(ownTarget);
    for (const [index, testCase] of fixture.cases.entries()) {
      // A compound case's listed skills get the alternate checks: each must be able to make the
      // trigger decision wherever the fixture runs.
      for (const alternate of listCaseAlternates(testCase)) {
        yield* validateAlternate(
          context,
          {
            fixturePath,
            kind: ownTarget.kind,
            targets,
            ownLabel,
            ...alternate,
            path: ["cases", index, ...alternate.path],
          },
          missingTargets,
        );
      }
    }
    for (const [index, testCase] of fixture.cases.entries()) {
      for (const [labelIndex, label] of (testCase.allowRead ?? []).entries()) {
        yield* validateLoadableSkill(context, {
          fixturePath,
          ownTarget,
          key: "allow-read",
          label,
          pointer: toJsonPointer(["cases", index, "allow-read", labelIndex]),
          selfReason: "whose load every case must see",
          manualOnlyReason: "so its read never counts as an invocation",
        });
      }
    }
    for (const [index, label] of fixture.applies.entries()) {
      yield* validateApplied(
        context,
        { fixturePath, ownTarget, skillContent, targets, label, index },
        missingTargets,
      );
    }
  }

  yield* validateSeeds(context, fixturePath, fixture);
});

type AppliedCheck = {
  fixturePath: string;
  ownTarget: Skill;
  skillContent: string;
  targets: PluginTargets;
  label: string;
  index: number;
};

type LoadableSkillCheck = {
  fixturePath: string;
  ownTarget: Skill;
  key: "applies" | "allow-read";
  label: string;
  pointer: string | undefined;
  selfReason?: string;
  manualOnlyReason: string;
};

// Whether the label names another skill that an agent can load beside the fixture's skill. A
// plugin skill never runs beside repo-local skills, so a plugin fixture names plugin skills only;
// a repo-local skill runs beside the marketplace plugins, so a repo-local fixture may name either
// kind.
const validateLoadableSkill = Effect.fn("validateLoadableSkill")(function* (
  context: ValidationContext,
  check: LoadableSkillCheck,
) {
  const { fixturePath, ownTarget, key, label, pointer } = check;
  const report = (rule: string, message: string) => {
    error(
      context,
      `trigger-fixture/${key}-${rule}`,
      fixturePath,
      `${key} names "${label}", ${message}`,
      pointer,
    );
    return false;
  };
  if (ownTarget.kind === "plugin" && parseSkillLabel(label).pluginName === undefined) {
    return report("kind", "but a plugin fixture must name a plugin skill as <plugin>:<skill>.");
  }
  if (label === formatSkillLabel(ownTarget)) {
    const reason = check.selfReason === undefined ? "" : `, ${check.selfReason}`;
    return report("self", `the fixture's own skill${reason}.`);
  }

  const { skillPath, skillFilePath } = resolveSkillLabel(context.repoRoot, label);
  if (!(yield* pathExists(skillFilePath))) {
    return report(
      "missing",
      `but ${toPosix(path.relative(context.repoRoot, skillPath))} has no SKILL.md.`,
    );
  }
  // An unparsable frontmatter is that skill's own parse/yaml diagnostic, so the manual-only check
  // is skipped rather than aborting.
  const implicitlyInvokable = yield* readSkillFileAllowImplicitInvocation(skillFilePath).pipe(
    Effect.orElseSucceed(() => true),
  );
  return implicitlyInvokable
    ? true
    : report("manual-only", `which is manual-only, ${check.manualOnlyReason}.`);
});

// An applied skill is loaded inside the fixture's skill's workflow, so the trigger verdict drops
// its load as a dependency load. Only a model-invocable skill can be loaded that way, and only a
// body that names the skill can tell the agent to apply it.
const validateApplied = Effect.fn("validateApplied")(function* (
  context: ValidationContext,
  check: AppliedCheck,
  missingTargets: FindMissingPluginTargets,
) {
  const { fixturePath, ownTarget, skillContent, targets, label, index } = check;
  const pointer = toJsonPointer(["applies", index]);
  const report = (ruleId: string, message: string) =>
    error(context, ruleId, fixturePath, `applies names "${label}", ${message}`, pointer);
  const loadable = yield* validateLoadableSkill(context, {
    fixturePath,
    ownTarget,
    key: "applies",
    label,
    pointer,
    manualOnlyReason: "so no agent can load it inside a workflow",
  });
  if (!loadable) {
    return;
  }

  const { pluginName, skillName } = parseSkillLabel(label);
  // A body names a skill by its label, in Codex prompt form as $label, or, within one plugin or
  // among repo-local skills, by its bare name.
  const sameScope = pluginName === (ownTarget.kind === "plugin" ? ownTarget.pluginName : undefined);
  const named =
    skillContent.includes(`\`${label}\``) ||
    new RegExp(String.raw`\$${escapeRegExp(label)}(?![\w:-])`).test(skillContent) ||
    (sameScope && skillContent.includes(`\`${skillName}\``));
  if (!named) {
    const forms = [`\`${label}\``, `\`$${label}\``, ...(sameScope ? [`\`${skillName}\``] : [])];
    const listed = `${forms.slice(0, -1).join(", ")}${forms.length > 2 ? "," : ""} or ${forms.at(-1)}`;
    report("trigger-fixture/applies-unnamed", `but SKILL.md never names it as ${listed}.`);
  }
  if (pluginName === undefined) {
    return;
  }
  // The applying skill's workflow runs on every target its own plugin ships on, so the applied
  // skill's plugin must ship on each of them or the workflow cannot load it there.
  for (const target of missingTargets(pluginName, targets)) {
    report(
      "trigger-fixture/applies-target",
      `but plugin "${pluginName}" does not ship on ${target}, where this skill's workflow also runs.`,
    );
  }
});

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, String.raw`\$&`);
}

type AlternateCheck = {
  fixturePath: string;
  kind: FixtureKind;
  targets: PluginTargets;
  ownLabel: string;
  key: "invoke-instead" | "invoke-or";
  label: string;
  path: FixturePath;
};

const validateAlternate = Effect.fn("validateAlternate")(function* (
  context: ValidationContext,
  check: AlternateCheck,
  missingTargets: FindMissingPluginTargets,
) {
  const { fixturePath, kind, targets, ownLabel, key, label } = check;
  const pointer = toJsonPointer(check.path);
  const { pluginName } = parseSkillLabel(label);
  if (kind === "plugin" && pluginName === undefined) {
    error(
      context,
      "trigger-fixture/alternate-kind",
      fixturePath,
      `${key} names "${label}", but a plugin fixture must name a plugin skill as <plugin>:<skill>.`,
      pointer,
    );
    return;
  }
  if (kind === "repo-local" && pluginName !== undefined) {
    error(
      context,
      "trigger-fixture/alternate-kind",
      fixturePath,
      `${key} names "${label}", but a repo-local fixture must name a repo-local skill by its bare name.`,
      pointer,
    );
    return;
  }

  // The fixture's own skill can never be its alternate: the assertion needs the target silent
  // and the alternate firing at once. Listing it on a compound case adds nothing.
  if (label === ownLabel) {
    const reason =
      key === "invoke-instead"
        ? "which can never fire on a skip case."
        : "which every invoke case already accepts.";
    error(
      context,
      "trigger-fixture/alternate-self",
      fixturePath,
      `${key} names "${label}", the fixture's own skill, ${reason}`,
      pointer,
    );
    return;
  }

  const { skillPath, skillFilePath } = resolveSkillLabel(context.repoRoot, label);
  if (!(yield* pathExists(skillFilePath))) {
    error(
      context,
      "trigger-fixture/alternate-missing",
      fixturePath,
      `${key} names "${label}", but ${toPosix(path.relative(context.repoRoot, skillPath))} has no SKILL.md.`,
      pointer,
    );
    return;
  }

  // An unparsable alternate frontmatter is that skill's own parse/yaml diagnostic (every plugin
  // and repo-local skill is linted), so the manual-only check is skipped rather than aborting.
  const invocation = yield* Effect.result(readSkillFileAllowImplicitInvocation(skillFilePath));
  if (Result.isFailure(invocation)) {
    return;
  }
  if (!invocation.success) {
    error(
      context,
      "trigger-fixture/alternate-manual-only",
      fixturePath,
      `${key} names "${label}", which is manual-only and can never be an implicit route.`,
      pointer,
    );
  }

  if (pluginName === undefined) {
    return;
  }
  // A routing assertion or compound case runs only on targets that have an eval lane, so the
  // alternate's plugin must ship on each of those eval lanes (unlike applies, which checks every
  // shipped plugin target because an applied skill is a runtime workflow dependency).
  for (const target of missingTargets(pluginName, evalLaneTargets(targets))) {
    error(
      context,
      "trigger-fixture/alternate-target",
      fixturePath,
      `${key} names "${label}", but plugin "${pluginName}" does not ship on ${target}, where this fixture also runs.`,
      pointer,
    );
  }
});

// A case that inherited the fixture-level default holds that same object, so a missing default
// seed is reported once at the default and a case's own seed at the case.
const validateSeeds = Effect.fn("validateSeeds")(function* (
  context: ValidationContext,
  fixturePath: string,
  fixture: TriggerFixture,
) {
  const checks: Array<{ seed: string; pointer: string | undefined }> = [];
  if (fixture.workspace !== undefined) {
    checks.push({ seed: fixture.workspace.seed, pointer: toJsonPointer(["workspace", "seed"]) });
  }
  for (const [index, testCase] of fixture.cases.entries()) {
    if (testCase.workspace !== undefined && testCase.workspace !== fixture.workspace) {
      checks.push({
        seed: testCase.workspace.seed,
        pointer: toJsonPointer(["cases", index, "workspace", "seed"]),
      });
    }
  }
  for (const { seed, pointer } of checks) {
    const seedPath = path.join("evals", "seeds", seed);
    if (yield* isDirectory(path.join(context.repoRoot, seedPath))) {
      continue;
    }
    error(
      context,
      "trigger-fixture/seed-missing",
      fixturePath,
      `workspace seed "${seed}" has no directory at ${toPosix(seedPath)}.`,
      pointer,
    );
  }
});

// Every fixture pointer this rule reports, as an RFC 6901 JSON pointer like the rest of the
// linter's rules. The root path reports no pointer.
function toJsonPointer(fixturePath: FixturePath): string | undefined {
  return fixturePath.length === 0 ? undefined : jsonPointer(...fixturePath);
}

function toPosix(relativePath: string): string {
  return relativePath.split(path.sep).join("/");
}
