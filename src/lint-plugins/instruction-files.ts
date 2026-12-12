import path from "node:path";

import { Effect, FileSystem, Result } from "effect";
import { parse as parseToml } from "smol-toml";

import { errorMessage } from "../error-message.ts";
import { readText } from "../read-text.ts";
import { error, type ValidationContext } from "./diagnostics.ts";
import { isFile } from "./files.ts";
import { linesOutsideFences } from "./markdown.ts";

// Codex's default `project_doc_max_bytes`. Codex cuts the AGENTS.md files it loads at this budget
// without telling the model, so an overrun never shows in review. A project's
// `.codex/config.toml` can only lower the limit here: Codex applies that file only in a trusted
// project, so an untrusted session still reads the default.
const CODEX_DEFAULT_MAX_BYTES = 32_768;
const INDEX_HEADING = "## Nested instructions";
const CODEX_CONFIG = path.join(".codex", "config.toml");
const INDEX_ENTRY = /`(?<entry>[^`\s]+\/AGENTS\.md)`/g;

// Codex loads only the root AGENTS.md when a session starts at the repository root, and reaches a
// nested AGENTS.md only through the root file's index; Claude Code loads a nested CLAUDE.md, not a
// nested AGENTS.md. A repository without a root AGENTS.md has nothing to check.
export const validateInstructionFiles = Effect.fn("validateInstructionFiles")(function* (
  context: ValidationContext,
) {
  const rootPath = path.join(context.repoRoot, "AGENTS.md");
  if (!(yield* isFile(rootPath))) {
    return;
  }
  const fs = yield* FileSystem.FileSystem;
  const root = yield* fs.readFile(rootPath);
  const limit = yield* rootByteLimit(context);
  if (root.byteLength > limit) {
    error(
      context,
      "instructions/root-size",
      rootPath,
      `Expected the root AGENTS.md to be at most ${limit} bytes, the Codex project_doc_max_bytes limit, but it has ${root.byteLength}. Move material to a nested AGENTS.md or a disclosed reference.`,
    );
  }

  const nested = yield* findNestedAgentsFiles(context.repoRoot);
  const { entries: indexed, unpredicated } = indexEntries(Buffer.from(root).toString("utf8"));
  for (const relativePath of unpredicated) {
    error(
      context,
      "instructions/nested-index",
      rootPath,
      `Expected the "${INDEX_HEADING}" entry for \`${relativePath}\` to name its directory \`${path.posix.dirname(relativePath)}/\` as a path predicate, such as "Before reading or editing files under \`${path.posix.dirname(relativePath)}/\`, read \`${relativePath}\`."`,
    );
  }
  for (const relativePath of nested) {
    if (!indexed.has(relativePath)) {
      error(
        context,
        "instructions/nested-index",
        path.join(context.repoRoot, relativePath),
        `Expected the root AGENTS.md "${INDEX_HEADING}" section to list \`${relativePath}\` with a path predicate; Codex reads a nested AGENTS.md only through that list.`,
      );
    }
  }
  for (const relativePath of indexed) {
    if (!nested.includes(relativePath)) {
      error(
        context,
        "instructions/nested-index",
        rootPath,
        `Expected \`${relativePath}\`, listed under "${INDEX_HEADING}", to exist.`,
      );
    }
  }

  for (const relativePath of ["AGENTS.md", ...nested]) {
    yield* validateClaudeSibling(context, path.dirname(relativePath));
  }
});

