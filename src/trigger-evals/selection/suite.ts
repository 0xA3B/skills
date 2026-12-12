import path from "node:path";

import { Data, Effect, FileSystem } from "effect";

import {
  listPluginSkills,
  type Agent,
  readAllowImplicitInvocation,
  resolveSkill,
  triggerFixturePath,
} from "../../skills/index.ts";
import { listMarketplacePlugins } from "../marketplace.ts";

class SuiteSelectionError extends Data.TaggedError("SuiteSelectionError")<{ message: string }> {}

// What a run covers: one skill, one plugin's skills, the marketplace, or the seeded cases of one
// workspace seed.
export type TriggerEvalSelection = SkillSelection | { mode: "seed"; seedName: string };

// The selections that name skills, so they have a suite and can have dependents.
export type SkillSelection =
  | { mode: "skill"; skillPath: string }
  | { mode: "plugin"; pluginPath: string }
  // An empty skillPaths runs every marketplace skill; a non-empty list stages the full
  // marketplace but executes only the named skills' fixtures.
  | { mode: "marketplace"; skillPaths: string[] };

export type TriggerEvalSuite = {
  // Repo-relative paths of implicitly invokable skills with trigger fixtures, in run order.
  skillPaths: string[];
  // Repo-relative paths of skills excluded because they are manual-only for the agent, even
  // though they ship trigger fixtures.
  manualOnlySkillPaths: string[];
  // Repo-relative selected paths excluded because their plugin is not in the agent's marketplace
  // catalog. Only marketplace-mode selections populate this.
  outOfCatalogSkillPaths: string[];
};

// Suite membership is per agent: invocation policy and the marketplace catalog both differ
// between Claude and Codex.
export const selectSuite = Effect.fn("selectSuite")(function* (
  repoRoot: string,
  selection: SkillSelection,
  agent: Agent,
) {
  if (selection.mode === "skill") {
    return {
      skillPaths: [selection.skillPath],
      manualOnlySkillPaths: [],
      outOfCatalogSkillPaths: [],
    };
  }
  if (selection.mode === "plugin") {
    return yield* selectPluginSuite(repoRoot, selection.pluginPath, agent);
  }

  return yield* selectMarketplaceSuite(repoRoot, agent, selection.skillPaths);
});

// One plugin's suite: every skill in the plugin that ships trigger fixtures, partitioned by the
// agent's invocation policy so manual-only skills are reported instead of warned about per run.
export const selectPluginSuite = Effect.fn("selectPluginSuite")(function* (
  repoRoot: string,
  pluginPathArgument: string,
  agent: Agent,
) {
  const pluginPath = path.resolve(repoRoot, pluginPathArgument);
  const relativeParts = path.relative(repoRoot, pluginPath).split(path.sep);
  if (relativeParts.length !== 2 || relativeParts[0] !== "plugins") {
    return yield* new SuiteSelectionError({
      message: `Expected a plugin path like plugins/<plugin>; received ${pluginPathArgument}.`,
    });
  }

  const suite = yield* selectSkillsWithFixtures(repoRoot, pluginPath, agent);
  if (suite.skillPaths.length === 0 && suite.manualOnlySkillPaths.length === 0) {
    return yield* new SuiteSelectionError({
      message: `${pluginPathArgument} has no skills with trigger fixtures.`,
    });
  }

  return suite;
});

// The whole marketplace's suite for one agent, read from that agent's catalog: the Claude and
// Codex catalogs list different plugin sets. A non-empty selection narrows execution, not
// staging: the runner still stages the full marketplace, so a selected skill competes against
// every catalog description while only its own fixtures run.
export const selectMarketplaceSuite = Effect.fn("selectMarketplaceSuite")(function* (
  repoRoot: string,
  agent: Agent,
  selectedSkillPaths: string[] = [],
) {
  const suite: TriggerEvalSuite = {
    skillPaths: [],
    manualOnlySkillPaths: [],
    outOfCatalogSkillPaths: [],
  };
  for (const entry of yield* listMarketplacePlugins(repoRoot, agent)) {
    const pluginSuite = yield* selectSkillsWithFixtures(repoRoot, entry.pluginPath, agent);
    suite.skillPaths.push(...pluginSuite.skillPaths);
    suite.manualOnlySkillPaths.push(...pluginSuite.manualOnlySkillPaths);
  }

  if (suite.skillPaths.length === 0 && suite.manualOnlySkillPaths.length === 0) {
    return yield* new SuiteSelectionError({
      message: `The ${agent} marketplace has no skills with trigger fixtures.`,
    });
  }

  if (selectedSkillPaths.length === 0) {
    return suite;
  }

  return yield* filterMarketplaceSuite(repoRoot, suite, selectedSkillPaths);
});

// Keep suite order for the selected subset so a selective run matches the full run's ordering.
// Selected paths that exist with fixtures but sit outside this agent's catalog are reported, not
// fatal, so one --agent both invocation can name skills from single-agent plugins; anything else
// unmatched is a typo or a fixtureless skill and fails loudly.
const filterMarketplaceSuite = Effect.fn("filterMarketplaceSuite")(function* (
  repoRoot: string,
  suite: TriggerEvalSuite,
  selectedSkillPaths: string[],
) {
  const fs = yield* FileSystem.FileSystem;
  const selected = new Set(
    selectedSkillPaths.map((argument) => path.relative(repoRoot, path.resolve(repoRoot, argument))),
  );

  const filtered: TriggerEvalSuite = {
    skillPaths: suite.skillPaths.filter((skillPath) => selected.has(skillPath)),
    manualOnlySkillPaths: suite.manualOnlySkillPaths.filter((skillPath) => selected.has(skillPath)),
    outOfCatalogSkillPaths: [],
  };

  const matched = new Set([...filtered.skillPaths, ...filtered.manualOnlySkillPaths]);
  for (const selectedPath of selected) {
    if (matched.has(selectedPath)) {
      continue;
    }

    const target = yield* resolveSkill(repoRoot, selectedPath);
    if (target.kind !== "plugin") {
      return yield* new SuiteSelectionError({
        message: `--marketplace runs plugin skills; ${selectedPath} is a repo-local skill.`,
      });
    }
    if (!(yield* Effect.isSuccess(fs.stat(target.fixturePath)))) {
      return yield* new SuiteSelectionError({
        message: `${selectedPath} has no trigger fixture at evals/triggers.yaml.`,
      });
    }

    filtered.outOfCatalogSkillPaths.push(selectedPath);
  }

  return filtered;
});

const selectSkillsWithFixtures = Effect.fn("selectSkillsWithFixtures")(function* (
  repoRoot: string,
  pluginPath: string,
  agent: Agent,
) {
  const suite: TriggerEvalSuite = {
    skillPaths: [],
    manualOnlySkillPaths: [],
    outOfCatalogSkillPaths: [],
  };
  const fs = yield* FileSystem.FileSystem;
  for (const { skillPath } of yield* listPluginSkills(pluginPath)) {
    if (!(yield* Effect.isSuccess(fs.stat(triggerFixturePath(skillPath))))) {
      continue;
    }

    const relativeSkillPath = path.relative(repoRoot, skillPath);
    const target = yield* resolveSkill(repoRoot, relativeSkillPath);
    if (yield* readAllowImplicitInvocation(target, agent)) {
      suite.skillPaths.push(relativeSkillPath);
    } else {
      suite.manualOnlySkillPaths.push(relativeSkillPath);
    }
  }

  return suite;
});
