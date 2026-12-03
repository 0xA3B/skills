import { readFile } from "node:fs/promises";
import path from "node:path";

import {
  parseSkillLabel,
  readSkillFileAllowImplicitInvocation,
  resolveSkill,
  resolveSkillLabel,
  type Skill,
  formatSkillLabel,
  triggerFixturePath,
} from "../../skills/index.js";
import {
  type FixturePath,
  parseTriggerFixture,
  type TriggerFixture,
} from "../../trigger-evals/fixtures/index.js";
import { error, type ValidationContext } from "../diagnostics.js";
import { isDirectory, pathExists } from "../files.js";
import type { FindMissingPluginTargets } from "../repository.js";
import type { PluginTargets } from "../types.js";

// The two skill layouts a fixture can live in. Skills named by invoke-instead or invoke-or are
// resolved against the same layouts, so a plugin fixture names <plugin>:<skill> and a repo-local
// fixture names a bare skill name.
type FixtureKind = Skill["kind"];

// Lints evals/triggers.yaml when a skill ships one: every loader finding becomes a
// trigger-fixture/schema diagnostic, and a fixture that parses cleanly is cross-checked against
// the skills and seeds it names. Skills without a fixture are not linted here.
export async function validateTriggerFixture(
  context: ValidationContext,
  skillPath: string,
  targets: PluginTargets,
  missingTargets: FindMissingPluginTargets,
): Promise<void> {
  const fixturePath = triggerFixturePath(skillPath);
  if (!(await pathExists(fixturePath))) {
    return;
  }

  const content = await readFile(fixturePath, "utf8");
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

  const ownTarget = fixtureTarget(context.repoRoot, skillPath);
  for (const [index, testCase] of fixture.cases.entries()) {
    if (ownTarget === undefined) {
      continue;
    }
    // A compound case's listed skills get the alternate checks: each must be able to make the
    // trigger decision wherever the fixture runs.
    const named: Array<Pick<AlternateCheck, "key" | "label" | "path">> = [
      ...(testCase.invokeInstead === undefined
        ? []
        : [
            {
              key: "invoke-instead" as const,
              label: testCase.invokeInstead,
              path: ["cases", index, "invoke-instead"],
            },
          ]),
      ...(testCase.invokeOr ?? []).map((label, entryIndex) => ({
        key: "invoke-or" as const,
        label,
        path: ["cases", index, "invoke-or", entryIndex],
      })),
    ];
    for (const alternate of named) {
      await validateAlternate(
        context,
        {
          fixturePath,
          kind: ownTarget.kind,
          targets,
          ownLabel: formatSkillLabel(ownTarget),
          ...alternate,
        },
        missingTargets,
      );
    }
  }
  if (ownTarget !== undefined) {
    const ownBody = await readFile(ownTarget.skillFilePath, "utf8");
    for (const [index, label] of fixture.applies.entries()) {
      await validateApplied(
        context,
        { fixturePath, ownTarget, ownBody, targets, label, index },
        missingTargets,
      );
    }
  }

  await validateSeeds(context, fixturePath, fixture);
}

type AppliedCheck = {
  fixturePath: string;
  ownTarget: Skill;
  ownBody: string;
  targets: PluginTargets;
  label: string;
  index: number;
};