const rootByteLimit = Effect.fn("rootByteLimit")(function* (context: ValidationContext) {
  const configPath = path.join(context.repoRoot, CODEX_CONFIG);
  const config = yield* Effect.result(readText(configPath));
  if (Result.isFailure(config)) {
    // Only a missing file means no project limit; any other failure, such as a directory or a
    // permission error, would otherwise hide a lower limit.
    if (config.failure.reason._tag !== "NotFound") {
      error(
        context,
        "instructions/codex-config",
        configPath,
        `Unable to read the Codex config: ${errorMessage(config.failure)}`,
      );
    }
    return CODEX_DEFAULT_MAX_BYTES;
  }
  let value: unknown;
  try {
    value = parseToml(config.success)["project_doc_max_bytes"];
  } catch (parseError) {
    error(
      context,
      "instructions/codex-config",
      configPath,
      `Unable to parse TOML: ${errorMessage(parseError)}`,
    );
    return CODEX_DEFAULT_MAX_BYTES;
  }
  if (value === undefined) {
    return CODEX_DEFAULT_MAX_BYTES;
  }
  if (typeof value !== "number" || !Number.isInteger(value) || value < 0) {
    error(
      context,
      "instructions/codex-config",
      configPath,
      `Expected project_doc_max_bytes to be a non-negative integer, but it is ${JSON.stringify(value)}.`,
    );
    return CODEX_DEFAULT_MAX_BYTES;
  }
  return Math.min(value, CODEX_DEFAULT_MAX_BYTES);
});

type IndexEntries = { entries: Set<string>; unpredicated: string[] };

// An index entry is a list item in the Nested instructions section that names a nested AGENTS.md
// path. The item must also name the file's directory, such as `plugins/`, as its path predicate.
function indexEntries(root: string): IndexEntries {
  const items: string[] = [];
  let inIndex = false;
  for (const line of linesOutsideFences(root)) {
    if (line.startsWith("## ")) {
      inIndex = line.trimEnd() === INDEX_HEADING;
      continue;
    }
    if (!inIndex) {
      continue;
    }
    if (line.startsWith("- ")) {
      items.push(line);
    } else if (/^\s+\S/u.test(line) && items.length > 0) {
      items[items.length - 1] += ` ${line.trim()}`;
    }
  }
  const entries = new Set<string>();
  const unpredicated: string[] = [];
  for (const item of items) {
    for (const match of item.matchAll(INDEX_ENTRY)) {
      const entry = match.groups?.["entry"] ?? "";
      entries.add(entry);
      if (!item.includes(`\`${path.posix.dirname(entry)}/\``)) {
        unpredicated.push(entry);
      }
    }
  }
  return { entries, unpredicated };
}

// Sorted repository-relative paths, with `/` separators, of every AGENTS.md below the root. The
// walk skips node_modules and dot-prefixed directories, such as agent-host worktrees under
// `.claude/`, and follows no directory symlinks, though it counts an AGENTS.md file symlink, as the
// root check does; gitignore is not consulted because lint results must not depend on git
// configuration.
const findNestedAgentsFiles = Effect.fn("findNestedAgentsFiles")(function* (repoRoot: string) {
  const found: string[] = [];
  const fs = yield* FileSystem.FileSystem;
  const directories = [""];
  for (const relativeDirectory of directories) {
    const entries = yield* fs.readDirectoryEntries(path.join(repoRoot, relativeDirectory));
    for (const entry of entries) {
      const relativePath = path.posix.join(relativeDirectory, entry.name);
      if (entry.type === "Directory") {
        if (!entry.name.startsWith(".") && entry.name !== "node_modules") {
          directories.push(relativePath);
        }
      } else if (
        entry.name === "AGENTS.md" &&
        relativeDirectory !== "" &&
        (entry.type === "File" ||
          (entry.type === "SymbolicLink" && (yield* isFile(path.join(repoRoot, relativePath)))))
      ) {
        found.push(relativePath);
      }
    }
  }
  return found.sort();
});

const validateClaudeSibling = Effect.fn("validateClaudeSibling")(function* (
  context: ValidationContext,
  relativeDirectory: string,
) {
  const claudePath = path.join(context.repoRoot, relativeDirectory, "CLAUDE.md");
  // An import is its own line outside a code block; four leading spaces would make it an indented
  // code block, which Claude Code skips too.
  const imports =
    (yield* isFile(claudePath)) &&
    linesOutsideFences(yield* readText(claudePath)).some((line) =>
      /^ {0,3}@AGENTS\.md\s*$/u.test(line),
    );
  if (!imports) {
    error(
      context,
      "instructions/claude-sibling",
      claudePath,
      "Expected a CLAUDE.md beside this AGENTS.md that imports it with an `@AGENTS.md` line; Claude Code loads CLAUDE.md, not AGENTS.md.",
    );
  }
});
