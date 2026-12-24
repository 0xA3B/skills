import { Data, Effect, Schema } from "effect";
import { parse as parseYaml } from "yaml";

import { errorMessage } from "../../error-message.ts";
import { readText } from "../../read-text.ts";
import { isSafeWorkspaceFilePath, SEED_NAME_PATTERN, type WorkspaceSpec } from "./seeds.ts";

const Expectation = Schema.Literals(["invoke", "skip"]);
export type TriggerExpectation = typeof Expectation.Type;

export type TriggerCase = {
  id: string;
  prompt: string;
  expect: TriggerExpectation;
  rationale?: string;
  // Routing assertion, skip cases only: the label of the skill that must be the only one to fire.
  invokeInstead?: string;
  // Compound cases, invoke cases only: labels of the other skills that own part of the request.
  // The case passes when the target or any of them makes the trigger decision.
  invokeOr?: string[];
  // Labels of the skills the prompt is about. Codex can only be seen reading a skill file, so its
  // lane does not count a read of one of these as an invocation. Claude Code reports invocations
  // apart from reads, so its lane still counts an invocation of one.
  allowRead?: string[];
  // Resolved from the fixture-level default unless the case replaces it or opts out.
  workspace?: WorkspaceSpec;
  // Unstaged files written last, fixture-level defaults merged under the case's own per path.
  workspaceFiles?: Record<string, string>;
};

export type TriggerFixture = {
  version: 1;
  // Labels of the skills this fixture's skill applies inside its own workflow, so an agent
  // running the workflow loads them too. Such a load is a dependency load, not a second trigger
  // decision. Hand-off targets are not applied skills: a hand off stops the current skill.
  applies: string[];
  cases: TriggerCase[];
  // The fixture-level default; a case that inherited it holds this same object.
  workspace?: WorkspaceSpec;
};

// One other skill a case names: the alternate of a routing assertion, or a skill a compound case
// lists.
export type CaseAlternate = {
  // The fixture key that names the skill.
  key: "invoke-instead" | "invoke-or";
  label: string;
  // The path from the case to the label.
  path: FixturePath;
};

// Every other skill a case names, in fixture order. A case that names a skill here is a dependent
// case of that skill. A fixture key that lets another skill satisfy a case belongs in this list, so
// the dependent-case scan and the plugin linter's alternate checks both see it. allow-read does
// not: no load of the skill it names can satisfy the case.
export function listCaseAlternates(testCase: TriggerCase): CaseAlternate[] {
  return [
    ...(testCase.invokeInstead === undefined
      ? []
      : [
          {
            key: "invoke-instead" as const,
            label: testCase.invokeInstead,
            path: ["invoke-instead"],
          },
        ]),
    ...(testCase.invokeOr ?? []).map((label, index) => ({
      key: "invoke-or" as const,
      label,
      path: ["invoke-or", index],
    })),
  ];
}

type FixtureOptions = {
  // Case ids to keep, in any order; the result keeps fixture order.
  caseIds?: string[];
};

// The keys and list indexes from the fixture root to one value; [] is the root.
export type FixturePath = Array<string | number>;

// One schema problem in a fixture: the path names where it is, and the message names that place
// in the fixture's own vocabulary (cases[3].workspace.seed) when it is below the root or the case
// list, so the text stands alone.
export type FixtureFinding = {
  path: FixturePath;
  message: string;
};

export type ParsedTriggerFixture = {
  // Present only when the fixture has no findings.
  fixture: TriggerFixture | undefined;
  findings: FixtureFinding[];
};

class FixtureError extends Data.TaggedError("FixtureError")<{ message: string }> {}

// Loads a fixture for a run: every finding is aggregated into one error so a fixture author sees
// the whole list at once. The plugin linter uses parseTriggerFixture directly and maps each
// finding to a diagnostic.
export const loadTriggerFixture = Effect.fn("loadTriggerFixture")(function* (
  fixturePath: string,
  options: FixtureOptions = {},
) {
  const { fixture, findings } = parseTriggerFixture(yield* readText(fixturePath));
  if (fixture === undefined) {
    return yield* new FixtureError({
      message: findings.map((finding) => `${fixturePath}: ${finding.message}`).join("\n"),
    });
  }

  if (options.caseIds === undefined) {
    return fixture;
  }
  if (options.caseIds.length === 0) {
    return yield* new FixtureError({
      message: "caseIds must name at least one case; omit it to run every case.",
    });
  }

  const requested = new Set(options.caseIds);
  const selectedCases = fixture.cases.filter((testCase) => requested.has(testCase.id));
  for (const testCase of selectedCases) {
    requested.delete(testCase.id);
  }
  for (const caseId of requested) {
    return yield* new FixtureError({
      message: `No trigger fixture case found with id "${caseId}".`,
    });
  }

  return { ...fixture, cases: selectedCases };
});

