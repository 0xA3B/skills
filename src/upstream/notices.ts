import { constants } from "node:fs";
import path from "node:path";

import { Data, Effect, FileSystem, Option, Predicate, Result, type PlatformError } from "effect";

import { errorMessage } from "../error-message.ts";
import { parseSkillLabel } from "../skills/index.ts";
import {
  jsonPointer,
  parseUpstreamState,
  type AdaptationRow,
  type UpstreamRepo,
  type UpstreamState,
  type UpstreamStateIssue,
} from "./state.ts";

export const UPSTREAM_STATE_RELATIVE_PATH = "docs/upstream.yaml";
export const THIRD_PARTY_NOTICES_FILENAME = "THIRD_PARTY_NOTICES.md";

const PRINT_WIDTH = 100;

export class NoticeRenderError extends Data.TaggedError("NoticeRenderError")<{
  message: string;
  cause: unknown;
}> {}

export type ReadUpstreamStateResult =
  | { status: "missing" }
  | { status: "ok"; state: UpstreamState }
  | { status: "invalid"; issues: UpstreamStateIssue[] };

export type ReadPluginNoticeResult =
  | { status: "missing" }
  | { status: "ok"; content: string }
  | { status: "unsafe"; message: string };

export type SyncNoticesResult =
  | {
      ok: true;
      updated: string[];
      removed: string[];
      unchanged: string[];
    }
  | {
      ok: false;
      issues: UpstreamStateIssue[];
    };

// Reads and validates docs/upstream.yaml under repoRoot without following symlinks at any segment.
// Distinguishes a missing file (status: "missing") from read, symlink/non-regular-path, or schema
// failures (status: "invalid", with issues matching parseUpstreamState plus upstream/read).
export const readUpstreamState = Effect.fn("upstream.readUpstreamState")(function* (
  repoRoot: string,
): Effect.fn.Return<ReadUpstreamStateResult, PlatformError.PlatformError, FileSystem.FileSystem> {
  const checked = yield* inspectContainedPath(repoRoot, ["docs", "upstream.yaml"], "file");
  if (checked.status === "missing") {
    return { status: "missing" };
  }
  if (checked.status === "unsafe") {
    return {
      status: "invalid",
      issues: [
        {
          ruleId: "upstream/read",
          message: `Refusing to read ${UPSTREAM_STATE_RELATIVE_PATH}: ${checked.reason}`,
        },
      ],
    };
  }

  const read = yield* Effect.result(readRegularFileNoFollow(checked.fullPath));
  if (Result.isFailure(read)) {
    if (read.failure.reason._tag === "NotFound") {
      return { status: "missing" };
    }
    return {
      status: "invalid",
      issues: [
        {
          ruleId: "upstream/read",
          message: `Unable to read ${UPSTREAM_STATE_RELATIVE_PATH}: ${errorMessage(read.failure)}`,
        },
      ],
    };
  }

  const parsed = parseUpstreamState(read.success);
  return parsed.ok
    ? { status: "ok", state: parsed.state }
    : { status: "invalid", issues: parsed.issues };
});

// Reads one plugin's THIRD_PARTY_NOTICES.md without following symlinks in plugins/, the plugin
// directory, or the notice file itself. Distinguishes missing, regular-file content, and unsafe
// symlink/non-regular paths.
export const readPluginNotice = Effect.fn("upstream.readPluginNotice")(function* (
  repoRoot: string,
  pluginName: string,
): Effect.fn.Return<ReadPluginNoticeResult, PlatformError.PlatformError, FileSystem.FileSystem> {
  const checked = yield* inspectContainedPath(
    repoRoot,
    ["plugins", pluginName, THIRD_PARTY_NOTICES_FILENAME],
    "file",
  );
  if (checked.status === "missing") {
    return { status: "missing" };
  }
  if (checked.status === "unsafe") {
    return { status: "unsafe", message: checked.reason };
  }

  const read = yield* Effect.result(readRegularFileNoFollow(checked.fullPath));
  if (Result.isSuccess(read)) {
    return { status: "ok", content: read.success };
  }
  if (read.failure.reason._tag === "NotFound") {
    return { status: "missing" };
  }
  // Node groups ELOOP with other BadResource failures. Only a symlink merits this diagnostic.
  const cause = read.failure.reason.cause;
  if (Predicate.hasProperty(cause, "code") && cause.code === "ELOOP") {
    return {
      status: "unsafe",
      message: `${path.posix.join("plugins", pluginName, THIRD_PARTY_NOTICES_FILENAME)} is a symlink.`,
    };
  }
  return yield* Effect.fail(read.failure);
});

