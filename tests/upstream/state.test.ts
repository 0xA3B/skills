import { describe, expect, it } from "vitest";

import { parseUpstreamState } from "../../src/upstream/index.ts";

const SHA_A = "5863806dd4e15c63174bee4e7515a4256792ecfa";
const SHA_B = "bc697d0a5a163cec979e362b601e36f5616083fd";

const VALID_YAML = `
upstreams:
  acme/skills:
    url: https://GitHub.COM/acme/skills.git
    target: latest-tag
    notice: |
      Apache-2.0 Notice
      Copyright 2026 Acme Corp
  other/plugins:
    url: https://github.com/other/plugins.git
    target: default-branch
    branch: master
    notice: |
      MIT License
      Copyright (c) 2026 Other Author

skills:
  demo:alpha:
    - upstream: acme/skills
      path: skills/alpha
      cursor: ${SHA_A}
      divergences:
        - keeps local naming
        - drops tracker integration
  demo:beta:
    - upstream: acme/skills
      path: skills/shared
      part: rules
      cursor: ${SHA_A}
    - upstream: acme/skills
      path: skills/shared
      part: examples
      cursor: ${SHA_A}
    - upstream: other/plugins
      path: plugins/beta
      part: patterns
      cursor: ${SHA_B}
      status: retired
`;

function issueLocations(rawYaml: string): Array<{ ruleId: string; pointer?: string }> {
  const result = parseUpstreamState(rawYaml);
  return result.ok
    ? []
    : result.issues.map(({ ruleId, pointer }) => ({
        ruleId,
        ...(pointer === undefined ? {} : { pointer }),
      }));
}

