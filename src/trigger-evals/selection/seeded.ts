import { Effect } from "effect";

import { listFixtureOwnerPaths, type OwnedCases, scanFixtures } from "./owned-cases.ts";

// Scans every catalog plugin fixture and every repo-local fixture for the seed's seeded cases:
// cases whose resolved workspace names the seed.
export const findSeededFixtures = Effect.fn("findSeededFixtures")(function* (
  repoRoot: string,
  seedName: string,
) {
  const ownerPaths = yield* listFixtureOwnerPaths(repoRoot);
  return yield* scanFixtures<OwnedCases>(repoRoot, ownerPaths, (fixture, owner) => {
    const caseIds = fixture.cases
      .filter((testCase) => testCase.workspace?.seed === seedName)
      .map((testCase) => testCase.id);
    return caseIds.length > 0 ? { ...owner, caseIds } : undefined;
  });
});
