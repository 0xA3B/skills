// Trigger fixtures: the evals/triggers.yaml schema, its loader for a run, and how a case's
// workspace block and files become a directory. Workspace seeds are an implementation detail of
// that materialization, except for the argument parsing and lookup a seed selection uses.
export {
  type CaseAlternate,
  type FixtureFinding,
  type FixturePath,
  listCaseAlternates,
  loadTriggerFixture,
  type ParsedTriggerFixture,
  parseTriggerFixture,
  type TriggerCase,
  type TriggerExpectation,
  type TriggerFixture,
} from "./fixture.js";
export { findSeedPath, parseSeedArgument, type WorkspaceSpec } from "./seeds.js";
export { caseAttemptKey, needsCaseWorkspace, stageCaseWorkspace } from "./workspace.js";
