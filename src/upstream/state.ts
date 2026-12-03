import { parse as parseYaml } from "yaml";

export type UpstreamTarget = "default-branch" | "latest-tag";
export type AdaptationStatus = "retired";

export type UpstreamRepo = {
  url: string;
  target: UpstreamTarget;
  branch: string;
  notice: string;
};

export type AdaptationRow = {
  upstream: string;
  path: string;
  part?: string;
  cursor: string;
  divergences?: string[];
  status?: AdaptationStatus;
};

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
const UPSTREAM_KEYS = new Set(["url", "target", "branch", "notice"]);
const ROW_KEYS = new Set(["upstream", "path", "part", "cursor", "divergences", "status"]);
const TARGETS = new Set<UpstreamTarget>(["default-branch", "latest-tag"]);
const REPO_KEY_PATTERN = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/u;
const SKILL_KEY_PATTERN = /^[a-z0-9-]+:[a-z0-9-]+$/u;
const SHA_PATTERN = /^[0-9a-f]{40}$/u;
const BRANCH_PATTERN = /^\S+$/u;
const PART_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/u;

// Parses and validates docs/upstream.yaml, collecting every schema and cross-reference issue
// rather than failing fast. On ok: true, omitted upstream branches default to "main", every skill
// key has the form <plugin>:<skill>, every row references a declared upstream, every declared
// upstream is referenced, and no skill repeats an (upstream, path, part) tuple. Issue pointers use
// RFC 6901 JSON Pointers into the YAML document and are omitted for whole-document errors.
export function parseUpstreamState(rawYaml: string): ParseUpstreamStateResult {
  const issues: UpstreamStateIssue[] = [];
  let parsed: unknown;
  try {
    parsed = parseYaml(rawYaml);
  } catch (caught: unknown) {
    const message = caught instanceof Error ? caught.message : String(caught);
    return {
      ok: false,
      issues: [{ ruleId: "parse/yaml", message: `Unable to parse YAML: ${message}` }],
    };
  }

  if (!isPlainObject(parsed)) {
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
  if (!isPlainObject(rawUpstreams)) {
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
    if (!REPO_KEY_PATTERN.test(repoKey)) {
      issues.push({
        ruleId: "upstream/repo-key",
        message: `Expected upstream key "${repoKey}" to have the form "<owner>/<repo>".`,
        pointer,
      });
    }

    if (!isPlainObject(rawRepo)) {
      issues.push({
        ruleId: "upstream/repo",
        message: `Expected upstream "${repoKey}" to be an object.`,
        pointer,
      });
      continue;
    }

    for (const key of Object.keys(rawRepo)) {
      if (!UPSTREAM_KEYS.has(key)) {
        issues.push({
          ruleId: "upstream/unknown-key",
          message: `Unknown key "${key}" on upstream "${repoKey}".`,
          pointer: jsonPointer("upstreams", repoKey, key),
        });
      }
    }

    const url = parseHttpUrl(rawRepo["url"], jsonPointer("upstreams", repoKey, "url"), issues);
    const target = parseTarget(
      rawRepo["target"],
      jsonPointer("upstreams", repoKey, "target"),
      issues,
    );
    const branch = parseBranch(
      rawRepo["branch"],
      jsonPointer("upstreams", repoKey, "branch"),
      issues,
    );
    const notice = parseNotice(
      rawRepo["notice"],
      jsonPointer("upstreams", repoKey, "notice"),
      issues,
    );

    if (url !== undefined && target !== undefined && branch !== undefined && notice !== undefined) {
      upstreams[repoKey] = { url, target, branch, notice };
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

  if (!isPlainObject(rawSkills)) {
    issues.push({
      ruleId: "upstream/skills",
      message: 'Expected "skills" to be an object.',
      pointer: "/skills",
    });
    return { skills, referencedUpstreams };
  }

  for (const [skillKey, rawRows] of Object.entries(rawSkills)) {
    const skillPointer = jsonPointer("skills", skillKey);
    if (!SKILL_KEY_PATTERN.test(skillKey)) {
      issues.push({
        ruleId: "upstream/skill-key",
        message: `Expected skill key "${skillKey}" to have the form "<plugin>:<skill>".`,
        pointer: skillPointer,
      });
    }

    if (!Array.isArray(rawRows) || rawRows.length === 0) {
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
  if (!isPlainObject(rawRow)) {
    issues.push({
      ruleId: "upstream/row",
      message: "Expected adaptation entry to be an object.",
      pointer,
    });
    return undefined;
  }

  for (const key of Object.keys(rawRow)) {
    if (!ROW_KEYS.has(key)) {
      issues.push({
        ruleId: "upstream/unknown-key",
        message: `Unknown adaptation key "${key}".`,
        pointer: `${pointer}${jsonPointer(key)}`,
      });
    }
  }

  const upstream = rawRow["upstream"];
  let validUpstream: string | undefined;
  if (typeof upstream !== "string" || upstream.length === 0) {
    issues.push({
      ruleId: "upstream/field",
      message: 'Expected "upstream" to be a non-empty string.',
      pointer: `${pointer}/upstream`,
    });
  } else if (!declaredUpstreams.has(upstream)) {
    issues.push({
      ruleId: "upstream/unknown-upstream",
      message: `Upstream "${upstream}" is not declared under "upstreams".`,
      pointer: `${pointer}/upstream`,
    });
  } else {
    validUpstream = upstream;
    referencedUpstreams.add(upstream);
  }

  const rowPath = parseRelativePath(rawRow["path"], `${pointer}/path`, issues);
  const part = parseOptionalPart(rawRow["part"], `${pointer}/part`, issues);
  const cursor = parseCursor(rawRow["cursor"], `${pointer}/cursor`, issues);
  const divergences = parseOptionalDivergences(
    rawRow["divergences"],
    `${pointer}/divergences`,
    issues,
  );
  const status = parseOptionalStatus(rawRow["status"], `${pointer}/status`, issues);

  if (validUpstream === undefined || rowPath === undefined || cursor === undefined) {
    return undefined;
  }

  return {
    upstream: validUpstream,
    path: rowPath,
    ...(part === undefined ? {} : { part }),
    cursor,
    ...(divergences === undefined ? {} : { divergences }),
    ...(status === undefined ? {} : { status }),
  };
}

function parseHttpUrl(
  value: unknown,
  pointer: string,
  issues: UpstreamStateIssue[],
): string | undefined {
  if (typeof value !== "string" || value.length === 0 || /\s/u.test(value)) {
    issues.push({
      ruleId: "upstream/url",
      message: 'Expected "url" to be a non-empty http(s) URL without whitespace.',
      pointer,
    });
    return undefined;
  }
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    issues.push({
      ruleId: "upstream/url",
      message: `Expected "url" to be a valid http(s) URL; found "${value}".`,
      pointer,
    });
    return undefined;
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    issues.push({
      ruleId: "upstream/url",
      message: `Expected "url" to use http or https; found "${parsed.protocol}".`,
      pointer,
    });
    return undefined;
  }
  if (parsed.username.length > 0 || parsed.password.length > 0) {
    issues.push({
      ruleId: "upstream/url",
      message: 'Expected "url" to omit username and password credentials.',
      pointer,
    });
    return undefined;
  }
  if (parsed.search.length > 0 || parsed.hash.length > 0) {
    issues.push({
      ruleId: "upstream/url",
      message: 'Expected "url" to omit query and fragment components.',
      pointer,
    });
    return undefined;
  }
  return parsed.href;
}

function parseTarget(
  value: unknown,
  pointer: string,
  issues: UpstreamStateIssue[],
): UpstreamTarget | undefined {
  if (typeof value !== "string" || !TARGETS.has(value as UpstreamTarget)) {
    issues.push({
      ruleId: "upstream/target",
      message: `Expected "target" to be one of: ${[...TARGETS].join(", ")}.`,
      pointer,
    });
    return undefined;
  }
  return value as UpstreamTarget;
}

function parseBranch(
  value: unknown,
  pointer: string,
  issues: UpstreamStateIssue[],
): string | undefined {
  if (value === undefined) {
    return "main";
  }
  if (typeof value !== "string" || !BRANCH_PATTERN.test(value)) {
    issues.push({
      ruleId: "upstream/branch",
      message: 'Expected "branch" to be a non-empty branch name without whitespace.',
      pointer,
    });
    return undefined;
  }
  return value;
}

function parseNotice(
  value: unknown,
  pointer: string,
  issues: UpstreamStateIssue[],
): string | undefined {
  if (typeof value !== "string" || value.trim().length === 0) {
    issues.push({
      ruleId: "upstream/notice",
      message: 'Expected "notice" to be a non-empty license notice string.',
      pointer,
    });
    return undefined;
  }
  return value;
}

function parseRelativePath(
  value: unknown,
  pointer: string,
  issues: UpstreamStateIssue[],
): string | undefined {
  if (
    typeof value !== "string" ||
    value.length === 0 ||
    value.startsWith("/") ||
    value.endsWith("/") ||
    value.includes("\\") ||
    /\s/u.test(value) ||
    value.split("/").some((segment) => segment.length === 0 || segment === "." || segment === "..")
  ) {
    issues.push({
      ruleId: "upstream/path",
      message: 'Expected "path" to be a clean relative path without leading/trailing slashes.',
      pointer,
    });
    return undefined;
  }
  return value;
}

function parseOptionalPart(
  value: unknown,
  pointer: string,
  issues: UpstreamStateIssue[],
): string | undefined {
  if (value === undefined) {
    return undefined;
  }
  if (typeof value !== "string" || !PART_PATTERN.test(value)) {
    issues.push({
      ruleId: "upstream/part",
      message: 'Expected "part" to be a lowercase kebab-case label when provided.',
      pointer,
    });
    return undefined;
  }
  return value;
}

function parseCursor(
  value: unknown,
  pointer: string,
  issues: UpstreamStateIssue[],
): string | undefined {
  if (typeof value !== "string" || !SHA_PATTERN.test(value)) {
    issues.push({
      ruleId: "upstream/cursor",
      message: 'Expected "cursor" to be a 40-character lowercase hex commit SHA.',
      pointer,
    });
    return undefined;
  }
  return value;
}

function parseOptionalDivergences(
  value: unknown,
  pointer: string,
  issues: UpstreamStateIssue[],
): string[] | undefined {
  if (value === undefined) {
    return undefined;
  }
  if (!Array.isArray(value) || value.length === 0) {
    issues.push({
      ruleId: "upstream/divergences",
      message: 'Expected "divergences" to be a non-empty list of strings when provided.',
      pointer,
    });
    return undefined;
  }
  const items: string[] = [];
  for (const [index, entry] of value.entries()) {
    if (typeof entry !== "string" || entry.trim().length === 0) {
      issues.push({
        ruleId: "upstream/divergences",
        message: `Expected "divergences[${index}]" to be a non-empty string.`,
        pointer: `${pointer}/${index}`,
      });
      continue;
    }
    items.push(entry);
  }
  return items;
}

function parseOptionalStatus(
  value: unknown,
  pointer: string,
  issues: UpstreamStateIssue[],
): AdaptationStatus | undefined {
  if (value === undefined) {
    return undefined;
  }
  if (value !== "retired") {
    issues.push({
      ruleId: "upstream/status",
      message: 'Expected "status" to be "retired" when provided.',
      pointer,
    });
    return undefined;
  }
  return value;
}

export function jsonPointer(...segments: ReadonlyArray<string | number>): string {
  return segments
    .map((segment) => `/${String(segment).replaceAll("~", "~0").replaceAll("/", "~1")}`)
    .join("");
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