// Verifies that every <plugin>:<skill> entry in state.skills resolves to an existing regular
// SKILL.md under plugins/<plugin>/skills/<skill>/ without traversing symlinks, returning
// upstream/missing-skill or upstream/unsafe-path issues for any gap.
export const findMissingSkillIssues = Effect.fn("upstream.findMissingSkillIssues")(function* (
  repoRoot: string,
  state: UpstreamState,
): Effect.fn.Return<UpstreamStateIssue[], PlatformError.PlatformError, FileSystem.FileSystem> {
  const issues: UpstreamStateIssue[] = [];
  for (const skillKey of Object.keys(state.skills)) {
    const label = parseSkillLabel(skillKey);
    if (label.pluginName === undefined) {
      continue;
    }
    const segments = ["plugins", label.pluginName, "skills", label.skillName, "SKILL.md"];
    const checked = yield* inspectContainedPath(repoRoot, segments, "file");
    if (checked.status === "missing") {
      issues.push({
        ruleId: "upstream/missing-skill",
        message: `Skill "${skillKey}" does not exist at ${segments.join("/")}.`,
        pointer: jsonPointer("skills", skillKey),
      });
    } else if (checked.status === "unsafe") {
      issues.push({
        ruleId: "upstream/unsafe-path",
        message: `Skill "${skillKey}" path is not a regular file within the repository: ${checked.reason}`,
        pointer: jsonPointer("skills", skillKey),
      });
    }
  }
  return issues;
});

// Renders one plugin's THIRD_PARTY_NOTICES.md from a parseUpstreamState-valid state, or returns
// undefined when the plugin has no adapted skills (so no notices file should exist). Output is
// ASCII-sorted by upstream, skill, part, and path, and wraps bullets past 100 columns to match
// oxfmt. Throws if a row names an upstream absent from state.upstreams.
export function renderThirdPartyNotices(
  state: UpstreamState,
  pluginName: string,
): string | undefined {
  const byUpstream = new Map<string, Array<{ skill: string; row: AdaptationRow }>>();

  for (const [skillKey, rows] of Object.entries(state.skills)) {
    const label = parseSkillLabel(skillKey);
    if (label.pluginName !== pluginName) {
      continue;
    }
    for (const row of rows) {
      const list = byUpstream.get(row.upstream) ?? [];
      list.push({ skill: label.skillName, row });
      byUpstream.set(row.upstream, list);
    }
  }

  if (byUpstream.size === 0) {
    return undefined;
  }

  const sections = [...byUpstream.entries()]
    .sort(([left], [right]) => compareAscii(left, right))
    .map(([repoKey, entries]) => {
      const upstream = state.upstreams[repoKey];
      if (upstream === undefined) {
        throw new Error(`Missing declared upstream "${repoKey}" while rendering notices.`);
      }

      const items = entries
        .sort((left, right) => {
          return (
            compareAscii(left.skill, right.skill) ||
            compareAscii(left.row.part ?? "", right.row.part ?? "") ||
            compareAscii(left.row.path, right.row.path)
          );
        })
        .map(({ skill, row }) =>
          formatNoticeBullet(skill, row.part, upstreamBrowseUrl(upstream, row.path)),
        );

      const noticeBody = upstream.notice.replace(/\r\n/gu, "\n").trimEnd();
      const fence = fenceFor(noticeBody);

      return [
        `## ${repoKey}`,
        "",
        "Adapted skills:",
        "",
        ...items,
        "",
        `${fence}text`,
        noticeBody,
        fence,
      ].join("\n");
    });

  return [
    "# Third-party notices",
    "",
    "This plugin adapts material from the sources below. Each section lists the adapted skills and",
    "carries the source's license notice.",
    "",
    sections.join("\n\n"),
    "",
  ].join("\n");
}

// How one plugin's THIRD_PARTY_NOTICES.md differs from the notice the state renders for it.
export type PluginNoticeDrift =
  // The plugin adapts nothing and ships no notice.
  | { status: "none" }
  // The notice matches the rendered one.
  | { status: "current" }
  // The plugin adapts skills and ships no notice; expected is the content to write.
  | { status: "missing"; expected: string }
  // The notice differs from the rendered one; expected is the content to write.
  | { status: "stale"; expected: string }
  // The plugin adapts nothing and ships a notice to remove.
  | { status: "unexpected" }
  // The notice path is a symlink or not a regular file, so it was not read; message says why.
  | { status: "unsafe"; message: string };

