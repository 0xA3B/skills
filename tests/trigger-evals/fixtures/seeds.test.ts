import { execFile } from "node:child_process";
import path from "node:path";
import { promisify } from "node:util";

import * as NodeServices from "@effect/platform-node/NodeServices";
import { afterEach, describe, expect, layer, test, vi } from "@effect/vitest";
import { Effect, FileSystem } from "effect";

import {
  resolveSeedPath,
  SEED_GIT_IDENTITY,
  seedGitEnvironment,
  stageSeededWorkspace,
  type WorkspaceSpec,
  writeWorkspaceFiles,
} from "../../../src/trigger-evals/fixtures/seeds.ts";
import { writeSeedFixture } from "../test-utils.ts";

const execFileAsync = promisify(execFile);

// The assertions run git with the seed environment too: a hook exports an absolute GIT_DIR to
// the commands it runs, and an inherited one would point every assertion at the parent repository.
function git(cwd: string, ...args: string[]) {
  return Effect.promise(async () => {
    const { stdout } = await execFileAsync("git", args, { cwd, env: seedGitEnvironment() });
    return stdout.trimEnd();
  });
}

describe("resolveSeedPath", () => {
  test("locates seeds under evals/seeds/<name> in the repository", () => {
    expect(resolveSeedPath("/repo", "node-service")).toBe(
      path.join("/repo", "evals", "seeds", "node-service"),
    );
  });

  test.each(["../..", "a/b", "", "Node-Service"])("rejects the seed name %s", (seedName) => {
    expect(() => resolveSeedPath("/repo", seedName)).toThrow("is not a kebab-case seed name");
  });
});

layer(NodeServices.layer)("writeWorkspaceFiles", (it) => {
  it.effect(
    "rejects unsafe paths from programmatic callers",
    Effect.fnUntraced(function* () {
      const fs = yield* FileSystem.FileSystem;
      const workspacePath = yield* fs.makeTempDirectoryScoped();

      expect(
        (yield* Effect.flip(writeWorkspaceFiles(workspacePath, { "../escape.md": "x" }))).message,
      ).toContain('workspace file path "../escape.md" is not a safe relative path');
      expect(
        (yield* Effect.flip(writeWorkspaceFiles(workspacePath, { ".claude/settings.json": "x" })))
          .message,
      ).toContain("is not a safe relative path");
    }),
  );
});

type StageSeedOptions = {
  // Files added to the node-service seed beside writeSeedFixture's package.json and src/index.js.
  seedFiles?: Record<string, string>;
  // Writes an entry into the seed that a file map cannot express, such as a symlink.
  prepareSeed?: (seedPath: string, fs: FileSystem.FileSystem) => Effect.Effect<unknown, Error>;
  // Files already in the workspace before seeding, as the eval lane leaves its staged surfaces.
  baseFiles?: Record<string, string>;
  // Merged over the default block: the node-service seed on main with no committed or staged files.
  workspace?: Partial<WorkspaceSpec>;
  workspaceFiles?: Record<string, string>;
};

// Stages a seeded workspace from a fresh repository and workspace, so each test states only the
// inputs it is about. Returns the workspace path.
const stageSeed = Effect.fnUntraced(function* (options: StageSeedOptions = {}) {
  const fs = yield* FileSystem.FileSystem;
  const repoRoot = yield* fs.makeTempDirectoryScoped();
  yield* Effect.promise(() => writeSeedFixture(repoRoot, "node-service"));
  const seedPath = resolveSeedPath(repoRoot, "node-service");
  yield* writeFiles(seedPath, options.seedFiles ?? {});
  if (options.prepareSeed) yield* options.prepareSeed(seedPath, fs);
  const workspacePath = path.join(yield* fs.makeTempDirectoryScoped(), "workspace");
  yield* writeFiles(workspacePath, options.baseFiles ?? {});

  yield* stageSeededWorkspace({
    repoRoot,
    workspacePath,
    workspace: {
      seed: "node-service",
      branch: "main",
      committed: {},
      staged: {},
      ...options.workspace,
    },
    ...(options.workspaceFiles === undefined ? {} : { workspaceFiles: options.workspaceFiles }),
  });
  return workspacePath;
});

// Unlike writeWorkspaceFiles, writes anywhere, including the lane-owned entries.
const writeFiles = Effect.fnUntraced(function* (root: string, files: Record<string, string>) {
  const fs = yield* FileSystem.FileSystem;
  for (const [relativePath, content] of Object.entries(files)) {
    yield* fs.makeDirectory(path.dirname(path.join(root, relativePath)), { recursive: true });
    yield* fs.writeFileString(path.join(root, relativePath), content);
  }
});