// Parses fixture text and collects every schema finding instead of stopping at the first.
// Invalid YAML is one finding. A cascade from one bad value is suppressed rather than reported:
// a case whose expect is unreadable cannot count toward the invoke and skip presence checks.
export function parseTriggerFixture(content: string): ParsedTriggerFixture {
  const findings: FixtureFinding[] = [];
  const report: Report = (path, message) => {
    findings.push({ path, message });
  };

  let value: unknown;
  try {
    value = parseYaml(content);
  } catch (caught) {
    report([], `invalid YAML: ${errorMessage(caught)}`);
    return { fixture: undefined, findings };
  }

  const fixture = validateFixture(value, report);
  return { fixture: findings.length === 0 ? fixture : undefined, findings };
}

type Report = (path: FixturePath, message: string) => void;

// Names a path in messages the way a fixture author reads it: cases[3].workspace.seed. A message
// about a file-map entry formats the map's path and appends the file key itself.
function formatLocation(path: FixturePath): string {
  return path
    .map((segment, index) =>
      typeof segment === "number" ? `[${segment}]` : index === 0 ? segment : `.${segment}`,
    )
    .join("");
}

// The labels formatSkillLabel emits: kebab-case names, joined by one colon for a plugin skill.
const SKILL_LABEL_PATTERN =
  /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?::[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)?$/;

// Decode fields independently so a malformed sibling cannot hide a duplicate id, a routing
// assertion, or the expectation used by the presence checks.
function field<S extends Schema.Constraint>(schema: S, expected: string) {
  const matches = Schema.is(schema);
  return (value: unknown, report: Report, path: FixturePath): S["Type"] | undefined => {
    if (matches(value)) return value;
    report(path, `expected ${formatLocation(path)} to be ${expected}.`);
    return undefined;
  };
}

const isRecord = Schema.is(Schema.Record(Schema.String, Schema.Unknown));
const hasVersion = Schema.is(Schema.Struct({ version: Schema.Literal(1) }));
const isNonEmptyList = Schema.is(Schema.NonEmptyArray(Schema.Unknown));
const isString = Schema.is(Schema.String);
const isCaseId = Schema.is(
  Schema.String.check(Schema.isPattern(/^[a-z0-9](?:[a-z0-9-]{0,78}[a-z0-9])?$/)),
);
const readString = field(Schema.NonEmptyString, "a non-empty string");
const readRationale = field(
  Schema.UndefinedOr(Schema.NonEmptyString),
  "a non-empty string when provided",
);
const readExpectation = field(Expectation, "invoke or skip");
const readSkillLabel = field(
  Schema.String.check(Schema.isPattern(SKILL_LABEL_PATTERN)),
  "a skill label: <plugin>:<skill> or a bare repo-local skill name",
);
const readSeed = field(
  Schema.String.check(Schema.isPattern(SEED_NAME_PATTERN)),
  "a kebab-case seed name",
);
const readBranch = field(
  Schema.String.check(Schema.makeFilter(isGitBranchName)),
  "a git branch name",
);
const readLabelList = field(Schema.Array(Schema.Unknown), "a list of skill labels");
const readAlternateList = field(
  Schema.NonEmptyArray(Schema.Unknown),
  "a non-empty list of skill labels",
);

function validateFixture(value: unknown, report: Report): TriggerFixture | undefined {
  if (!isRecord(value)) {
    report([], "expected fixture root to be an object.");
    return undefined;
  }

  if (!hasVersion(value)) {
    report(["version"], "expected version: 1.");
  }

  const defaultWorkspace = readWorkspaceSpec(value["workspace"], report, ["workspace"]);
  if (defaultWorkspace === "none") {
    report(["workspace"], "expected workspace to be an object.");
  }
  const defaultWorkspaceFiles = readWorkspaceFiles(value["workspace_files"], report, [
    "workspace_files",
  ]);
  const applies = readApplies(value["applies"], report);

  if (!isNonEmptyList(value["cases"])) {
    report(["cases"], "expected cases to be a non-empty list.");
    return undefined;
  }

  const defaults: FixtureDefaults = {
    defaultWorkspace: defaultWorkspace === "none" ? undefined : defaultWorkspace,
    defaultWorkspaceFiles,
  };
  const cases: TriggerCase[] = [];
  let everyExpectationRead = true;
  const ids = new Set<string>();
  value["cases"].forEach((testCase, index) => {
    const parsedCase = validateCase(testCase, report, index, defaults);
    if (!parsedCase.expectationRead) {
      everyExpectationRead = false;
    }
    if (parsedCase.testCase === undefined) {
      return;
    }
    if (ids.has(parsedCase.testCase.id)) {
      report(["cases", index, "id"], `duplicate case id "${parsedCase.testCase.id}".`);
    }
    ids.add(parsedCase.testCase.id);
    cases.push(parsedCase.testCase);
  });

  if (everyExpectationRead) {
    if (!cases.some((testCase) => testCase.expect === "invoke")) {
      report(["cases"], "expected at least one case with expect: invoke.");
    }
    if (!cases.some((testCase) => testCase.expect === "skip")) {
      report(["cases"], "expected at least one case with expect: skip.");
    }
  }

  return {
    version: 1,
    applies,
    cases,
    ...(defaults.defaultWorkspace === undefined ? {} : { workspace: defaults.defaultWorkspace }),
  };
}

