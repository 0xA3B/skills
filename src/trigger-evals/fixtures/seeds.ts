import path from "node:path";

import { Data, Effect, FileSystem, Result } from "effect";

import { gitEnvironment, gitWithEnvironment } from "../../git.ts";

class WorkspaceError extends Data.TaggedError("WorkspaceError")<{ message: string }> {}

// A seeded git workspace for one case: the named seed plus committed files form the single
// commit, staged files are added to the index, and the case's workspaceFiles stay unstaged.
export type WorkspaceSpec = {
  seed: string;
  branch: string;
  committed: Record<string, string>;
  staged: Record<string, string>;
};

// Workspace seeds are committed project content under evals/seeds/<name>/, copied verbatim into a
// case workspace and turned into a git repository before the agent runs.
export const SEEDS_DIR = path.join("evals", "seeds");

// A seed name is one kebab-case directory name, so it can never leave SEEDS_DIR.
export const SEED_NAME_PATTERN = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/;

export function resolveSeedPath(repoRoot: string, seedName: string): string {
  return Result.getOrThrowWith(seedLocation(repoRoot, seedName), (error) => error);
}

function seedLocation(repoRoot: string, seedName: string) {
  if (!SEED_NAME_PATTERN.test(seedName)) {
    return Result.fail(
      new WorkspaceError({
        message: `workspace seed name "${seedName}" is not a kebab-case seed name.`,
      }),
    );
  }
  return Result.succeed(path.join(repoRoot, SEEDS_DIR, seedName));
}

