import { Effect, Result, Schema, SchemaIssue, type Types } from "effect";
import { parse as parseYaml } from "yaml";

import { errorMessage } from "../error-message.ts";

const isMapping = Schema.is(Schema.Record(Schema.String, Schema.Unknown));
const isRowList = Schema.is(Schema.NonEmptyArray(Schema.Unknown));
const isRepoKey = Schema.is(
  Schema.String.check(Schema.isPattern(/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/u)),
);
const isSkillKey = Schema.is(Schema.String.check(Schema.isPattern(/^[a-z0-9-]+:[a-z0-9-]+$/u)));
const NonBlank = Schema.String.check(Schema.isPattern(/\S/u));
const Target = Schema.Literals(["default-branch", "latest-tag"]);
const Status = Schema.Literal("retired");
const Part = Schema.String.check(Schema.isPattern(/^[a-z0-9]+(?:-[a-z0-9]+)*$/u));
const urlMessage = 'Expected "url" to be a non-empty http(s) URL without whitespace.';

function validateUrl(value: string): string | undefined {
  if (!value || /\s/u.test(value)) {
    return urlMessage;
  }
  const url = URL.parse(value);
  if (url === null) {
    return `Expected "url" to be a valid http(s) URL; found "${value}".`;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") {
    return `Expected "url" to use http or https; found "${url.protocol}".`;
  }
  if (url.username || url.password) {
    return 'Expected "url" to omit username and password credentials.';
  }
  if (url.search || url.hash) {
    return 'Expected "url" to omit query and fragment components.';
  }
  return undefined;
}

const Repo = Schema.Struct({
  url: Schema.String.annotate({ message: urlMessage })
    .check(Schema.makeFilter(validateUrl))
    .annotateKey({ messageMissingKey: urlMessage }),
  target: Target,
  branch: Schema.String.check(Schema.isPattern(/^\S+$/u)).pipe(
    Schema.withDecodingDefaultKey(Effect.succeed("main")),
  ),
  notice: NonBlank,
});

const Row = Schema.Struct({
  upstream: Schema.NonEmptyString,
  path: Schema.String.check(
    Schema.makeFilter(
      (value) =>
        !/[\\\s]/u.test(value) &&
        value.split("/").every((segment) => segment !== "" && segment !== "." && segment !== ".."),
    ),
  ),
  part: Schema.optionalKey(Part),
  cursor: Schema.String.check(Schema.isPattern(/^[0-9a-f]{40}$/u)),
  divergences: Schema.optionalKey(
    Schema.mutable(Schema.Array(NonBlank).check(Schema.isNonEmpty())),
  ),
  status: Schema.optionalKey(Status),
});

const isUpstream = Schema.is(Row.fields.upstream);
const isPath = Schema.is(Row.fields.path);
const isCursor = Schema.is(Row.fields.cursor);
const isPart = Schema.is(Part);
const decodeRepo = Schema.decodeUnknownResult(Repo, { errors: "all" });
const decodeRow = Schema.decodeUnknownResult(Row, { errors: "all" });
const formatIssues = SchemaIssue.makeFormatterStandardSchemaV1();

export type UpstreamTarget = typeof Target.Type;
export type AdaptationStatus = typeof Status.Type;
export type UpstreamRepo = Types.Mutable<typeof Repo.Type>;
export type AdaptationRow = Types.Mutable<typeof Row.Type>;

export type UpstreamState = {
  upstreams: Record<string, UpstreamRepo>;
  skills: Record<string, AdaptationRow[]>;
};

export type UpstreamStateIssue = {
  ruleId: string;
  message: string;
  pointer?: string;
};

export type ParseUpstreamStateResult =
  | { ok: true; state: UpstreamState }
  | { ok: false; issues: UpstreamStateIssue[] };

const ROOT_KEYS = new Set(["upstreams", "skills"]);
const fieldMessages: Readonly<Record<string, string>> = {
  target: `Expected "target" to be one of: ${Target.literals.join(", ")}.`,
  branch: 'Expected "branch" to be a non-empty branch name without whitespace.',
  notice: 'Expected "notice" to be a non-empty license notice string.',
  upstream: 'Expected "upstream" to be a non-empty string.',
  path: 'Expected "path" to be a clean relative path without leading/trailing slashes.',
  part: 'Expected "part" to be a lowercase kebab-case label when provided.',
  cursor: 'Expected "cursor" to be a 40-character lowercase hex commit SHA.',
  divergences: 'Expected "divergences" to be a non-empty list of strings when provided.',
  status: 'Expected "status" to be "retired" when provided.',
};

