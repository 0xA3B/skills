import path from "node:path";

import { Effect } from "effect";

import { formatSkillLabel, resolveSkill } from "../../skills/index.ts";
import { listCaseAlternates } from "../fixtures/index.ts";
import {
  listCatalogSkillPaths,
  listFixtureOwnerPaths,
  listPluginSkillPaths,
  type OwnedCases,
  relativeTo,
  scanFixtures,
} from "./owned-cases.ts";
import type { SkillSelection } from "./suite.ts";

// The dependent cases one fixture holds for a selection: skip cases whose routing assertion names
// a selected skill, and compound cases that list one. They live in another skill's fixture, so
// they run and report under that skill.
export type DependentFixture = OwnedCases & {
  // The selected skills those cases name, in first-seen order.
  namedSkills: string[];
};

// The skills a selection covers, as repo-relative paths. Routing assertions that name any of them
// are the selection's dependents; a plugin selection covers every skill directory in the plugin,
// fixture or not, because a fixtureless skill can still be the route of another fixture's case.
export const listSelectedSkillPaths = Effect.fn("listSelectedSkillPaths")(function* (
  repoRoot: string,
  selection: SkillSelection,
) {
  if (selection.mode === "skill") {
    return [relativeTo(repoRoot, selection.skillPath)];
  }
  if (selection.mode === "plugin") {
    return yield* listPluginSkillPaths(repoRoot, path.resolve(repoRoot, selection.pluginPath));
  }
  if (selection.skillPaths.length > 0) {
    return selection.skillPaths.map((skillPath) => relativeTo(repoRoot, skillPath));
  }

  return yield* listCatalogSkillPaths(repoRoot);
});

// Scans every catalog plugin fixture and every repo-local fixture for cases that name the selected
// skills. Fixtures owned by a selected skill are left out: the suite already ran them in full.
export const findDependentFixtures = Effect.fn("findDependentFixtures")(function* (
  repoRoot: string,
  selectedSkillPaths: string[],
) {
  const selected = new Set(selectedSkillPaths.map((skillPath) => relativeTo(repoRoot, skillPath)));
  const selectedLabels = new Set<string>();
  for (const skillPath of selected) {
    selectedLabels.add(formatSkillLabel(yield* resolveSkill(repoRoot, skillPath)));
  }
  const ownerPaths = (yield* listFixtureOwnerPaths(repoRoot)).filter(
    (skillPath) => !selected.has(skillPath),
  );

  return yield* scanFixtures<DependentFixture>(repoRoot, ownerPaths, (fixture, owner) => {
    const caseIds: string[] = [];
    const namedSkills: string[] = [];
    for (const testCase of fixture.cases) {
      const named = listCaseAlternates(testCase)
        .map((alternate) => alternate.label)
        .filter((label) => selectedLabels.has(label));
      if (named.length === 0) {
        continue;
      }
      caseIds.push(testCase.id);
      for (const label of named) {
        if (!namedSkills.includes(label)) {
          namedSkills.push(label);
        }
      }
    }
    return caseIds.length > 0 ? { ...owner, caseIds, namedSkills } : undefined;
  });
});