type FixtureDefaults = {
  defaultWorkspace: WorkspaceSpec | undefined;
  defaultWorkspaceFiles: Record<string, string> | undefined;
};

type ParsedCase = {
  testCase: TriggerCase | undefined;
  expectationRead: boolean;
};

function validateCase(
  value: unknown,
  report: Report,
  index: number,
  defaults: FixtureDefaults,
): ParsedCase {
  const path: FixturePath = ["cases", index];
  const location = formatLocation(path);
  if (!isRecord(value)) {
    report(path, `expected ${location} to be an object.`);
    return { testCase: undefined, expectationRead: false };
  }

  const id = readString(value["id"], report, [...path, "id"]);
  if (id !== undefined && !isCaseId(id)) {
    report(
      [...path, "id"],
      `expected ${location}.id to be 1-80 lowercase letters, numbers, or hyphens.`,
    );
  }

  const prompt = readString(value["prompt"], report, [...path, "prompt"]);
  const expect = readExpectation(value["expect"], report, [...path, "expect"]);
  const rationale = readRationale(value["rationale"], report, [...path, "rationale"]);
  const invokeInstead = readInvokeInstead(value["invoke-instead"], expect, report, path);
  const invokeOr = readInvokeOr(value["invoke-or"], expect, report, path);
  const allowRead = readAllowRead(value["allow-read"], report, path, [
    ...(invokeInstead === undefined ? [] : [invokeInstead]),
    ...(invokeOr ?? []),
  ]);
  // A case workspace replaces the fixture default wholesale; "none" opts out of it.
  const caseWorkspace = readWorkspaceSpec(value["workspace"], report, [...path, "workspace"]);
  const workspace =
    caseWorkspace === "none" ? undefined : (caseWorkspace ?? defaults.defaultWorkspace);
  // Unstaged files merge per path, the case's own entries winning.
  const caseWorkspaceFiles = readWorkspaceFiles(value["workspace_files"], report, [
    ...path,
    "workspace_files",
  ]);
  const workspaceFiles =
    defaults.defaultWorkspaceFiles === undefined && caseWorkspaceFiles === undefined
      ? undefined
      : { ...defaults.defaultWorkspaceFiles, ...caseWorkspaceFiles };

  if (id === undefined || prompt === undefined || expect === undefined) {
    return { testCase: undefined, expectationRead: expect !== undefined };
  }

  return {
    expectationRead: true,
    testCase: {
      id,
      prompt,
      expect,
      ...(rationale === undefined ? {} : { rationale }),
      ...(invokeInstead === undefined ? {} : { invokeInstead }),
      ...(invokeOr === undefined ? {} : { invokeOr }),
      ...(allowRead === undefined ? {} : { allowRead }),
      ...(workspace === undefined ? {} : { workspace }),
      ...(workspaceFiles === undefined ? {} : { workspaceFiles }),
    },
  };
}

// Whether each label names an existing, model-invocable skill that the skill's body names is the
// plugin linter's cross-reference check.
function readApplies(value: unknown, report: Report): string[] {
  if (value === undefined) {
    return [];
  }
  const entries = readLabelList(value, report, ["applies"]);
  return entries === undefined ? [] : readSkillLabels(entries, report, ["applies"]);
}

// The distinct skill labels of a list key; the last path segment names the key in messages.
function readSkillLabels(
  entries: readonly unknown[],
  report: Report,
  listPath: FixturePath,
): string[] {
  const labels: string[] = [];
  entries.forEach((value, index) => {
    const path = [...listPath, index];
    const entry = readSkillLabel(value, report, path);
    if (entry === undefined) return;
    if (labels.includes(entry)) {
      report(path, `duplicate ${String(listPath.at(-1))} entry "${entry}".`);
      return;
    }
    labels.push(entry);
  });
  return labels;
}

