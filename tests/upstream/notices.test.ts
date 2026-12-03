import { existsSync } from "node:fs";
import { chmod, link, mkdir, mkdtemp, readFile, symlink, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { describe, expect, it } from "vitest";

import {
  comparePluginNotice,
  syncThirdPartyNotices,
  type UpstreamState,
} from "../../src/upstream/index.js";
import { renderThirdPartyNotices } from "../../src/upstream/notices.js";
import { runNoticesGenerate } from "../../src/upstream/runner.js";

const SHA = "5863806dd4e15c63174bee4e7515a4256792ecfa";

describe("renderThirdPartyNotices", () => {
  it("renders sorted sections and skills, part-before-path order, retired entries, wrapped URLs, and safe fences", () => {
    const state: UpstreamState = {
      upstreams: {
        "zeta/repo": {
          url: "https://github.com/zeta/repo.git/",
          target: "latest-tag",
          branch: "main",
          notice: "MIT License\r\n\r\nCopyright (c) 2026 Zeta\r\n",
        },
        "alpha/repo": {
          url: "https://github.com/alpha/repo.git",
          target: "default-branch",
          branch: "master",
          notice: "Custom Notice\n```example```\n",
        },
      },
      skills: {
        "demo:long-skill-name": [
          {
            upstream: "zeta/repo",
            path: "skills/very/long/directory/path/that/pushes/this/bullet/past/one/hundred/columns",
            cursor: SHA,
          },
        ],
        "demo:zeta": [
          {
            upstream: "alpha/repo",
            path: "skills/aaa-retired",
            cursor: SHA,
            status: "retired",
          },
        ],
        "demo:layered": [
          {
            upstream: "alpha/repo",
            path: "skills/a",
            part: "layers",
            cursor: SHA,
          },
          {
            upstream: "alpha/repo",
            path: "skills/z",
            part: "base",
            cursor: SHA,
          },
        ],
        "other:untouched": [
          {
            upstream: "zeta/repo",
            path: "skills/other",
            cursor: SHA,
          },
        ],
      },
    };

    const rendered = renderThirdPartyNotices(state, "demo");
    expect(rendered).toBe(
      [
        "# Third-party notices",
        "",
        "This plugin adapts material from the sources below. Each section lists the adapted skills and",
        "carries the source's license notice.",
        "",
        "## alpha/repo",
        "",
        "Adapted skills:",
        "",
        "- `layered` (base): https://github.com/alpha/repo/tree/master/skills/z",
        "- `layered` (layers): https://github.com/alpha/repo/tree/master/skills/a",
        "- `zeta`: https://github.com/alpha/repo/tree/master/skills/aaa-retired",
        "",
        "````text",
        "Custom Notice",
        "```example```",
        "````",
        "",
        "## zeta/repo",
        "",
        "Adapted skills:",
        "",
        "- `long-skill-name`:",
        "  https://github.com/zeta/repo/tree/main/skills/very/long/directory/path/that/pushes/this/bullet/past/one/hundred/columns",
        "",
        "```text",
        "MIT License",
        "",
        "Copyright (c) 2026 Zeta",
        "```",
        "",
      ].join("\n"),
    );

    expect(renderThirdPartyNotices(state, "unadapted")).toBeUndefined();
  });

  it("percent-encodes special URL characters in branch and path segments while preserving slashes", () => {
    const state: UpstreamState = {
      upstreams: {
        "acme/repo": {
          url: "https://github.com/acme/repo.git",
          target: "default-branch",
          branch: "release/v1#rc?1",
          notice: "MIT License",
        },
      },
      skills: {
        "demo:encoded": [
          {
            upstream: "acme/repo",
            path: "skills/c#/v1?draft",
            cursor: SHA,
          },
        ],
      },
    };

    expect(renderThirdPartyNotices(state, "demo")).toContain(
      "- `encoded`: https://github.com/acme/repo/tree/release/v1%23rc%3F1/skills/c%23/v1%3Fdraft",
    );
  });
});

describe("syncThirdPartyNotices and CLI", () => {
  async function writeRepoFixture(repoRoot: string, upstreamYaml?: string): Promise<void> {
    if (upstreamYaml !== undefined) {
      await mkdir(path.join(repoRoot, "docs"), { recursive: true });
      await writeFile(path.join(repoRoot, "docs", "upstream.yaml"), upstreamYaml, "utf8");
    }
    await mkdir(path.join(repoRoot, "plugins", "alpha", "skills", "one"), { recursive: true });
    await writeFile(
      path.join(repoRoot, "plugins", "alpha", "skills", "one", "SKILL.md"),
      "---\nname: one\n---\n# One\n",
      "utf8",
    );
    await mkdir(path.join(repoRoot, "plugins", "beta", "skills", "two"), { recursive: true });
    await writeFile(
      path.join(repoRoot, "plugins", "beta", "skills", "two", "SKILL.md"),
      "---\nname: two\n---\n# Two\n",
      "utf8",
    );
  }

  it("overwrites stale notices, removes unexpected notices, and reports unchanged on rerun via CLI", async () => {
    const repoRoot = await mkdtemp(path.join(os.tmpdir(), "upstream-sync-"));
    await writeRepoFixture(
      repoRoot,
      `upstreams:
  acme/skills:
    url: https://github.com/acme/skills.git
    target: latest-tag
    notice: |
      MIT License

      Copyright (c) 2026 Acme
skills:
  alpha:one:
    - upstream: acme/skills
      path: skills/one
      cursor: ${SHA}
`,
    );
    const alphaNotice = path.join(repoRoot, "plugins", "alpha", "THIRD_PARTY_NOTICES.md");
    const betaNotice = path.join(repoRoot, "plugins", "beta", "THIRD_PARTY_NOTICES.md");
    await writeFile(alphaNotice, "# stale alpha\n", "utf8");
    await writeFile(betaNotice, "# stale beta\n", "utf8");

    const firstLogs: string[] = [];
    const firstErrors: string[] = [];
    const firstExit = await runNoticesGenerate([], {
      cwd: repoRoot,
      log: (line) => firstLogs.push(line),
      error: (line) => firstErrors.push(line),
    });
    expect(firstExit).toBe(0);
    expect(firstErrors).toStrictEqual([]);
    expect(firstLogs).toStrictEqual([
      "Updated plugins/alpha/THIRD_PARTY_NOTICES.md",
      "Removed plugins/beta/THIRD_PARTY_NOTICES.md",
    ]);
    expect(existsSync(betaNotice)).toBe(false);
    expect(await readFile(alphaNotice, "utf8")).toContain(
      "- `one`: https://github.com/acme/skills/tree/main/skills/one",
    );

    const secondLogs: string[] = [];
    const secondErrors: string[] = [];
    const secondExit = await runNoticesGenerate([], {
      cwd: repoRoot,
      log: (line) => secondLogs.push(line),
      error: (line) => secondErrors.push(line),
    });
    expect(secondExit).toBe(0);
    expect(secondErrors).toStrictEqual([]);
    expect(secondLogs).toStrictEqual([
      "Third-party notices are up to date (1 file(s) checked, 0 changed).",
    ]);
  });

  it("creates missing notices via syncThirdPartyNotices", async () => {
    const repoRoot = await mkdtemp(path.join(os.tmpdir(), "upstream-create-"));
    await writeRepoFixture(
      repoRoot,
      `upstreams:
  acme/skills:
    url: https://github.com/acme/skills.git
    target: latest-tag
    notice: MIT License
skills:
  alpha:one:
    - upstream: acme/skills
      path: skills/one
      cursor: ${SHA}
`,
    );

    const result = await syncThirdPartyNotices(repoRoot);
    expect(result).toStrictEqual({
      ok: true,
      updated: ["plugins/alpha/THIRD_PARTY_NOTICES.md"],
      removed: [],
      unchanged: [],
    });
  });

  it("refuses to modify notices when docs/upstream.yaml is missing, malformed, or names a missing skill", async () => {
    const missingStateRepo = await mkdtemp(path.join(os.tmpdir(), "upstream-missing-"));
    await writeRepoFixture(missingStateRepo);
    const existingNotice = path.join(
      missingStateRepo,
      "plugins",
      "alpha",
      "THIRD_PARTY_NOTICES.md",
    );
    await writeFile(existingNotice, "# keep me\n", "utf8");

    const missingErrors: string[] = [];
    const missingExit = await runNoticesGenerate([], {
      cwd: missingStateRepo,
      log: () => undefined,
      error: (line) => missingErrors.push(line),
    });
    expect(missingExit).toBe(1);
    expect(missingErrors).toStrictEqual([
      "Unable to generate third-party notices from docs/upstream.yaml:",
      "- upstream/read docs/upstream.yaml: Unable to read docs/upstream.yaml: file does not exist.",
    ]);
    expect(await readFile(existingNotice, "utf8")).toBe("# keep me\n");

    const malformedRepo = await mkdtemp(path.join(os.tmpdir(), "upstream-malformed-"));
    await writeRepoFixture(malformedRepo, "upstreams: [unclosed\n");
    const malformedErrors: string[] = [];
    const malformedExit = await runNoticesGenerate([], {
      cwd: malformedRepo,
      log: () => undefined,
      error: (line) => malformedErrors.push(line),
    });
    expect(malformedExit).toBe(1);
    expect(malformedErrors[1]).toMatch(
      /^- parse\/yaml docs\/upstream\.yaml: Unable to parse YAML:/u,
    );

    const missingSkillRepo = await mkdtemp(path.join(os.tmpdir(), "upstream-missing-skill-"));
    await writeRepoFixture(
      missingSkillRepo,
      `upstreams:
  acme/skills:
    url: https://github.com/acme/skills.git
    target: latest-tag
    notice: MIT License
skills:
  alpha:missing:
    - upstream: acme/skills
      path: skills/missing
      cursor: ${SHA}
`,
    );

    const logs: string[] = [];
    const errors: string[] = [];
    const exitCode = await runNoticesGenerate([], {
      cwd: missingSkillRepo,
      log: (line) => logs.push(line),
      error: (line) => errors.push(line),
    });

    expect(exitCode).toBe(1);
    expect(logs).toStrictEqual([]);
    expect(errors.join("\n")).toContain(
      "upstream/missing-skill docs/upstream.yaml/skills/alpha:missing",
    );
    expect(
      existsSync(path.join(missingSkillRepo, "plugins", "alpha", "THIRD_PARTY_NOTICES.md")),
    ).toBe(false);
  });

  it("refuses to write through a symlinked THIRD_PARTY_NOTICES.md and leaves its target untouched", async () => {
    const repoRoot = await mkdtemp(path.join(os.tmpdir(), "upstream-symlink-"));
    const outsideTarget = path.join(
      await mkdtemp(path.join(os.tmpdir(), "upstream-outside-")),
      "secret.txt",
    );
    await writeFile(outsideTarget, "original outside content\n", "utf8");
    await writeRepoFixture(
      repoRoot,
      `upstreams:
  acme/skills:
    url: https://github.com/acme/skills.git
    target: latest-tag
    notice: MIT License
skills:
  alpha:one:
    - upstream: acme/skills
      path: skills/one
      cursor: ${SHA}
`,
    );
    await symlink(outsideTarget, path.join(repoRoot, "plugins", "alpha", "THIRD_PARTY_NOTICES.md"));

    const errors: string[] = [];
    const exitCode = await runNoticesGenerate([], {
      cwd: repoRoot,
      log: () => undefined,
      error: (line) => errors.push(line),
    });

    expect(exitCode).toBe(1);
    expect(errors.join("\n")).toContain("upstream/unsafe-notice-path");
    expect(await readFile(outsideTarget, "utf8")).toBe("original outside content\n");
  });

  it("writes no notice when another plugin's notice is refused", async () => {
    const repoRoot = await mkdtemp(path.join(os.tmpdir(), "upstream-refuse-all-"));
    const outsideTarget = path.join(
      await mkdtemp(path.join(os.tmpdir(), "upstream-outside-")),
      "notice.md",
    );
    await writeFile(outsideTarget, "outside\n", "utf8");
    await writeRepoFixture(
      repoRoot,
      `upstreams:
  acme/skills:
    url: https://github.com/acme/skills.git
    target: latest-tag
    notice: MIT License
skills:
  alpha:one:
    - upstream: acme/skills
      path: skills/one
      cursor: ${SHA}
`,
    );
    // alpha sorts first and needs its notice written; beta's notice is the unsafe one.
    await symlink(outsideTarget, path.join(repoRoot, "plugins", "beta", "THIRD_PARTY_NOTICES.md"));

    const result = await syncThirdPartyNotices(repoRoot);

    expect(result).toMatchObject({ ok: false });
    expect(existsSync(path.join(repoRoot, "plugins", "alpha", "THIRD_PARTY_NOTICES.md"))).toBe(
      false,
    );
  });

  it("refuses a symlinked docs/upstream.yaml and replaces hard-linked notices atomically", async () => {
    const symlinkStateRepo = await mkdtemp(path.join(os.tmpdir(), "upstream-state-symlink-"));
    const outsideYaml = path.join(
      await mkdtemp(path.join(os.tmpdir(), "upstream-state-outside-")),
      "upstream.yaml",
    );
    await writeFile(outsideYaml, "upstreams: {}\nskills: {}\n", "utf8");
    await writeRepoFixture(symlinkStateRepo);
    await mkdir(path.join(symlinkStateRepo, "docs"), { recursive: true });
    await symlink(outsideYaml, path.join(symlinkStateRepo, "docs", "upstream.yaml"));

    const symlinkErrors: string[] = [];
    const symlinkExit = await runNoticesGenerate([], {
      cwd: symlinkStateRepo,
      log: () => undefined,
      error: (line) => symlinkErrors.push(line),
    });
    expect(symlinkExit).toBe(1);
    expect(symlinkErrors.join("\n")).toContain("upstream/read");

    const hardlinkRepo = await mkdtemp(path.join(os.tmpdir(), "upstream-hardlink-"));
    const outsideHardlinkTarget = path.join(
      await mkdtemp(path.join(os.tmpdir(), "upstream-hardlink-outside-")),
      "linked.txt",
    );
    await writeFile(outsideHardlinkTarget, "keep hardlink target intact\n", "utf8");
    await writeRepoFixture(
      hardlinkRepo,
      `upstreams:
  acme/skills:
    url: https://github.com/acme/skills.git
    target: latest-tag
    notice: MIT License
skills:
  alpha:one:
    - upstream: acme/skills
      path: skills/one
      cursor: ${SHA}
`,
    );
    const noticePath = path.join(hardlinkRepo, "plugins", "alpha", "THIRD_PARTY_NOTICES.md");
    await link(outsideHardlinkTarget, noticePath);

    const hardlinkResult = await syncThirdPartyNotices(hardlinkRepo);
    expect(hardlinkResult).toStrictEqual({
      ok: true,
      updated: ["plugins/alpha/THIRD_PARTY_NOTICES.md"],
      removed: [],
      unchanged: [],
    });
    expect(await readFile(outsideHardlinkTarget, "utf8")).toBe("keep hardlink target intact\n");
    expect(await readFile(noticePath, "utf8")).toContain(
      "- `one`: https://github.com/acme/skills/tree/main/skills/one",
    );
  });

  it("refuses symlinked docs/ or plugins/ ancestors and symlinked plugin entries while ignoring regular files in plugins/", async () => {
    const symlinkDocsRepo = await mkdtemp(path.join(os.tmpdir(), "upstream-docs-symlink-"));
    const externalDocs = await mkdtemp(path.join(os.tmpdir(), "upstream-docs-outside-"));
    await writeFile(
      path.join(externalDocs, "upstream.yaml"),
      "upstreams: {}\nskills: {}\n",
      "utf8",
    );
    await symlink(externalDocs, path.join(symlinkDocsRepo, "docs"));

    const docsErrors: string[] = [];
    const docsExit = await runNoticesGenerate([], {
      cwd: symlinkDocsRepo,
      log: () => undefined,
      error: (line) => docsErrors.push(line),
    });
    expect(docsExit).toBe(1);
    expect(docsErrors.join("\n")).toContain("upstream/read");

    const symlinkPluginsRootRepo = await mkdtemp(
      path.join(os.tmpdir(), "upstream-plugins-root-symlink-"),
    );
    const externalPlugins = await mkdtemp(path.join(os.tmpdir(), "upstream-plugins-outside-"));
    await mkdir(path.join(symlinkPluginsRootRepo, "docs"), { recursive: true });
    await writeFile(
      path.join(symlinkPluginsRootRepo, "docs", "upstream.yaml"),
      "upstreams: {}\nskills: {}\n",
      "utf8",
    );
    await symlink(externalPlugins, path.join(symlinkPluginsRootRepo, "plugins"));

    const pluginsRootErrors: string[] = [];
    const pluginsRootExit = await runNoticesGenerate([], {
      cwd: symlinkPluginsRootRepo,
      log: () => undefined,
      error: (line) => pluginsRootErrors.push(line),
    });
    expect(pluginsRootExit).toBe(1);
    expect(pluginsRootErrors.join("\n")).toContain("upstream/unsafe-path");

    const symlinkPluginEntryRepo = await mkdtemp(
      path.join(os.tmpdir(), "upstream-plugin-entry-symlink-"),
    );
    const externalPlugin = await mkdtemp(path.join(os.tmpdir(), "upstream-plugin-outside-"));
    await mkdir(path.join(externalPlugin, "skills", "linked"), { recursive: true });
    await writeFile(
      path.join(externalPlugin, "skills", "linked", "SKILL.md"),
      "---\nname: linked\n---\n# Linked\n",
      "utf8",
    );
    await writeRepoFixture(
      symlinkPluginEntryRepo,
      `upstreams:
  acme/skills:
    url: https://github.com/acme/skills.git
    target: latest-tag
    notice: MIT License
skills:
  alpha:one:
    - upstream: acme/skills
      path: skills/one
      cursor: ${SHA}
`,
    );
    await writeFile(
      path.join(symlinkPluginEntryRepo, "plugins", "AGENTS.md"),
      "# Plugin rules\n",
      "utf8",
    );
    await symlink(externalPlugin, path.join(symlinkPluginEntryRepo, "plugins", "linked-plugin"));

    const entryErrors: string[] = [];
    const entryExit = await runNoticesGenerate([], {
      cwd: symlinkPluginEntryRepo,
      log: () => undefined,
      error: (line) => entryErrors.push(line),
    });
    expect(entryExit).toBe(1);
    expect(entryErrors.join("\n")).toContain("upstream/unsafe-path");
    expect(
      existsSync(path.join(symlinkPluginEntryRepo, "plugins", "alpha", "THIRD_PARTY_NOTICES.md")),
    ).toBe(false);
  });

  it("catches filesystem errors from syncThirdPartyNotices and returns exit code 1", async () => {
    const repoRoot = await mkdtemp(path.join(os.tmpdir(), "upstream-fs-error-"));
    await mkdir(path.join(repoRoot, "docs"), { recursive: true });
    await writeFile(
      path.join(repoRoot, "docs", "upstream.yaml"),
      "upstreams: {}\nskills: {}\n",
      "utf8",
    );
    const pluginsDir = path.join(repoRoot, "plugins");
    await mkdir(pluginsDir, { recursive: true });
    await chmod(pluginsDir, 0o000);

    try {
      const errors: string[] = [];
      const exitCode = await runNoticesGenerate([], {
        cwd: repoRoot,
        log: () => undefined,
        error: (line) => errors.push(line),
      });

      expect(exitCode).toBe(1);
      expect(errors[0]).toMatch(/^Unable to generate third-party notices:/u);
    } finally {
      await chmod(pluginsDir, 0o755);
    }
  });

  it("rejects unexpected CLI arguments without touching disk", async () => {
    const repoRoot = await mkdtemp(path.join(os.tmpdir(), "upstream-args-"));
    const errors: string[] = [];
    const exitCode = await runNoticesGenerate(["--extra"], {
      cwd: repoRoot,
      log: () => undefined,
      error: (line) => errors.push(line),
    });

    expect(exitCode).toBe(1);
    expect(errors).toStrictEqual(["Unexpected argument(s): --extra"]);
  });
});

describe("comparePluginNotice", () => {
  const state: UpstreamState = {
    upstreams: {
      "acme/skills": {
        url: "https://github.com/acme/skills.git",
        target: "latest-tag",
        branch: "main",
        notice: "MIT License",
      },
    },
    skills: { "alpha:one": [{ upstream: "acme/skills", path: "skills/one", cursor: SHA }] },
  };

  async function writePlugins(notices: { alpha?: string; beta?: string } = {}): Promise<string> {
    const repoRoot = await mkdtemp(path.join(os.tmpdir(), "upstream-compare-"));
    for (const [pluginName, notice] of [
      ["alpha", notices.alpha],
      ["beta", notices.beta],
    ] as const) {
      await mkdir(path.join(repoRoot, "plugins", pluginName), { recursive: true });
      if (notice !== undefined) {
        await writeFile(
          path.join(repoRoot, "plugins", pluginName, "THIRD_PARTY_NOTICES.md"),
          notice,
          "utf8",
        );
      }
    }
    return repoRoot;
  }

  it("reports an adapted plugin without a notice as missing, with the content to write", async () => {
    const repoRoot = await writePlugins();

    const drift = await comparePluginNotice(repoRoot, state, "alpha");

    expect(drift).toMatchObject({ status: "missing" });
    expect(drift.status === "missing" ? drift.expected : "").toContain(
      "- `one`: https://github.com/acme/skills/tree/main/skills/one",
    );
  });

  it("reports a notice that differs from the rendered one as stale", async () => {
    const repoRoot = await writePlugins({ alpha: "# stale alpha\n" });

    await expect(comparePluginNotice(repoRoot, state, "alpha")).resolves.toMatchObject({
      status: "stale",
    });
  });

  it("reports a notice that matches the rendered one as current", async () => {
    const repoRoot = await writePlugins();
    const missing = await comparePluginNotice(repoRoot, state, "alpha");
    await writeFile(
      path.join(repoRoot, "plugins", "alpha", "THIRD_PARTY_NOTICES.md"),
      missing.status === "missing" ? missing.expected : "",
      "utf8",
    );

    await expect(comparePluginNotice(repoRoot, state, "alpha")).resolves.toStrictEqual({
      status: "current",
    });
  });

  it("separates an unadapted plugin with a notice from one without", async () => {
    const repoRoot = await writePlugins({ beta: "# leftover\n" });

    await expect(comparePluginNotice(repoRoot, state, "beta")).resolves.toStrictEqual({
      status: "unexpected",
    });
    await expect(comparePluginNotice(repoRoot, state, "gamma")).resolves.toStrictEqual({
      status: "none",
    });
  });

  it("reports a symlinked notice as unsafe whether or not the plugin is adapted", async () => {
    const repoRoot = await writePlugins();
    const outside = path.join(await mkdtemp(path.join(os.tmpdir(), "upstream-outside-")), "n.md");
    await writeFile(outside, "outside\n", "utf8");
    for (const pluginName of ["alpha", "beta"]) {
      await symlink(outside, path.join(repoRoot, "plugins", pluginName, "THIRD_PARTY_NOTICES.md"));
    }

    await expect(comparePluginNotice(repoRoot, state, "alpha")).resolves.toMatchObject({
      status: "unsafe",
    });
    await expect(comparePluginNotice(repoRoot, state, "beta")).resolves.toMatchObject({
      status: "unsafe",
    });
  });
});