describe("parseUpstreamState", () => {
  it("parses valid upstream state with defaults, divergences lists, parts, and retired rows", () => {
    const result = parseUpstreamState(VALID_YAML);

    expect(result).toStrictEqual({
      ok: true,
      state: {
        upstreams: {
          "acme/skills": {
            url: "https://github.com/acme/skills.git",
            target: "latest-tag",
            branch: "main",
            notice: "Apache-2.0 Notice\nCopyright 2026 Acme Corp\n",
          },
          "other/plugins": {
            url: "https://github.com/other/plugins.git",
            target: "default-branch",
            branch: "master",
            notice: "MIT License\nCopyright (c) 2026 Other Author\n",
          },
        },
        skills: {
          "demo:alpha": [
            {
              upstream: "acme/skills",
              path: "skills/alpha",
              cursor: SHA_A,
              divergences: ["keeps local naming", "drops tracker integration"],
            },
          ],
          "demo:beta": [
            {
              upstream: "acme/skills",
              path: "skills/shared",
              part: "rules",
              cursor: SHA_A,
            },
            {
              upstream: "acme/skills",
              path: "skills/shared",
              part: "examples",
              cursor: SHA_A,
            },
            {
              upstream: "other/plugins",
              path: "plugins/beta",
              part: "patterns",
              cursor: SHA_B,
              status: "retired",
            },
          ],
        },
      },
    });
  });

  it.each([SHA_A.slice(1), `${SHA_A}0`, SHA_A.toUpperCase()])("rejects cursor %s", (cursor) => {
    expect(issueLocations(VALID_YAML.replace(SHA_A, cursor))).toStrictEqual([
      { ruleId: "upstream/cursor", pointer: "/skills/demo:alpha/0/cursor" },
    ]);
  });

  it("reports an empty upstream field at the affected row", () => {
    expect(
      issueLocations(VALID_YAML.replace("upstream: acme/skills", 'upstream: ""')),
    ).toStrictEqual([{ ruleId: "upstream/field", pointer: "/skills/demo:alpha/0/upstream" }]);
  });

  it("reports malformed YAML and non-object roots without pointers", () => {
    expect(issueLocations("upstreams: [unclosed\n")).toStrictEqual([{ ruleId: "parse/yaml" }]);
    expect(issueLocations("- not-an-object\n")).toStrictEqual([{ ruleId: "upstream/root" }]);
  });

  it("rejects unknown root/upstream keys and invalid upstream fields with escaped RFC 6901 pointers", () => {
    expect(
      issueLocations(`
extra: true
upstreams:
  not-a-repo:
    url: ssh://github.com/acme/skills.git
    target: nightly
    branch: "bad branch"
    notice: "   "
    bonus: 1
  acme/with-query:
    url: https://github.com/acme/with-query.git?ref=main#top
    target: latest-tag
    notice: MIT License
  acme/with-creds:
    url: https://token@github.com/acme/with-creds.git
    target: latest-tag
    notice: MIT License
  acme/with-space:
    url: "https://github.com/acme/with space.git"
    target: latest-tag
    notice: MIT License
skills:
  demo:alpha:
    - upstream: not-a-repo
      path: skills/alpha
      cursor: ${SHA_A}
    - upstream: acme/with-query
      path: skills/beta
      cursor: ${SHA_A}
    - upstream: acme/with-creds
      path: skills/gamma
      cursor: ${SHA_A}
    - upstream: acme/with-space
      path: skills/delta
      cursor: ${SHA_A}
`),
    ).toStrictEqual([
      { ruleId: "upstream/unknown-key", pointer: "/extra" },
      { ruleId: "upstream/repo-key", pointer: "/upstreams/not-a-repo" },
      { ruleId: "upstream/unknown-key", pointer: "/upstreams/not-a-repo/bonus" },
      { ruleId: "upstream/url", pointer: "/upstreams/not-a-repo/url" },
      { ruleId: "upstream/target", pointer: "/upstreams/not-a-repo/target" },
      { ruleId: "upstream/branch", pointer: "/upstreams/not-a-repo/branch" },
      { ruleId: "upstream/notice", pointer: "/upstreams/not-a-repo/notice" },
      { ruleId: "upstream/url", pointer: "/upstreams/acme~1with-query/url" },
      { ruleId: "upstream/url", pointer: "/upstreams/acme~1with-creds/url" },
      { ruleId: "upstream/url", pointer: "/upstreams/acme~1with-space/url" },
    ]);
  });

  it("rejects slash skill keys, empty adaptation lists, bad row fields, and legacy divergence key", () => {
    expect(
      issueLocations(`
upstreams:
  acme/skills:
    url: https://github.com/acme/skills.git
    target: latest-tag
    notice: MIT License
skills:
  demo/alpha: []
  demo:beta:
    - upstream: missing/repo
      path: /leading/slash
      part: ""
      cursor: not-a-sha
      divergence: old single string
      divergences: []
      status: active
`),
    ).toStrictEqual([
      { ruleId: "upstream/skill-key", pointer: "/skills/demo~1alpha" },
      { ruleId: "upstream/rows", pointer: "/skills/demo~1alpha" },
      { ruleId: "upstream/unknown-key", pointer: "/skills/demo:beta/0/divergence" },
      { ruleId: "upstream/unknown-upstream", pointer: "/skills/demo:beta/0/upstream" },
      { ruleId: "upstream/path", pointer: "/skills/demo:beta/0/path" },
      { ruleId: "upstream/part", pointer: "/skills/demo:beta/0/part" },
      { ruleId: "upstream/cursor", pointer: "/skills/demo:beta/0/cursor" },
      { ruleId: "upstream/divergences", pointer: "/skills/demo:beta/0/divergences" },
      { ruleId: "upstream/status", pointer: "/skills/demo:beta/0/status" },
      { ruleId: "upstream/unused-upstream", pointer: "/upstreams/acme~1skills" },
    ]);
  });

  it("rejects unsafe paths, non-kebab parts, and blank divergence entries", () => {
    expect(
      issueLocations(`
upstreams:
  acme/skills:
    url: https://github.com/acme/skills.git
    target: latest-tag
    notice: MIT License
skills:
  demo:alpha:
    - upstream: acme/skills
      path: ../escape
      part: "line1\\nline2"
      cursor: ${SHA_A}
      divergences:
        - valid note
        - "   "
    - upstream: acme/skills
      path: skills\\windows
      part: "[base](https://example.com)"
      cursor: ${SHA_A}
    - upstream: acme/skills
      path: skills/with space
      cursor: ${SHA_A}
    - upstream: acme/skills
      path: skills/./dot
      cursor: ${SHA_A}
`),
    ).toStrictEqual([
      { ruleId: "upstream/path", pointer: "/skills/demo:alpha/0/path" },
      { ruleId: "upstream/part", pointer: "/skills/demo:alpha/0/part" },
      { ruleId: "upstream/divergences", pointer: "/skills/demo:alpha/0/divergences/1" },
      { ruleId: "upstream/path", pointer: "/skills/demo:alpha/1/path" },
      { ruleId: "upstream/part", pointer: "/skills/demo:alpha/1/part" },
      { ruleId: "upstream/path", pointer: "/skills/demo:alpha/2/path" },
      { ruleId: "upstream/path", pointer: "/skills/demo:alpha/3/path" },
    ]);
  });

  it("rejects duplicate adaptations within one skill and unused upstreams", () => {
    expect(
      issueLocations(`
upstreams:
  acme/skills:
    url: https://github.com/acme/skills.git
    target: latest-tag
    notice: MIT License
  unused/repo:
    url: https://github.com/unused/repo.git
    target: default-branch
    notice: MIT License
skills:
  demo:alpha:
    - upstream: acme/skills
      path: skills/alpha
      cursor: ${SHA_A}
    - upstream: acme/skills
      path: skills/alpha
      cursor: ${SHA_B}
`),
    ).toStrictEqual([
      { ruleId: "upstream/duplicate-adaptation", pointer: "/skills/demo:alpha/1" },
      { ruleId: "upstream/unused-upstream", pointer: "/upstreams/unused~1repo" },
    ]);
  });

  it("reports invalid optional fields without losing duplicate or upstream references", () => {
    expect(
      parseUpstreamState(`
upstreams:
  acme/skills:
    url: https://github.com/acme/skills.git
    target: latest-tag
    notice: MIT License
skills:
  demo:alpha:
    - upstream: acme/skills
      path: skills/alpha
      cursor: ${SHA_A}
      status: active
    - upstream: acme/skills
      path: skills/alpha
      cursor: ${SHA_B}
      divergences: ["", null]
`),
    ).toStrictEqual({
      ok: false,
      issues: [
        {
          ruleId: "upstream/status",
          pointer: "/skills/demo:alpha/0/status",
          message: 'Expected "status" to be "retired" when provided.',
        },
        {
          ruleId: "upstream/divergences",
          pointer: "/skills/demo:alpha/1/divergences/0",
          message: 'Expected "divergences[0]" to be a non-empty string.',
        },
        {
          ruleId: "upstream/divergences",
          pointer: "/skills/demo:alpha/1/divergences/1",
          message: 'Expected "divergences[1]" to be a non-empty string.',
        },
        {
          ruleId: "upstream/duplicate-adaptation",
          pointer: "/skills/demo:alpha/1",
          message: 'Duplicate adaptation for "demo:alpha" (acme/skills skills/alpha).',
        },
      ],
    });
  });
});
