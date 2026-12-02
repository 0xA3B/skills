// Validates the upstream sync state in docs/upstream.yaml against the repository and the plugins'
// third-party notices. The file is maintained by hand and by the repo-local sync-upstream skill, so
// these checks catch a stale skill key, an undeclared upstream, a malformed cursor, a repeated
// adaptation, sync state left in skill frontmatter, or a notice that disagrees with the state.

import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";
import { parse as parseYaml } from "yaml";

const repoRoot = path.resolve(import.meta.dirname, "..", "..");
const pluginsRoot = path.join(repoRoot, "plugins");
const sha = /^[0-9a-f]{40}$/;
const targets = new Set(["default-branch", "latest-tag"]);
const rowKeys = new Set(["upstream", "path", "part", "cursor", "divergence", "status"]);
const noticeSection = /^## (?<upstream>\S+\/\S+)$/;
const noticeItem =
  /^- `(?<skill>[a-z0-9-]+)`: https:\/\/github\.com\/(?<repo>[^/\s]+\/[^/\s]+)\/tree\/main\/(?<path>\S+)$/;
const syncKey = /^\s+(?<key>original_\w+|\w*adapted_from|\w*upstream_\w+):/m;

type Row = Record<string, unknown> & { upstream: string; path: string; cursor: string };
type State = {
  upstreams: Record<string, Record<string, unknown>>;
  skills: Record<string, Row[]>;
};
type Notices = { entries: string[]; misplaced: string[]; unlicensed: string[] };

const state = parseYaml(
  readFileSync(path.join(repoRoot, "docs", "upstream.yaml"), "utf8"),
) as State;
const rows = Object.entries(state.skills).flatMap(([key, list]) =>
  list.map((row) => ({ key, row })),
);
const plugins = readdirSync(pluginsRoot, { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name)
  .sort();
const skillFiles = plugins
  .flatMap((plugin) => {
    const skillsDir = path.join(pluginsRoot, plugin, "skills");
    if (!existsSync(skillsDir)) return [];
    return readdirSync(skillsDir).map((skill) => path.join(skillsDir, skill, "SKILL.md"));
  })
  .filter((file) => existsSync(file))
  .map((file) => path.relative(repoRoot, file));

function frontmatter(skillFile: string): string {
  const text = readFileSync(path.join(repoRoot, skillFile), "utf8");
  return text.slice(4, text.indexOf("\n---\n", 4));
}

// The formatter wraps a long list item onto indented continuation lines, so join them back to their
// item before matching.
function noticeLines(file: string): string[] {
  const lines: string[] = [];
  for (const line of readFileSync(file, "utf8").split("\n")) {
    const last = lines.at(-1);
    if (line.startsWith("  ") && last?.startsWith("- ")) {
      lines[lines.length - 1] = `${last} ${line.trim()}`;
    } else {
      lines.push(line);
    }
  }
  return lines;
}

// Returns the notices' adapted-skill entries, the entries linking outside their section's upstream,
// and the sections that carry no license notice.
function readNotices(file: string): Notices {
  const entries: string[] = [];
  const misplaced: string[] = [];
  const sections = new Map<string, string>();
  let section: string | undefined;
  for (const line of noticeLines(file)) {
    const heading = noticeSection.exec(line)?.groups?.["upstream"];
    if (heading) {
      section = heading;
      sections.set(section, "");
    } else if (section !== undefined) {
      sections.set(section, `${sections.get(section)}${line}\n`);
      const item = noticeItem.exec(line)?.groups;
      if (item) {
        entries.push(`${section} ${item["skill"]} ${item["path"]}`);
        if (item["repo"] !== section) misplaced.push(`${item["skill"]} links ${item["repo"]}`);
      }
    }
  }
  const unlicensed = [...sections]
    .filter(([, text]) => !text.includes("Copyright (c)") || !text.includes("Permission is hereby"))
    .map(([upstream]) => upstream);
  return { entries: entries.sort(), misplaced, unlicensed };
}

describe("docs/upstream.yaml", () => {
  it("has only the known sections", () => {
    expect(Object.keys(state).sort()).toStrictEqual(["skills", "upstreams"]);
  });

  it.each(Object.entries(state.upstreams))("declares %s with a url and target", (_, upstream) => {
    expect(Object.keys(upstream).sort()).toStrictEqual(["target", "url"]);
    expect(targets.has(String(upstream["target"]))).toBe(true);
  });

  it.each(Object.keys(state.skills))("keys %s to a plugin skill", (key) => {
    expect(key).toMatch(/^[a-z0-9-]+\/[a-z0-9-]+$/);
    const [plugin = "", skill = ""] = key.split("/");
    expect(existsSync(path.join(pluginsRoot, plugin, "skills", skill, "SKILL.md"))).toBe(true);
  });

  it.each(rows)("records a well-formed adaptation for $key", ({ row }) => {
    expect(Object.keys(row).filter((field) => !rowKeys.has(field))).toStrictEqual([]);
    expect(Object.hasOwn(state.upstreams, row.upstream)).toBe(true);
    expect(row.path).toBeTypeOf("string");
    expect(row.cursor).toMatch(sha);
    expect(row["status"] ?? "retired").toBe("retired");
  });

  it("repeats no adaptation within a skill", () => {
    const repeated = Object.entries(state.skills).filter(([, list]) => {
      const identities = list.map((row) => `${row.upstream} ${row.path} ${String(row["part"])}`);
      return new Set(identities).size !== identities.length;
    });
    expect(repeated.map(([key]) => key)).toStrictEqual([]);
  });
});

describe("plugin skills", () => {
  it.each(skillFiles)("keep attribution and sync keys out of %s frontmatter", (skillFile) => {
    expect(frontmatter(skillFile)).not.toMatch(syncKey);
  });

  it.each(plugins)("ship third-party notices that match the state for %s", (plugin) => {
    const recorded = rows
      .filter(({ key }) => key.split("/")[0] === plugin)
      .map(({ key, row }) => `${row.upstream} ${key.split("/")[1]} ${row.path}`)
      .sort();
    const notices = path.join(pluginsRoot, plugin, "THIRD_PARTY_NOTICES.md");
    const actual = existsSync(notices) ? readNotices(notices) : null;
    const expected = recorded.length ? { entries: recorded, misplaced: [], unlicensed: [] } : null;
    expect(actual).toStrictEqual(expected);
  });
});