// expectedLabels are the skills the case expects to load, which cannot also be ones to disregard.
function readAllowRead(
  value: unknown,
  report: Report,
  casePath: FixturePath,
  expectedLabels: readonly string[],
): string[] | undefined {
  if (value === undefined) {
    return undefined;
  }
  const path = [...casePath, "allow-read"];
  const entries = readAlternateList(value, report, path);
  if (entries === undefined) return undefined;
  for (const [index, label] of entries.entries()) {
    if (isString(label) && expectedLabels.includes(label)) {
      const entryPath = [...path, index];
      report(
        entryPath,
        `expected ${formatLocation(entryPath)} not to repeat "${label}", which the case expects to load.`,
      );
    }
  }

  return readSkillLabels(entries, report, path);
}

// Whether each label names an existing, implicitly invokable skill other than the fixture's own
// is the plugin linter's cross-reference check.
function readInvokeOr(
  value: unknown,
  expect: TriggerExpectation | undefined,
  report: Report,
  casePath: FixturePath,
): string[] | undefined {
  if (value === undefined) {
    return undefined;
  }
  const path = [...casePath, "invoke-or"];
  const location = formatLocation(path);
  const entries = readAlternateList(value, report, path);
  if (entries === undefined) return undefined;
  if (expect === "skip") {
    report(path, `expected ${location} only on expect: invoke cases.`);
    return undefined;
  }

  return readSkillLabels(entries, report, path);
}

// Spec: "invoke-instead: <label> is valid only on expect: skip cases." Whether the label names an
// existing, implicitly invokable skill of the fixture's own kind is the plugin linter's
// cross-reference check.
function readInvokeInstead(
  value: unknown,
  expect: TriggerExpectation | undefined,
  report: Report,
  casePath: FixturePath,
): string | undefined {
  if (value === undefined) {
    return undefined;
  }
  const path = [...casePath, "invoke-instead"];
  const location = formatLocation(path);
  const label = readSkillLabel(value, report, path);
  if (label === undefined) return undefined;
  if (expect === "invoke") {
    report(path, `expected ${location} only on expect: skip cases.`);
    return undefined;
  }

  return label;
}

const BRANCH_NAME_CHARACTERS = /^[A-Za-z0-9._/-]+$/;

// The structural rules of git check-ref-format --branch, applied at load time so a bad fixture
// fails with the fixture path instead of aborting workspace staging.
function isGitBranchName(name: string): boolean {
  return (
    BRANCH_NAME_CHARACTERS.test(name) &&
    name !== "HEAD" &&
    !name.startsWith("-") &&
    !name.startsWith("/") &&
    !name.endsWith("/") &&
    !name.endsWith(".") &&
    !name.includes("..") &&
    !name.includes("//") &&
    name.split("/").every((component) => !component.startsWith(".") && !component.endsWith(".lock"))
  );
}

function readWorkspaceSpec(
  value: unknown,
  report: Report,
  path: FixturePath,
): WorkspaceSpec | "none" | undefined {
  if (value === undefined) {
    return undefined;
  }
  if (value === "none") {
    return "none";
  }
  const location = formatLocation(path);
  if (!isRecord(value)) {
    report(path, `expected ${location} to be an object or "none".`);
    return undefined;
  }

  const seed = readSeed(value["seed"], report, [...path, "seed"]);
  const branch = readBranch(value["branch"] ?? "main", report, [...path, "branch"]);
  const committed = readWorkspaceFiles(value["committed"], report, [...path, "committed"]) ?? {};
  const staged = readWorkspaceFiles(value["staged"], report, [...path, "staged"]) ?? {};

  if (seed === undefined || branch === undefined) {
    return undefined;
  }

  return { seed, branch, committed, staged };
}

// Shared by every file map in the schema: workspace_files at both levels, and the committed and
// staged layers of a workspace block. The path names the map in diagnostics. Entries that fail
// are dropped so the rest of the fixture still parses for further findings.
function readWorkspaceFiles(
  value: unknown,
  report: Report,
  path: FixturePath,
): Record<string, string> | undefined {
  if (value === undefined) {
    return undefined;
  }

  const location = formatLocation(path);
  if (!isRecord(value)) {
    report(path, `expected ${location} to be an object.`);
    return undefined;
  }

  const files: Record<string, string> = {};
  for (const [filePath, content] of Object.entries(value)) {
    if (!isSafeWorkspaceFilePath(filePath)) {
      report(
        [...path, filePath],
        `expected ${location} path "${filePath}" to be a safe relative path outside .git, .agents, and .claude.`,
      );
      continue;
    }
    if (!isString(content)) {
      report([...path, filePath], `expected ${location}["${filePath}"] to be a string.`);
      continue;
    }
    // An own data property even for "__proto__", which plain assignment would route to the setter.
    Object.defineProperty(files, filePath, {
      value: content,
      enumerable: true,
      writable: true,
      configurable: true,
    });
  }

  return files;
}