// Compares one plugin's notice with the one a parseUpstreamState-valid state renders for it. Reads
// the notice without following symlinks and writes nothing; an unsafe path is reported before the
// state is rendered. Fails with NoticeRenderError for unrenderable state.
export const comparePluginNotice = Effect.fn("upstream.comparePluginNotice")(function* (
  repoRoot: string,
  state: UpstreamState,
  pluginName: string,
): Effect.fn.Return<
  PluginNoticeDrift,
  PlatformError.PlatformError | NoticeRenderError,
  FileSystem.FileSystem
> {
  const existing = yield* readPluginNotice(repoRoot, pluginName);
  if (existing.status === "unsafe") {
    return { status: "unsafe", message: existing.message };
  }
  const expected = yield* Effect.try({
    try: () => renderThirdPartyNotices(state, pluginName),
    catch: (cause) =>
      new NoticeRenderError({
        message: errorMessage(cause),
        cause,
      }),
  });
  if (expected === undefined) {
    return { status: existing.status === "ok" ? "unexpected" : "none" };
  }
  if (existing.status === "missing") {
    return { status: "missing", expected };
  }
  return existing.content === expected ? { status: "current" } : { status: "stale", expected };
});

// Reconciles every plugin's THIRD_PARTY_NOTICES.md with docs/upstream.yaml: writes missing or
// stale files atomically and deletes notices from unadapted plugins. Completes read, schema,
// skill-existence, and non-symlink directory/file boundary checks before touching any file so
// ok: false leaves disk state unchanged. Returned paths are POSIX repo-relative; unexpected
// filesystem errors fail the Effect.
export const syncThirdPartyNotices = Effect.fn("upstream.syncThirdPartyNotices")(function* (
  repoRoot: string,
): Effect.fn.Return<
  SyncNoticesResult,
  PlatformError.PlatformError | NoticeRenderError,
  FileSystem.FileSystem
> {
  const loaded = yield* readUpstreamState(repoRoot);
  if (loaded.status === "missing") {
    return {
      ok: false,
      issues: [
        {
          ruleId: "upstream/read",
          message: `Unable to read ${UPSTREAM_STATE_RELATIVE_PATH}: file does not exist.`,
        },
      ],
    };
  }
  if (loaded.status === "invalid") {
    return { ok: false, issues: loaded.issues };
  }

  const missingSkillIssues = yield* findMissingSkillIssues(repoRoot, loaded.state);
  if (missingSkillIssues.length > 0) {
    return { ok: false, issues: missingSkillIssues };
  }

  const listed = yield* listPluginDirs(repoRoot);
  if (!listed.ok) {
    return { ok: false, issues: listed.issues };
  }

  // Every notice is compared before any is written, so a refusal leaves the disk unchanged.
  const drifts: Array<{ pluginName: string; drift: PluginNoticeDrift }> = [];
  const unsafeNoticeIssues: UpstreamStateIssue[] = [];
  for (const pluginName of listed.plugins) {
    const drift = yield* comparePluginNotice(repoRoot, loaded.state, pluginName);
    if (drift.status === "unsafe") {
      unsafeNoticeIssues.push({
        ruleId: "upstream/unsafe-notice-path",
        message: `Refusing to read or write ${path.posix.join("plugins", pluginName, THIRD_PARTY_NOTICES_FILENAME)}: ${drift.message}`,
      });
      continue;
    }
    drifts.push({ pluginName, drift });
  }
  if (unsafeNoticeIssues.length > 0) {
    return { ok: false, issues: unsafeNoticeIssues };
  }

  const fs = yield* FileSystem.FileSystem;
  const updated: string[] = [];
  const removed: string[] = [];
  const unchanged: string[] = [];

  for (const { pluginName, drift } of drifts) {
    const noticePath = path.join(repoRoot, "plugins", pluginName, THIRD_PARTY_NOTICES_FILENAME);
    const relativeNoticePath = path.posix.join("plugins", pluginName, THIRD_PARTY_NOTICES_FILENAME);
    if (drift.status === "unexpected") {
      yield* fs.remove(noticePath);
      removed.push(relativeNoticePath);
    } else if (drift.status === "current") {
      unchanged.push(relativeNoticePath);
    } else if (drift.status === "missing" || drift.status === "stale") {
      yield* writeFileAtomically(noticePath, drift.expected);
      updated.push(relativeNoticePath);
    }
  }

  return { ok: true, updated, removed, unchanged };
});

type ContainedPathResult =
  | { status: "ok"; fullPath: string }
  | { status: "missing" }
  | { status: "unsafe"; reason: string };