// A seed named on the command line: its bare name, or its directory under evals/seeds/ with an
// optional leading "./" and trailing slashes. Returns undefined for any other form.
export function parseSeedArgument(argument: string): string | undefined {
  const trimmed = argument.replace(/^\.\//, "").replace(/\/+$/, "");
  const prefix = `${SEEDS_DIR.split(path.sep).join("/")}/`;
  const seedName = trimmed.startsWith(prefix) ? trimmed.slice(prefix.length) : trimmed;
  return SEED_NAME_PATTERN.test(seedName) ? seedName : undefined;
}

// The directory of a seed that exists, or an error naming where it was looked for.
export const findSeedPath = Effect.fn("findSeedPath")(function* (
  repoRoot: string,
  seedName: string,
) {
  const seedPath = yield* Effect.fromResult(seedLocation(repoRoot, seedName));
  if (!(yield* isDirectory(seedPath))) {
    return yield* new WorkspaceError({
      message: `workspace seed "${seedName}" not found at ${seedPath}.`,
    });
  }
  return seedPath;
});

// Top-level workspace entries the eval lane writes before any case runs: staged skills and
// settings. A seed's copies are left out, fixture paths under them are rejected, and the lane's
// own copies are force-added to the seed commit.
const LANE_OWNED_ENTRIES = new Set([".agents", ".claude"]);

// Safe means a POSIX-style relative file path inside the workspace and outside the lane-owned
// entries: a path reaching any .git entry could plant a hook or config that git would run or honor
// while the seed is committed, or turn a subdirectory into an embedded repository, and a path under
// .agents or .claude would overwrite the lane's staged skills and settings after the base workspace
// was copied. The .git match follows git's own rule: case-insensitive, at any depth, after dropping
// empty and "." segments. Backslashes are rejected rather than treated as separators because the
// write joins the path as written, and a trailing separator names a directory, not a file.
export function isSafeWorkspaceFilePath(filePath: string): boolean {
  const segments = filePath.split("/").filter((segment) => segment !== "" && segment !== ".");
  return (
    segments.length > 0 &&
    !filePath.includes("\0") &&
    !filePath.includes("\\") &&
    !filePath.endsWith("/") &&
    !path.isAbsolute(filePath) &&
    !segments.includes("..") &&
    !segments.some((segment) => segment.toLowerCase() === ".git") &&
    !LANE_OWNED_ENTRIES.has(segments[0]?.toLowerCase() ?? "")
  );
}

export const SEED_GIT_IDENTITY = { name: "Trigger Eval", email: "trigger-eval@example.invalid" };

// The trigger eval owns the git identity and disables signing and every user-level config, so a run
// never depends on the machine's git configuration. Inherited GIT_* variables (GIT_DIR,
// GIT_WORK_TREE, GIT_INDEX_FILE, ...) are dropped first: any of them would redirect the seed
// commands away from the case workspace. The global ignore and attributes files have default
// locations under ~/.config/git that GIT_CONFIG_GLOBAL does not cover, so both are pointed at
// /dev/null through the environment config entries.
export function seedGitEnvironment(
  baseEnv: NodeJS.ProcessEnv = process.env,
): Record<string, string> {
  return {
    ...gitEnvironment(baseEnv),
    GIT_CONFIG_GLOBAL: "/dev/null",
    GIT_CONFIG_NOSYSTEM: "1",
    GIT_CONFIG_COUNT: "2",
    GIT_CONFIG_KEY_0: "core.excludesFile",
    GIT_CONFIG_VALUE_0: "/dev/null",
    GIT_CONFIG_KEY_1: "core.attributesFile",
    GIT_CONFIG_VALUE_1: "/dev/null",
    GIT_AUTHOR_NAME: SEED_GIT_IDENTITY.name,
    GIT_AUTHOR_EMAIL: SEED_GIT_IDENTITY.email,
    GIT_COMMITTER_NAME: SEED_GIT_IDENTITY.name,
    GIT_COMMITTER_EMAIL: SEED_GIT_IDENTITY.email,
  };
}

export type StageSeededWorkspaceOptions = {
  repoRoot: string;
  workspacePath: string;
  workspace: WorkspaceSpec;
  workspaceFiles?: Record<string, string>;
};

// Layers, in order: seed copy plus committed files in the single commit (together with any
// lane-staged surfaces already in the workspace), staged files in the index, workspace files
// unstaged.
export const stageSeededWorkspace = Effect.fn("stageSeededWorkspace")(function* (
  options: StageSeededWorkspaceOptions,
) {
  const fs = yield* FileSystem.FileSystem;
  const { workspacePath, workspace } = options;
  const seedPath = yield* findSeedPath(options.repoRoot, workspace.seed);
  // The root is checked with lstat because stat follows a symlinked seed directory, and the walk
  // below only sees the entries beneath it.
  if ((yield* fs.lstat(seedPath)).type === "SymbolicLink") {
    return yield* new WorkspaceError({
      message: `workspace seed "${workspace.seed}" must not be a symlink.`,
    });
  }
  const entries = yield* validatedSeedEntries(seedPath, workspace.seed);

  yield* fs.makeDirectory(workspacePath, { recursive: true });
  // The lane wrote its skills and settings under .agents and .claude in the base workspace; a
  // seed's own entries there are left out of the copy so they cannot overwrite those surfaces.
  // The match is case-insensitive because the workspace may sit on a case-insensitive filesystem.
  for (const { name } of entries) {
    if (!LANE_OWNED_ENTRIES.has(name.toLowerCase())) {
      yield* fs.copy(path.join(seedPath, name), path.join(workspacePath, name), {
        overwrite: true,
      });
    }
  }
  yield* git(workspacePath, "init", "--quiet", "--initial-branch", workspace.branch);
  // The seed is added before the committed layer is written, so a committed .gitignore cannot
  // hide the seed from its own commit. A seed's own .gitignore shapes what the seed commits, but
  // never the fixture's declared layers or the lane's surfaces: an unforced add would silently
  // drop a file the seed ignores.
  yield* git(workspacePath, "add", "--all");
  yield* writeWorkspaceFiles(workspacePath, workspace.committed);
  yield* addForced(workspacePath, Object.keys(workspace.committed));
  yield* addForced(workspacePath, yield* presentLaneEntries(workspacePath));
  // A committed .gitignore that narrows the seed's own rules would leave seed files the seed
  // ignored sitting untracked, an undeclared change the case would see. The seed's ignored state
  // wins: whatever is neither tracked nor ignored at this point is removed before the commit.
  yield* removeUntrackedFiles(workspacePath);
  // --allow-empty keeps the one-commit contract when a seed's .gitignore leaves nothing to commit.
  yield* git(
    workspacePath,
    "-c",
    "commit.gpgsign=false",
    "commit",
    "--quiet",
    "--allow-empty",
    "--message",
    "Seed",
  );
  yield* writeWorkspaceFiles(workspacePath, workspace.staged);
  yield* addForced(workspacePath, Object.keys(workspace.staged));
  yield* writeWorkspaceFiles(workspacePath, options.workspaceFiles ?? {});
  // Unstaged files stay untracked, so an ignored path would be invisible to git status and diff
  // and the case would run against a clean-looking tree; the fixture must use another path. The
  // check runs after the write so a .gitignore in this layer counts too.
  const paths = Object.keys(options.workspaceFiles ?? {});
  if (paths.length === 0) return;
  // check-ignore treats paths literally and exits with status 1 when none are ignored.
  const stdout = yield* git(workspacePath, "check-ignore", "--", ...paths).pipe(
    Effect.catchIf(
      (error) => error.code === 1,
      () => Effect.succeed(""),
    ),
  );
  const ignored = stdout.split("\n").filter(Boolean);
  if (ignored.length > 0) {
    return yield* new WorkspaceError({
      message: `workspace_files ${ignored.map((entry) => JSON.stringify(entry)).join(", ")} would be ignored in the seeded workspace; place unstaged files where git status shows them.`,
    });
  }
});

const removeUntrackedFiles = Effect.fnUntraced(function* (workspacePath: string) {
  const fs = yield* FileSystem.FileSystem;
  const stdout = yield* git(workspacePath, "ls-files", "--others", "--exclude-standard", "-z");
  for (const relativePath of stdout.split("\0").filter(Boolean)) {
    yield* fs.remove(path.join(workspacePath, relativePath));
  }
});

function presentLaneEntries(workspacePath: string) {
  return Effect.filter(LANE_OWNED_ENTRIES, (entry) => isDirectory(path.join(workspacePath, entry)));
}

// Seeds are plain project content and the trigger eval owns the repository. A .git entry at any
// depth breaks that: at the root, a directory or a gitfile pointing elsewhere would be reused by
// git init, carrying hooks and config into the case or redirecting the seed commands to another
// repository; nested, it makes git add fail or stage a gitlink instead of the files. A symlink is
// rejected because a fixture layer written through it could reach the shared seed, a lane-staged
// surface, or a path outside the case workspace.
const validatedSeedEntries = Effect.fnUntraced(function* (seedPath: string, seedName: string) {
  const fs = yield* FileSystem.FileSystem;
  const entries = yield* fs.readDirectoryEntries(seedPath);
  const pending = [{ directory: "", entries }];
  while (true) {
    const next = pending.pop();
    if (!next) return entries;
    for (const entry of next.entries) {
      const relativePath = path.join(next.directory, entry.name);
      const source = path.join(seedPath, relativePath);
      if (entry.name.toLowerCase() === ".git") {
        return yield* new WorkspaceError({
          message: `workspace seed "${seedName}" must not contain a .git entry (${relativePath}).`,
        });
      }
      const type = entry.type === "Unknown" ? (yield* fs.lstat(source)).type : entry.type;
      if (type === "SymbolicLink") {
        return yield* new WorkspaceError({
          message: `workspace seed "${seedName}" must not contain a symlink (${relativePath}).`,
        });
      }
      if (type === "Directory") {
        pending.push({ directory: relativePath, entries: yield* fs.readDirectoryEntries(source) });
      }
    }
  }
});

// Declared filenames are literal paths, never pathspec patterns: a leading ":" or a glob character
// in a filename would otherwise be read as pathspec magic.
const addForced = Effect.fnUntraced(function* (workspacePath: string, paths: string[]) {
  if (paths.length > 0) {
    yield* git(workspacePath, "--literal-pathspecs", "add", "--force", "--", ...paths);
  }
});

// The fixture loader reports unsafe paths with fixture diagnostics; the check is repeated here so
// a programmatic caller cannot write outside the workspace or into a lane-owned entry.
export const writeWorkspaceFiles = Effect.fn("writeWorkspaceFiles")(function* (
  workspacePath: string,
  files: Record<string, string>,
) {
  const fs = yield* FileSystem.FileSystem;
  for (const [relativeFilePath, content] of Object.entries(files)) {
    if (!isSafeWorkspaceFilePath(relativeFilePath)) {
      return yield* new WorkspaceError({
        message: `workspace file path "${relativeFilePath}" is not a safe relative path outside .git, .agents, and .claude.`,
      });
    }
    const absoluteFilePath = path.join(workspacePath, relativeFilePath);
    yield* fs.makeDirectory(path.dirname(absoluteFilePath), { recursive: true });
    yield* fs.writeFileString(absoluteFilePath, content);
  }
});

function git(cwd: string, ...args: string[]) {
  return gitWithEnvironment(cwd, args, seedGitEnvironment());
}

const isDirectory = Effect.fnUntraced(function* (filePath: string) {
  const fs = yield* FileSystem.FileSystem;
  return yield* Effect.match(fs.stat(filePath), {
    onFailure: () => false,
    onSuccess: (info) => info.type === "Directory",
  });
});
