import path from "node:path";

import { NodeServices } from "@effect/platform-node";
import { layer } from "@effect/vitest";
import { Effect, FileSystem } from "effect";
import { describe, expect, test } from "vitest";

import {
  readPluginNotice,
  comparePluginNotice,
  syncThirdPartyNotices,
  type UpstreamState,
} from "../../src/upstream/index.ts";
import { renderThirdPartyNotices } from "../../src/upstream/notices.ts";
import { runNoticesGenerate } from "../../src/upstream/runner.ts";

const SHA = "5863806dd4e15c63174bee4e7515a4256792ecfa";

describe("renderThirdPartyNotices", () => {
  test("renders sorted sections and skills, part-before-path order, retired entries, wrapped URLs, and safe fences", () => {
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

  test("percent-encodes special URL characters in branch and path segments while preserving slashes", () => {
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

layer(NodeServices.layer)("syncThirdPartyNotices and CLI", (it) => {
  const alphaUpstreamYaml = `upstreams:
  acme/skills:
    url: https://github.com/acme/skills.git
    target: latest-tag
    notice: MIT License
skills:
  alpha:one:
    - upstream: acme/skills
      path: skills/one
      cursor: ${SHA}
`;

  const writeRepoFixture = Effect.fn(function* (repoRoot: string, upstreamYaml?: string) {
    const fs = yield* FileSystem.FileSystem;
    if (upstreamYaml !== undefined) {
      yield* fs.makeDirectory(path.join(repoRoot, "docs"), { recursive: true });
      yield* fs.writeFileString(path.join(repoRoot, "docs", "upstream.yaml"), upstreamYaml);
    }
    yield* fs.makeDirectory(path.join(repoRoot, "plugins", "alpha", "skills", "one"), {
      recursive: true,
    });
    yield* fs.writeFileString(
      path.join(repoRoot, "plugins", "alpha", "skills", "one", "SKILL.md"),
      "---\nname: one\n---\n# One\n",
    );
    yield* fs.makeDirectory(path.join(repoRoot, "plugins", "beta", "skills", "two"), {
      recursive: true,
    });
    yield* fs.writeFileString(
      path.join(repoRoot, "plugins", "beta", "skills", "two", "SKILL.md"),
      "---\nname: two\n---\n# Two\n",
    );
  });

  it.effect(
    "overwrites stale notices, removes unexpected notices, and reports unchanged on rerun via CLI",
    () =>
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const repoRoot = yield* fs.makeTempDirectoryScoped();
        yield* writeRepoFixture(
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
        yield* fs.writeFileString(alphaNotice, "# stale alpha\n");
        yield* fs.writeFileString(betaNotice, "# stale beta\n");

        const firstLogs: string[] = [];
        const firstErrors: string[] = [];
        const firstExit = yield* runNoticesGenerate([], {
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
        expect(yield* fs.exists(betaNotice)).toBe(false);
        expect(yield* fs.readFileString(alphaNotice)).toContain(
          "- `one`: https://github.com/acme/skills/tree/main/skills/one",
        );

        expect((yield* fs.readDirectory(path.dirname(alphaNotice))).sort()).toStrictEqual([
          "THIRD_PARTY_NOTICES.md",
          "skills",
        ]);
        const secondLogs: string[] = [];
        const secondErrors: string[] = [];
        const secondExit = yield* runNoticesGenerate([], {
          cwd: repoRoot,
          log: (line) => secondLogs.push(line),
          error: (line) => secondErrors.push(line),
        });
        expect(secondExit).toBe(0);
        expect(secondErrors).toStrictEqual([]);
        expect(secondLogs).toStrictEqual([
          "Third-party notices are up to date (1 file(s) checked, 0 changed).",
        ]);
      }),
  );

  it.effect("refuses a notice replaced by a symlink after its directory entry was checked", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const repoRoot = yield* fs.makeTempDirectoryScoped();
      yield* writeRepoFixture(repoRoot, alphaUpstreamYaml);
      const notice = path.join(repoRoot, "plugins", "alpha", "THIRD_PARTY_NOTICES.md");
      yield* fs.writeFileString(notice, "original");
      const entry = yield* fs.lstat(notice);
      yield* fs.remove(notice);
      yield* fs.symlink(path.join(repoRoot, "docs", "upstream.yaml"), notice);

      const result = yield* readPluginNotice(repoRoot, "alpha").pipe(
        Effect.updateService(FileSystem.FileSystem, (service) => ({
          ...service,
          lstat: (file) => (file === notice ? Effect.succeed(entry) : service.lstat(file)),
        })),
      );
      expect(result.status).toBe("unsafe");
    }),
  );

  it.effect("creates missing notices via syncThirdPartyNotices", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const repoRoot = yield* fs.makeTempDirectoryScoped();
      yield* writeRepoFixture(repoRoot, alphaUpstreamYaml);

      const result = yield* syncThirdPartyNotices(repoRoot);
      expect(result).toStrictEqual({
        ok: true,
        updated: ["plugins/alpha/THIRD_PARTY_NOTICES.md"],
        removed: [],
        unchanged: [],
      });
      expect(
        (yield* fs.readDirectory(path.join(repoRoot, "plugins", "alpha"))).sort(),
      ).toStrictEqual(["THIRD_PARTY_NOTICES.md", "skills"]);
    }),
  );

  it.effect(
    "refuses to modify notices when docs/upstream.yaml is missing, malformed, or names a missing skill",
    () =>
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const missingStateRepo = yield* fs.makeTempDirectoryScoped();
        yield* writeRepoFixture(missingStateRepo);
        const existingNotice = path.join(
          missingStateRepo,
          "plugins",
          "alpha",
          "THIRD_PARTY_NOTICES.md",
        );
        yield* fs.writeFileString(existingNotice, "# keep me\n");

        const missingErrors: string[] = [];
        const missingExit = yield* runNoticesGenerate([], {
          cwd: missingStateRepo,
          log: () => undefined,
          error: (line) => missingErrors.push(line),
        });
        expect(missingExit).toBe(1);
        expect(missingErrors).toStrictEqual([
          "Unable to generate third-party notices from docs/upstream.yaml:",
          "- upstream/read docs/upstream.yaml: Unable to read docs/upstream.yaml: file does not exist.",
        ]);
        expect(yield* fs.readFileString(existingNotice)).toBe("# keep me\n");

        const malformedRepo = yield* fs.makeTempDirectoryScoped();
        yield* writeRepoFixture(malformedRepo, "upstreams: [unclosed\n");
        const malformedErrors: string[] = [];
        const malformedExit = yield* runNoticesGenerate([], {
          cwd: malformedRepo,
          log: () => undefined,
          error: (line) => malformedErrors.push(line),
        });
        expect(malformedExit).toBe(1);
        expect(malformedErrors[1]).toMatch(
          /^- parse\/yaml docs\/upstream\.yaml: Unable to parse YAML:/u,
        );

        const missingSkillRepo = yield* fs.makeTempDirectoryScoped();
        yield* writeRepoFixture(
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
        const exitCode = yield* runNoticesGenerate([], {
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
          yield* fs.exists(
            path.join(missingSkillRepo, "plugins", "alpha", "THIRD_PARTY_NOTICES.md"),
          ),
        ).toBe(false);
      }),
  );

  it.effect(
    "refuses to write through a symlinked THIRD_PARTY_NOTICES.md and leaves its target untouched",
    () =>
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const repoRoot = yield* fs.makeTempDirectoryScoped();
        const outsideTarget = path.join(yield* fs.makeTempDirectoryScoped(), "secret.txt");
        yield* fs.writeFileString(outsideTarget, "original outside content\n");
        yield* writeRepoFixture(repoRoot, alphaUpstreamYaml);
        yield* fs.symlink(
          outsideTarget,
          path.join(repoRoot, "plugins", "alpha", "THIRD_PARTY_NOTICES.md"),
        );

        const errors: string[] = [];
        const exitCode = yield* runNoticesGenerate([], {
          cwd: repoRoot,
          log: () => undefined,
          error: (line) => errors.push(line),
        });

        expect(exitCode).toBe(1);
        expect(errors.join("\n")).toContain("upstream/unsafe-notice-path");
        expect(yield* fs.readFileString(outsideTarget)).toBe("original outside content\n");
      }),
  );

  it.effect("writes no notice when another plugin's notice is refused", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const repoRoot = yield* fs.makeTempDirectoryScoped();
      const outsideTarget = path.join(yield* fs.makeTempDirectoryScoped(), "notice.md");
      yield* fs.writeFileString(outsideTarget, "outside\n");
      yield* writeRepoFixture(repoRoot, alphaUpstreamYaml);
      // alpha sorts first and needs its notice written; beta's notice is the unsafe one.
      yield* fs.symlink(
        outsideTarget,
        path.join(repoRoot, "plugins", "beta", "THIRD_PARTY_NOTICES.md"),
      );

      const result = yield* syncThirdPartyNotices(repoRoot);

      expect(result).toMatchObject({ ok: false });
      expect(
        yield* fs.exists(path.join(repoRoot, "plugins", "alpha", "THIRD_PARTY_NOTICES.md")),
      ).toBe(false);
    }),
  );

  it.effect(
    "refuses a symlinked docs/upstream.yaml and replaces hard-linked notices atomically",
    () =>
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const symlinkStateRepo = yield* fs.makeTempDirectoryScoped();
        const outsideYaml = path.join(yield* fs.makeTempDirectoryScoped(), "upstream.yaml");
        yield* fs.writeFileString(outsideYaml, "upstreams: {}\nskills: {}\n");
        yield* writeRepoFixture(symlinkStateRepo);
        yield* fs.makeDirectory(path.join(symlinkStateRepo, "docs"), { recursive: true });
        yield* fs.symlink(outsideYaml, path.join(symlinkStateRepo, "docs", "upstream.yaml"));

        const symlinkErrors: string[] = [];
        const symlinkExit = yield* runNoticesGenerate([], {
          cwd: symlinkStateRepo,
          log: () => undefined,
          error: (line) => symlinkErrors.push(line),
        });
        expect(symlinkExit).toBe(1);
        expect(symlinkErrors.join("\n")).toContain("upstream/read");

        const hardlinkRepo = yield* fs.makeTempDirectoryScoped();
        const outsideHardlinkTarget = path.join(yield* fs.makeTempDirectoryScoped(), "linked.txt");
        yield* fs.writeFileString(outsideHardlinkTarget, "keep hardlink target intact\n");
        yield* writeRepoFixture(hardlinkRepo, alphaUpstreamYaml);
        const noticePath = path.join(hardlinkRepo, "plugins", "alpha", "THIRD_PARTY_NOTICES.md");
        yield* fs.link(outsideHardlinkTarget, noticePath);

        const hardlinkResult = yield* syncThirdPartyNotices(hardlinkRepo);
        expect(hardlinkResult).toStrictEqual({
          ok: true,
          updated: ["plugins/alpha/THIRD_PARTY_NOTICES.md"],
          removed: [],
          unchanged: [],
        });
        expect(yield* fs.readFileString(outsideHardlinkTarget)).toBe(
          "keep hardlink target intact\n",
        );
        expect(yield* fs.readFileString(noticePath)).toContain(
          "- `one`: https://github.com/acme/skills/tree/main/skills/one",
        );
      }),
  );

  it.effect(
    "refuses symlinked docs/ or plugins/ ancestors and symlinked plugin entries while ignoring regular files in plugins/",
    () =>
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const symlinkDocsRepo = yield* fs.makeTempDirectoryScoped();
        const externalDocs = yield* fs.makeTempDirectoryScoped();
        yield* fs.writeFileString(
          path.join(externalDocs, "upstream.yaml"),
          "upstreams: {}\nskills: {}\n",
        );
        yield* fs.symlink(externalDocs, path.join(symlinkDocsRepo, "docs"));

        const docsErrors: string[] = [];
        const docsExit = yield* runNoticesGenerate([], {
          cwd: symlinkDocsRepo,
          log: () => undefined,
          error: (line) => docsErrors.push(line),
        });
        expect(docsExit).toBe(1);
        expect(docsErrors.join("\n")).toContain("upstream/read");

        const symlinkPluginsRootRepo = yield* fs.makeTempDirectoryScoped();
        const externalPlugins = yield* fs.makeTempDirectoryScoped();
        yield* fs.makeDirectory(path.join(symlinkPluginsRootRepo, "docs"), { recursive: true });
        yield* fs.writeFileString(
          path.join(symlinkPluginsRootRepo, "docs", "upstream.yaml"),
          "upstreams: {}\nskills: {}\n",
        );
        yield* fs.symlink(externalPlugins, path.join(symlinkPluginsRootRepo, "plugins"));

        const pluginsRootErrors: string[] = [];
        const pluginsRootExit = yield* runNoticesGenerate([], {
          cwd: symlinkPluginsRootRepo,
          log: () => undefined,
          error: (line) => pluginsRootErrors.push(line),
        });
        expect(pluginsRootExit).toBe(1);
        expect(pluginsRootErrors.join("\n")).toContain("upstream/unsafe-path");

        const symlinkPluginEntryRepo = yield* fs.makeTempDirectoryScoped();
        const externalPlugin = yield* fs.makeTempDirectoryScoped();
        yield* fs.makeDirectory(path.join(externalPlugin, "skills", "linked"), { recursive: true });
        yield* fs.writeFileString(
          path.join(externalPlugin, "skills", "linked", "SKILL.md"),
          "---\nname: linked\n---\n# Linked\n",
        );
        yield* writeRepoFixture(symlinkPluginEntryRepo, alphaUpstreamYaml);
        yield* fs.writeFileString(
          path.join(symlinkPluginEntryRepo, "plugins", "AGENTS.md"),
          "# Plugin rules\n",
        );
        yield* fs.symlink(
          externalPlugin,
          path.join(symlinkPluginEntryRepo, "plugins", "linked-plugin"),
        );

        const entryErrors: string[] = [];
        const entryExit = yield* runNoticesGenerate([], {
          cwd: symlinkPluginEntryRepo,
          log: () => undefined,
          error: (line) => entryErrors.push(line),
        });
        expect(entryExit).toBe(1);
        expect(entryErrors.join("\n")).toContain("upstream/unsafe-path");
        expect(
          yield* fs.exists(
            path.join(symlinkPluginEntryRepo, "plugins", "alpha", "THIRD_PARTY_NOTICES.md"),
          ),
        ).toBe(false);
      }),
  );

  it.effect("catches filesystem errors from syncThirdPartyNotices and returns exit code 1", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const repoRoot = yield* fs.makeTempDirectoryScoped();
      yield* fs.makeDirectory(path.join(repoRoot, "docs"), { recursive: true });
      yield* fs.writeFileString(
        path.join(repoRoot, "docs", "upstream.yaml"),
        "upstreams: {}\nskills: {}\n",
      );
      const pluginsDir = path.join(repoRoot, "plugins");
      yield* fs.makeDirectory(pluginsDir, { recursive: true });
      yield* Effect.acquireRelease(fs.chmod(pluginsDir, 0o000), () =>
        fs.chmod(pluginsDir, 0o755).pipe(Effect.orDie),
      );
      const errors: string[] = [];
      const exitCode = yield* runNoticesGenerate([], {
        cwd: repoRoot,
        log: () => undefined,
        error: (line) => errors.push(line),
      });

      expect(exitCode).toBe(1);
      expect(errors[0]).toMatch(/^Unable to generate third-party notices: EACCES:/u);
    }),
  );

  it.effect.each(["--extra", "some-path"])("rejects %s before generating notices", (arg) =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const repoRoot = yield* fs.makeTempDirectoryScoped();
      const errors: string[] = [];
      const exitCode = yield* runNoticesGenerate([arg], {
        cwd: repoRoot,
        log: () => undefined,
        error: (line) => errors.push(line),
      });

      expect(exitCode).toBe(1);
      expect(errors).toStrictEqual([expect.stringContaining(arg)]);
      expect(yield* fs.readDirectory(repoRoot)).toStrictEqual([]);
    }),
  );
});