const inspectContainedPath = Effect.fn("upstream.inspectContainedPath")(function* (
  repoRoot: string,
  segments: readonly string[],
  leafKind: "file" | "directory",
): Effect.fn.Return<ContainedPathResult, PlatformError.PlatformError, FileSystem.FileSystem> {
  const fs = yield* FileSystem.FileSystem;
  let currentPath = repoRoot;
  for (const [index, segment] of segments.entries()) {
    currentPath = path.join(currentPath, segment);
    const relativePath = segments.slice(0, index + 1).join("/");
    const isLeaf = index === segments.length - 1;
    const entry = yield* Effect.result(fs.lstat(currentPath));
    if (Result.isFailure(entry)) {
      if (entry.failure.reason._tag === "NotFound") {
        return { status: "missing" };
      }
      return yield* Effect.fail(entry.failure);
    }

    const { type } = entry.success;
    if (type === "SymbolicLink") {
      return { status: "unsafe", reason: `${relativePath} is a symlink.` };
    }
    if (!isLeaf || leafKind === "directory") {
      if (type !== "Directory") {
        return { status: "unsafe", reason: `${relativePath} is not a directory.` };
      }
    } else if (type !== "File") {
      return { status: "unsafe", reason: `${relativePath} is not a regular file.` };
    }
  }
  return { status: "ok", fullPath: currentPath };
});

const readRegularFileNoFollow = Effect.fn(function* (filePath: string) {
  const fs = yield* FileSystem.FileSystem;
  // Where Node lacks O_NOFOLLOW, the segment-by-segment lstat checks are the only guard.
  const file = yield* fs.open(filePath, { noFollow: Boolean(constants.O_NOFOLLOW) });
  const decoder = new TextDecoder("utf-8", { ignoreBOM: true });
  let content = "";
  while (true) {
    const chunk = yield* file.readAlloc(64 * 1024);
    if (Option.isNone(chunk)) {
      return content + decoder.decode();
    }
    content += decoder.decode(chunk.value, { stream: true });
  }
}, Effect.scoped);

const writeFileAtomically = Effect.fn(function* (targetPath: string, content: string) {
  const fs = yield* FileSystem.FileSystem;
  // Keep the rename on one filesystem. The scope removes partial writes on failure or interruption.
  const directory = yield* fs.makeTempDirectoryScoped({
    directory: path.dirname(targetPath),
    prefix: `.${path.basename(targetPath)}.tmp-`,
  });
  const tempPath = path.join(directory, path.basename(targetPath));
  yield* fs.writeFileString(tempPath, content, { flag: "wx" });
  yield* fs.rename(tempPath, targetPath);
}, Effect.scoped);

function upstreamBrowseUrl(upstream: UpstreamRepo, upstreamPath: string): string {
  const baseUrl = upstream.url.replace(/\/+$/u, "").replace(/\.git$/u, "");
  return `${baseUrl}/tree/${encodePathSegments(upstream.branch)}/${encodePathSegments(upstreamPath)}`;
}

function encodePathSegments(value: string): string {
  return value
    .split("/")
    .map((segment) => encodeURIComponent(segment))
    .join("/");
}

const listPluginDirs = Effect.fn("upstream.listPluginDirs")(function* (
  repoRoot: string,
): Effect.fn.Return<
  { ok: true; plugins: string[] } | { ok: false; issues: UpstreamStateIssue[] },
  PlatformError.PlatformError,
  FileSystem.FileSystem
> {
  const checked = yield* inspectContainedPath(repoRoot, ["plugins"], "directory");
  if (checked.status === "missing") {
    return { ok: true, plugins: [] };
  }
  if (checked.status === "unsafe") {
    return {
      ok: false,
      issues: [
        {
          ruleId: "upstream/unsafe-path",
          message: `Refusing to read plugins directory: ${checked.reason}`,
        },
      ],
    };
  }

  const fs = yield* FileSystem.FileSystem;
  const entries = yield* fs.readDirectoryEntries(checked.fullPath);
  const issues: UpstreamStateIssue[] = [];
  const plugins: string[] = [];
  for (const entry of entries) {
    if (entry.name.startsWith(".")) {
      continue;
    }
    if (entry.type === "SymbolicLink") {
      issues.push({
        ruleId: "upstream/unsafe-path",
        message: `Refusing to traverse plugins/${entry.name}: plugins/${entry.name} is a symlink.`,
      });
      continue;
    }
    if (entry.type === "Directory") {
      plugins.push(entry.name);
    }
  }
  if (issues.length > 0) {
    return { ok: false, issues };
  }
  return { ok: true, plugins: plugins.sort(compareAscii) };
});

function formatNoticeBullet(skill: string, part: string | undefined, url: string): string {
  const prefix = part === undefined ? `- \`${skill}\`:` : `- \`${skill}\` (${part}):`;
  const singleLine = `${prefix} ${url}`;
  return singleLine.length <= PRINT_WIDTH ? singleLine : `${prefix}\n  ${url}`;
}

function fenceFor(content: string): string {
  let longest = 0;
  for (const match of content.matchAll(/`+/gu)) {
    if (match[0].length > longest) {
      longest = match[0].length;
    }
  }
  return "`".repeat(Math.max(3, longest + 1));
}

function compareAscii(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}