function fieldIssues(error: Schema.SchemaError, pointer: string): UpstreamStateIssue[] {
  return formatIssues(error.issue).issues.map(({ path, message }) => {
    const segments = (path ?? []).map(String);
    const [field, index] = segments;
    return {
      ruleId: field === "upstream" ? "upstream/field" : `upstream/${field}`,
      pointer: pointer + jsonPointer(...segments),
      message:
        field === "divergences" && index !== undefined
          ? `Expected "divergences[${index}]" to be a non-empty string.`
          : (fieldMessages[field ?? ""] ?? message),
    };
  });
}

// Parses and validates docs/upstream.yaml, collecting every schema and cross-reference issue
// rather than failing fast. On ok: true, omitted upstream branches default to "main", every skill
// key has the form <plugin>:<skill>, every row references a declared upstream, every declared
// upstream is referenced, and no skill repeats an (upstream, path, part) tuple. Issue pointers use
// RFC 6901 JSON Pointers into the YAML document and are omitted for whole-document errors.
export function parseUpstreamState(rawYaml: string): ParseUpstreamStateResult {
  const issues: UpstreamStateIssue[] = [];
  const yaml = Result.try((): unknown => parseYaml(rawYaml));
  if (Result.isFailure(yaml)) {
    const message = errorMessage(yaml.failure);
    return {
      ok: false,
      issues: [{ ruleId: "parse/yaml", message: `Unable to parse YAML: ${message}` }],
    };
  }

  const parsed = yaml.success;
  if (!isMapping(parsed)) {
    return {
      ok: false,
      issues: [{ ruleId: "upstream/root", message: "Expected root YAML value to be an object." }],
    };
  }

  for (const key of Object.keys(parsed)) {
    if (!ROOT_KEYS.has(key)) {
      issues.push({
        ruleId: "upstream/unknown-key",
        message: `Unknown top-level key "${key}".`,
        pointer: jsonPointer(key),
      });
    }
  }

  const { upstreams, declaredUpstreams } = parseUpstreams(parsed["upstreams"], issues);
  const { skills, referencedUpstreams } = parseSkills(parsed["skills"], declaredUpstreams, issues);

  for (const repoKey of Object.keys(upstreams)) {
    if (!referencedUpstreams.has(repoKey)) {
      issues.push({
        ruleId: "upstream/unused-upstream",
        message: `Upstream "${repoKey}" is declared but no skill references it.`,
        pointer: jsonPointer("upstreams", repoKey),
      });
    }
  }

  if (issues.length > 0) {
    return { ok: false, issues };
  }

  return { ok: true, state: { upstreams, skills } };
}

function parseUpstreams(
  rawUpstreams: unknown,
  issues: UpstreamStateIssue[],
): { upstreams: Record<string, UpstreamRepo>; declaredUpstreams: Set<string> } {
  const upstreams: Record<string, UpstreamRepo> = {};
  const declaredUpstreams = new Set<string>();
  if (!isMapping(rawUpstreams)) {
    issues.push({
      ruleId: "upstream/upstreams",
      message: 'Expected "upstreams" to be an object.',
      pointer: "/upstreams",
    });
    return { upstreams, declaredUpstreams };
  }

  for (const [repoKey, rawRepo] of Object.entries(rawUpstreams)) {
    declaredUpstreams.add(repoKey);
    const pointer = jsonPointer("upstreams", repoKey);
    if (!isRepoKey(repoKey)) {
      issues.push({
        ruleId: "upstream/repo-key",
        message: `Expected upstream key "${repoKey}" to have the form "<owner>/<repo>".`,
        pointer,
      });
    }

    if (!isMapping(rawRepo)) {
      issues.push({
        ruleId: "upstream/repo",
        message: `Expected upstream "${repoKey}" to be an object.`,
        pointer,
      });
      continue;
    }

    for (const key of Object.keys(rawRepo)) {
      if (!Object.hasOwn(Repo.fields, key)) {
        issues.push({
          ruleId: "upstream/unknown-key",
          message: `Unknown key "${key}" on upstream "${repoKey}".`,
          pointer: jsonPointer("upstreams", repoKey, key),
        });
      }
    }

    const decoded = decodeRepo(rawRepo);
    if (Result.isFailure(decoded)) {
      issues.push(...fieldIssues(decoded.failure, pointer));
    } else {
      const repo = decoded.success;
      upstreams[repoKey] = { ...repo, url: new URL(repo.url).href };
    }
  }

  return { upstreams, declaredUpstreams };
}