const trackedFiles = Effect.fnUntraced(function* (workspacePath: string) {
  return (yield* git(workspacePath, "ls-tree", "-r", "--name-only", "HEAD")).split("\n").sort();
});

layer(NodeServices.layer, { concurrent: true })("stageSeededWorkspace", (it) => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  // Spec: "Every seed is a git repository: git init -b <branch>, no remote, one commit of seed +
  // committed files, then staged files written and git added, then workspace_files written
  // unstaged."
  it.effect(
    "stages the seed as a one-commit repository with staged and unstaged layers",
    Effect.fnUntraced(function* () {
      const fs = yield* FileSystem.FileSystem;
      const workspacePath = yield* stageSeed({
        baseFiles: { ".claude/settings.json": "{}\n" },
        workspace: {
          branch: "feature/retry",
          committed: { "AGENTS.md": "Use Conventional Commits.\n" },
          staged: { "src/retry.js": "export function retry() {}\n" },
        },
        workspaceFiles: { "src/index.js": "export const seed = false;\n" },
      });

      expect(yield* git(workspacePath, "branch", "--show-current")).toBe("feature/retry");
      expect(yield* git(workspacePath, "rev-list", "--count", "HEAD")).toBe("1");
      expect(yield* git(workspacePath, "remote")).toBe("");
      // The commit holds the seed, the committed files, and the lane-staged surfaces already present.
      expect(yield* trackedFiles(workspacePath)).toStrictEqual([
        ".claude/settings.json",
        "AGENTS.md",
        "package.json",
        "src/index.js",
      ]);
      expect((yield* git(workspacePath, "status", "--porcelain")).split("\n")).toStrictEqual([
        " M src/index.js",
        "A  src/retry.js",
      ]);
      expect(yield* fs.readFileString(path.join(workspacePath, "AGENTS.md"))).toBe(
        "Use Conventional Commits.\n",
      );
      // The commit carries the seed identity, never the machine's.
      const identity = `${SEED_GIT_IDENTITY.name} <${SEED_GIT_IDENTITY.email}>`;
      expect(yield* git(workspacePath, "log", "-1", "--format=%an <%ae>%n%cn <%ce>")).toBe(
        `${identity}\n${identity}`,
      );
    }),
  );

  // The pre-push hook runs the gate with GIT_DIR exported as an absolute path under the caller's
  // repository, which from a git worktree lives under .git/worktrees/<name>. Seeding and the
  // assertions must both ignore it, or every seed command targets the caller's repository.
  it.effect(
    "stages the workspace when the caller's environment carries an absolute GIT_DIR",
    // vi.stubEnv changes the whole process, so this test runs outside the concurrent batch.
    Effect.fnUntraced(function* () {
      const fs = yield* FileSystem.FileSystem;
      const callerRepo = yield* fs.makeTempDirectoryScoped();
      yield* git(callerRepo, "init", "-q", "-b", "main");
      vi.stubEnv("GIT_DIR", path.join(callerRepo, ".git"));

      const workspacePath = yield* stageSeed({
        workspaceFiles: { "src/index.js": "export const seed = false;\n" },
      });

      expect(yield* git(workspacePath, "rev-list", "--count", "HEAD")).toBe("1");
      expect(yield* git(workspacePath, "status", "--porcelain")).toBe(" M src/index.js");
      expect(yield* git(callerRepo, "rev-list", "--all", "--count")).toBe("0");
    }),
    { concurrent: false },
  );

  // A .git gitfile redirects git init to the repository it names, so it is rejected like a
  // directory; a nested repository would be staged as a gitlink; a symlink could carry a fixture
  // write outside the workspace.
  it.effect.each([
    [
      "a .git directory",
      (seedPath: string, fs: FileSystem.FileSystem) =>
        fs.makeDirectory(path.join(seedPath, ".git")),
      ".git entry (.git)",
    ],
    [
      "a .git gitfile",
      (seedPath: string, fs: FileSystem.FileSystem) =>
        fs.writeFileString(path.join(seedPath, ".git"), "gitdir: /x\n"),
      ".git entry (.git)",
    ],
    [
      "a nested .git directory",
      (seedPath: string, fs: FileSystem.FileSystem) =>
        fs.makeDirectory(path.join(seedPath, "vendor", ".git"), { recursive: true }),
      ".git entry (vendor/.git)",
    ],
    [
      "a symlink",
      (seedPath: string, fs: FileSystem.FileSystem) =>
        fs.symlink("src/index.js", path.join(seedPath, "entry.js")),
      "symlink (entry.js)",
    ],
  ] as const)(
    "rejects a seed that ships $0",
    Effect.fnUntraced(function* ([_kind, prepareSeed, detail]) {
      expect((yield* Effect.flip(stageSeed({ prepareSeed }))).message).toContain(
        `workspace seed "node-service" must not contain a ${detail}`,
      );
    }),
  );

  it.effect(
    "leaves a seed's .agents and .claude entries out of the copy",
    Effect.fnUntraced(function* () {
      const fs = yield* FileSystem.FileSystem;
      const workspacePath = yield* stageSeed({
        // Mixed case: the workspace may sit on a case-insensitive filesystem.
        seedFiles: {
          ".Claude/settings.json": '{ "seed": true }\n',
          ".agents/skills/SKILL.md": "seed skill\n",
        },
        // The lane's surface is already in the workspace and must survive the seed copy.
        baseFiles: { ".claude/settings.json": '{ "staged": true }\n' },
      });

      expect(yield* fs.readFileString(path.join(workspacePath, ".claude", "settings.json"))).toBe(
        '{ "staged": true }\n',
      );
      expect(yield* fs.exists(path.join(workspacePath, ".agents", "skills", "SKILL.md"))).toBe(
        false,
      );
    }),
  );

  it.effect(
    "rejects a seed whose directory is itself a symlink",
    Effect.fnUntraced(function* () {
      expect(
        (yield* Effect.flip(
          stageSeed({
            prepareSeed: (seedPath, fs) =>
              fs.symlink("node-service", path.join(path.dirname(seedPath), "linked-seed")),
            workspace: { seed: "linked-seed" },
          }),
        )).message,
      ).toContain('workspace seed "linked-seed" must not be a symlink');
    }),
  );

  it.effect(
    "names a missing seed directory instead of failing on a copy error",
    Effect.fnUntraced(function* () {
      expect((yield* Effect.flip(stageSeed({ workspace: { seed: "missing" } }))).message).toContain(
        'workspace seed "missing" not found at',
      );
    }),
  );

  it.effect(
    "still makes the one seed commit when the seed's .gitignore leaves nothing to add",
    Effect.fnUntraced(function* () {
      const workspacePath = yield* stageSeed({ seedFiles: { ".gitignore": "*\n" } });

      expect(yield* git(workspacePath, "rev-list", "--count", "HEAD")).toBe("1");
      expect(yield* git(workspacePath, "ls-tree", "--name-only", "HEAD")).toBe("");
    }),
  );

  it.effect(
    "commits the seed even when a committed .gitignore ignores everything",
    Effect.fnUntraced(function* () {
      const workspacePath = yield* stageSeed({
        workspace: { committed: { ".gitignore": "*\n!.gitignore\n" } },
      });

      expect(yield* trackedFiles(workspacePath)).toStrictEqual([
        ".gitignore",
        "package.json",
        "src/index.js",
      ]);
    }),
  );

  it.effect(
    "removes seed files the seed ignored when a committed .gitignore stops ignoring them",
    Effect.fnUntraced(function* () {
      const fs = yield* FileSystem.FileSystem;
      const workspacePath = yield* stageSeed({
        seedFiles: { ".gitignore": "secret.txt\n", "secret.txt": "hidden\n" },
        workspace: { committed: { ".gitignore": "" } },
      });

      expect(yield* git(workspacePath, "status", "--porcelain")).toBe("");
      expect(yield* trackedFiles(workspacePath)).toStrictEqual([
        ".gitignore",
        "package.json",
        "src/index.js",
      ]);
      expect(yield* fs.exists(path.join(workspacePath, "secret.txt"))).toBe(false);
    }),
  );

  it.effect(
    "preserves a leading U+FEFF in a path returned by Git when removing ignored seed files",
    Effect.fnUntraced(function* () {
      const fs = yield* FileSystem.FileSystem;
      const workspacePath = yield* stageSeed({
        seedFiles: { ".gitignore": "*hidden.txt\n", "\uFEFFhidden.txt": "ignored\n" },
        workspace: { committed: { ".gitignore": "", "hidden.txt": "keep\n" } },
      });
      expect(yield* fs.readFileString(path.join(workspacePath, "hidden.txt"))).toBe("keep\n");
      expect(yield* fs.exists(path.join(workspacePath, "\uFEFFhidden.txt"))).toBe(false);
    }),
  );

  // The ignore rules that count are the ones in the finished workspace, including a .gitignore
  // that workspace_files itself adds.
  it.effect.each([
    [
      "the seed's .gitignore",
      { ".gitignore": "*.local\n" },
      { "notes.local": "unstaged\n", "notes.md": "visible\n" },
    ],
    [
      "a .gitignore in workspace_files",
      {},
      { ".gitignore": "*.local\n", "notes.local": "unstaged\n" },
    ],
  ] as const)(
    "rejects unstaged workspace files that $0 would hide",
    Effect.fnUntraced(function* ([_source, seedFiles, files]) {
      expect(
        (yield* Effect.flip(stageSeed({ seedFiles, workspaceFiles: files }))).message,
      ).toContain('workspace_files "notes.local" would be ignored');
    }),
  );

  it.effect(
    "commits the lane's staged surfaces even when the seed's .gitignore matches them",
    Effect.fnUntraced(function* () {
      const workspacePath = yield* stageSeed({
        seedFiles: { ".gitignore": ".claude/\n.agents/\n" },
        baseFiles: {
          ".claude/settings.json": "{}\n",
          ".agents/skills/auto-skill/SKILL.md": "skill\n",
        },
      });

      expect(yield* trackedFiles(workspacePath)).toStrictEqual([
        ".agents/skills/auto-skill/SKILL.md",
        ".claude/settings.json",
        ".gitignore",
        "package.json",
        "src/index.js",
      ]);
      expect(yield* git(workspacePath, "status", "--porcelain")).toBe("");
    }),
  );

  it.effect(
    "adds declared filenames literally, not as pathspec patterns",
    Effect.fnUntraced(function* () {
      const workspacePath = yield* stageSeed({
        workspace: {
          committed: { "[draft].md": "committed\n" },
          staged: { ":notes.md": "staged\n" },
        },
      });

      expect(yield* git(workspacePath, "ls-tree", "--name-only", "HEAD", "[draft].md")).toBe(
        "[draft].md",
      );
      expect(yield* git(workspacePath, "status", "--porcelain")).toBe("A  :notes.md");
    }),
  );

  it.effect(
    "adds committed and staged fixture files that the seed's .gitignore matches",
    Effect.fnUntraced(function* () {
      const workspacePath = yield* stageSeed({
        seedFiles: { ".gitignore": "*.local\nbuild/\n" },
        workspace: {
          committed: { "config.local": "committed\n" },
          staged: { "build/output.js": "staged\n" },
        },
      });

      expect(yield* git(workspacePath, "ls-tree", "--name-only", "HEAD", "config.local")).toBe(
        "config.local",
      );
      expect(yield* git(workspacePath, "status", "--porcelain")).toBe("A  build/output.js");
    }),
  );

  it.effect(
    "commits seed files that the machine's global ignore file would exclude",
    // vi.stubEnv changes the whole process, so this test runs outside the concurrent batch.
    Effect.fnUntraced(function* () {
      const fs = yield* FileSystem.FileSystem;
      const xdgConfigHome = yield* fs.makeTempDirectoryScoped();
      yield* fs.makeDirectory(path.join(xdgConfigHome, "git"));
      yield* fs.writeFileString(path.join(xdgConfigHome, "git", "ignore"), "package.json\n");
      vi.stubEnv("XDG_CONFIG_HOME", xdgConfigHome);

      const workspacePath = yield* stageSeed();

      expect(yield* git(workspacePath, "ls-tree", "--name-only", "HEAD", "package.json")).toBe(
        "package.json",
      );
    }),
    { concurrent: false },
  );
});