layer(NodeServices.layer)("comparePluginNotice", (it) => {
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

  const writePlugins = Effect.fn(function* (notices: { alpha?: string; beta?: string } = {}) {
    const fs = yield* FileSystem.FileSystem;
    const repoRoot = yield* fs.makeTempDirectoryScoped();
    for (const [pluginName, notice] of [
      ["alpha", notices.alpha],
      ["beta", notices.beta],
    ] as const) {
      yield* fs.makeDirectory(path.join(repoRoot, "plugins", pluginName), { recursive: true });
      if (notice !== undefined) {
        yield* fs.writeFileString(
          path.join(repoRoot, "plugins", pluginName, "THIRD_PARTY_NOTICES.md"),
          notice,
        );
      }
    }
    return repoRoot;
  });

  it.effect(
    "reports an adapted plugin without a notice as missing, with the content to write",
    () =>
      Effect.gen(function* () {
        const repoRoot = yield* writePlugins();

        const drift = yield* comparePluginNotice(repoRoot, state, "alpha");

        expect(drift).toMatchObject({ status: "missing" });
        expect(drift.status === "missing" ? drift.expected : "").toContain(
          "- `one`: https://github.com/acme/skills/tree/main/skills/one",
        );
      }),
  );

  it.effect("reports a notice that differs from the rendered one as stale", () =>
    Effect.gen(function* () {
      const repoRoot = yield* writePlugins({ alpha: "# stale alpha\n" });

      expect(yield* comparePluginNotice(repoRoot, state, "alpha")).toMatchObject({
        status: "stale",
      });
    }),
  );

  it.effect("reports a notice that matches the rendered one as current", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const repoRoot = yield* writePlugins();
      const missing = yield* comparePluginNotice(repoRoot, state, "alpha");
      yield* fs.writeFileString(
        path.join(repoRoot, "plugins", "alpha", "THIRD_PARTY_NOTICES.md"),
        missing.status === "missing" ? missing.expected : "",
      );

      expect(yield* comparePluginNotice(repoRoot, state, "alpha")).toStrictEqual({
        status: "current",
      });
    }),
  );

  it.effect("separates an unadapted plugin with a notice from one without", () =>
    Effect.gen(function* () {
      const repoRoot = yield* writePlugins({ beta: "# leftover\n" });

      expect(yield* comparePluginNotice(repoRoot, state, "beta")).toStrictEqual({
        status: "unexpected",
      });
      expect(yield* comparePluginNotice(repoRoot, state, "gamma")).toStrictEqual({
        status: "none",
      });
    }),
  );

  it.effect("reports a symlinked notice as unsafe whether or not the plugin is adapted", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const repoRoot = yield* writePlugins();
      const outside = path.join(yield* fs.makeTempDirectoryScoped(), "n.md");
      yield* fs.writeFileString(outside, "outside\n");
      for (const pluginName of ["alpha", "beta"]) {
        yield* fs.symlink(
          outside,
          path.join(repoRoot, "plugins", pluginName, "THIRD_PARTY_NOTICES.md"),
        );
      }

      expect(yield* comparePluginNotice(repoRoot, state, "alpha")).toStrictEqual({
        status: "unsafe",
        message: "plugins/alpha/THIRD_PARTY_NOTICES.md is a symlink.",
      });
      expect(yield* comparePluginNotice(repoRoot, state, "beta")).toStrictEqual({
        status: "unsafe",
        message: "plugins/beta/THIRD_PARTY_NOTICES.md is a symlink.",
      });
    }),
  );

  it.effect("reports an unsafe notice before it renders a state that cannot be rendered", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const repoRoot = yield* writePlugins();
      const unrenderable: UpstreamState = {
        upstreams: {},
        skills: { "alpha:one": [{ upstream: "gone/skills", path: "skills/one", cursor: SHA }] },
      };
      const failure = yield* Effect.flip(comparePluginNotice(repoRoot, unrenderable, "alpha"));
      expect(failure._tag).toBe("NoticeRenderError");
      expect(failure.message).toContain("gone/skills");
      const outside = path.join(yield* fs.makeTempDirectoryScoped(), "n.md");
      yield* fs.writeFileString(outside, "outside\n");
      yield* fs.symlink(outside, path.join(repoRoot, "plugins", "alpha", "THIRD_PARTY_NOTICES.md"));

      expect(yield* comparePluginNotice(repoRoot, unrenderable, "alpha")).toMatchObject({
        status: "unsafe",
      });
    }),
  );
});