function parseSkills(
  rawSkills: unknown,
  declaredUpstreams: ReadonlySet<string>,
  issues: UpstreamStateIssue[],
): { skills: Record<string, AdaptationRow[]>; referencedUpstreams: Set<string> } {
  const skills: Record<string, AdaptationRow[]> = {};
  const referencedUpstreams = new Set<string>();

  if (!isMapping(rawSkills)) {
    issues.push({
      ruleId: "upstream/skills",
      message: 'Expected "skills" to be an object.',
      pointer: "/skills",
    });
    return { skills, referencedUpstreams };
  }

  for (const [skillKey, rawRows] of Object.entries(rawSkills)) {
    const skillPointer = jsonPointer("skills", skillKey);
    if (!isSkillKey(skillKey)) {
      issues.push({
        ruleId: "upstream/skill-key",
        message: `Expected skill key "${skillKey}" to have the form "<plugin>:<skill>".`,
        pointer: skillPointer,
      });
    }

    if (!isRowList(rawRows)) {
      issues.push({
        ruleId: "upstream/rows",
        message: `Expected "${skillKey}" to have a non-empty list of adaptations.`,
        pointer: skillPointer,
      });
      continue;
    }

    const rows: AdaptationRow[] = [];
    const seen = new Set<string>();

    for (const [index, rawRow] of rawRows.entries()) {
      const rowPointer = `${skillPointer}/${index}`;
      const row = parseAdaptationRow(
        rawRow,
        rowPointer,
        declaredUpstreams,
        referencedUpstreams,
        issues,
      );
      if (row === undefined) {
        continue;
      }

      const identity = `${row.upstream}\0${row.path}\0${row.part ?? ""}`;
      if (seen.has(identity)) {
        issues.push({
          ruleId: "upstream/duplicate-adaptation",
          message: `Duplicate adaptation for "${skillKey}" (${row.upstream} ${row.path}${row.part === undefined ? "" : ` (${row.part})`}).`,
          pointer: rowPointer,
        });
        continue;
      }

      seen.add(identity);
      rows.push(row);
    }

    skills[skillKey] = rows;
  }

  return { skills, referencedUpstreams };
}

function parseAdaptationRow(
  rawRow: unknown,
  pointer: string,
  declaredUpstreams: ReadonlySet<string>,
  referencedUpstreams: Set<string>,
  issues: UpstreamStateIssue[],
): AdaptationRow | undefined {
  if (!isMapping(rawRow)) {
    issues.push({
      ruleId: "upstream/row",
      message: "Expected adaptation entry to be an object.",
      pointer,
    });
    return undefined;
  }

  for (const key of Object.keys(rawRow)) {
    if (!Object.hasOwn(Row.fields, key)) {
      issues.push({
        ruleId: "upstream/unknown-key",
        message: `Unknown adaptation key "${key}".`,
        pointer: `${pointer}${jsonPointer(key)}`,
      });
    }
  }

  // A malformed row still references its declared upstream, even when the row cannot be decoded.
  const upstream = rawRow["upstream"];
  const declared = isUpstream(upstream) && declaredUpstreams.has(upstream);
  if (declared) {
    referencedUpstreams.add(upstream);
  } else if (isUpstream(upstream)) {
    issues.push({
      ruleId: "upstream/unknown-upstream",
      message: `Upstream "${upstream}" is not declared under "upstreams".`,
      pointer: `${pointer}/upstream`,
    });
  }

  const decoded = decodeRow(rawRow);
  if (Result.isSuccess(decoded)) {
    return declared ? decoded.success : undefined;
  }
  issues.push(...fieldIssues(decoded.failure, pointer));

  // Preserve duplicate diagnostics when only optional fields failed. The state is already invalid.
  const path = rawRow["path"];
  const cursor = rawRow["cursor"];
  const part = rawRow["part"];
  if (declared && isPath(path) && isCursor(cursor)) {
    return { upstream, path, cursor, ...(isPart(part) ? { part } : {}) };
  }
  return undefined;
}

export function jsonPointer(...segments: ReadonlyArray<string | number>): string {
  return segments
    .map((segment) => `/${String(segment).replaceAll("~", "~0").replaceAll("/", "~1")}`)
    .join("");
}