describe("seedGitEnvironment", () => {
  test("drops inherited GIT_* variables and pins identity and config sources", () => {
    const env = seedGitEnvironment({
      PATH: "/usr/bin",
      GIT_DIR: "/elsewhere/.git",
      GIT_WORK_TREE: "/elsewhere",
      GIT_AUTHOR_NAME: "Machine User",
    });

    expect(env["PATH"]).toBe("/usr/bin");
    expect(env["GIT_DIR"]).toBeUndefined();
    expect(env["GIT_WORK_TREE"]).toBeUndefined();
    expect(env["GIT_AUTHOR_NAME"]).toBe(SEED_GIT_IDENTITY.name);
    expect(env["GIT_AUTHOR_EMAIL"]).toBe(SEED_GIT_IDENTITY.email);
    expect(env["GIT_COMMITTER_NAME"]).toBe(SEED_GIT_IDENTITY.name);
    expect(env["GIT_COMMITTER_EMAIL"]).toBe(SEED_GIT_IDENTITY.email);
    expect(env["GIT_CONFIG_GLOBAL"]).toBe("/dev/null");
    expect(env["GIT_CONFIG_NOSYSTEM"]).toBe("1");
    // The global ignore and attributes files live outside the global config file.
    expect(env["GIT_CONFIG_COUNT"]).toBe("2");
    expect(env["GIT_CONFIG_KEY_0"]).toBe("core.excludesFile");
    expect(env["GIT_CONFIG_VALUE_0"]).toBe("/dev/null");
    expect(env["GIT_CONFIG_KEY_1"]).toBe("core.attributesFile");
    expect(env["GIT_CONFIG_VALUE_1"]).toBe("/dev/null");
  });
});