// An applied skill is loaded inside the fixture's skill's workflow, so the trigger verdict drops
// its load as a dependency load. Only a model-invocable skill can be loaded that way, and only a
// body that names the skill can tell the agent to apply it. A plugin skill never runs beside
// repo-local skills, so a plugin fixture applies plugin skills only; a repo-local skill runs
// beside the marketplace plugins, so a repo-local fixture may apply either kind.
async function validateApplied(
  context: ValidationContext,
  check: AppliedCheck,
  missingTargets: FindMissingPluginTargets,
): Promise<void> {
  const { fixturePath, ownTarget, ownBody, targets, label, index } = check;
  const pointer = toJsonPointer(["applies", index]);
  const report = (ruleId: string, message: string) =>
    error(context, ruleId, fixturePath, `applies names "${label}", ${message}`, pointer);
  const { pluginName, skillName } = parseSkillLabel(label);
  if (ownTarget.kind === "plugin" && pluginName === undefined) {
    report(
      "trigger-fixture/applies-kind",
      "but a plugin fixture must name a plugin skill as <plugin>:<skill>.",
    );
    return;
  }
  if (label === formatSkillLabel(ownTarget)) {
    report("trigger-fixture/applies-self", "the fixture's own skill.");
    return;
  }

  const { skillPath, skillFilePath } = resolveSkillLabel(context.repoRoot, label);
  if (!(await pathExists(skillFilePath))) {
    report(
      "trigger-fixture/applies-missing",
      `but ${toPosix(path.relative(context.repoRoot, skillPath))} has no SKILL.md.`,
    );
    return;
  }
  // An unparsable applied frontmatter is that skill's own parse/yaml diagnostic, so the
  // manual-only check is skipped rather than aborting.
  const implicitlyInvokable = await readSkillFileAllowImplicitInvocation(skillFilePath).catch(
    () => true,
  );
  if (!implicitlyInvokable) {
    report(
      "trigger-fixture/applies-manual-only",
      "which is manual-only, so no agent can load it inside a workflow.",
    );
    return;
  }

  // A body names a skill by its label, in Codex prompt form as $label, or, within one plugin or
  // among repo-local skills, by its bare name.
  const sameScope = pluginName === (ownTarget.kind === "plugin" ? ownTarget.pluginName : undefined);
  const named =
    ownBody.includes(`\`${label}\``) ||
    new RegExp(String.raw`\$${escapeRegExp(label)}(?![\w:-])`).test(ownBody) ||
    (sameScope && ownBody.includes(`\`${skillName}\``));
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
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, String.raw`\$&`);
}

type AlternateCheck = {
  fixturePath: string;
  kind: FixtureKind;
  targets: PluginTargets;
  // The label of the skill that owns the fixture.
  ownLabel: string;
  // The fixture key that names the skill, and the path to the label under it.
  key: "invoke-instead" | "invoke-or";
  label: string;
  path: FixturePath;
};

async function validateAlternate(
  context: ValidationContext,
  check: AlternateCheck,
  missingTargets: FindMissingPluginTargets,
): Promise<void> {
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
  if (!(await pathExists(skillFilePath))) {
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
  let implicitlyInvokable: boolean;
  try {
    implicitlyInvokable = await readSkillFileAllowImplicitInvocation(skillFilePath);
  } catch {
    return;
  }
  if (!implicitlyInvokable) {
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
  // A routing assertion runs on every lane the fixture's own plugin runs on, so the alternate's
  // plugin must ship on each of those targets or the assertion can never pass there.
  for (const target of missingTargets(pluginName, targets)) {
    error(
      context,
      "trigger-fixture/alternate-target",
      fixturePath,
      `${key} names "${label}", but plugin "${pluginName}" does not ship on ${target}, where this fixture also runs.`,
      pointer,
    );
  }
}

// A case that inherited the fixture-level default holds that same object, so a missing default
// seed is reported once at the default and a case's own seed at the case.
async function validateSeeds(
  context: ValidationContext,
  fixturePath: string,
  fixture: TriggerFixture,
): Promise<void> {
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
    if (await isDirectory(path.join(context.repoRoot, seedPath))) {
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
}

// Standalone skill validation also accepts directories outside the repository layouts. Such
// fixtures still receive schema and seed checks, but have no repository identity for routing.
function fixtureTarget(repoRoot: string, skillPath: string): Skill | undefined {
  try {
    return resolveSkill(repoRoot, skillPath);
  } catch {
    return undefined;
  }
}

// Every fixture pointer this rule reports, as an RFC 6901 JSON pointer like the rest of the
// linter's rules. The root path reports no pointer.
function toJsonPointer(fixturePath: FixturePath): string | undefined {
  if (fixturePath.length === 0) {
    return undefined;
  }
  return fixturePath
    .map((segment) => `/${String(segment).replaceAll("~", "~0").replaceAll("/", "~1")}`)
    .join("");
}

function toPosix(relativePath: string): string {
  return relativePath.split(path.sep).join("/");
}
