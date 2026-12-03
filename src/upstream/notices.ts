import { randomBytes } from "node:crypto";
import { constants } from "node:fs";
import { lstat, open, readdir, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";

import { parseSkillLabel } from "../skills/index.js";
import {
  jsonPointer,
  parseUpstreamState,
  type AdaptationRow,
  type UpstreamRepo,
  type UpstreamState,
  type UpstreamStateIssue,
} from "./state.js";

export const UPSTREAM_STATE_RELATIVE_PATH = "docs/upstream.yaml";
export const THIRD_PARTY_NOTICES_FILENAME = "THIRD_PARTY_NOTICES.md";

const PRINT_WIDTH = 100;
const READ_NOFOLLOW_FLAGS = constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0);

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
export async function readUpstreamState(repoRoot: string): Promise<ReadUpstreamStateResult> {
  const checked = await inspectContainedPath(repoRoot, ["docs", "upstream.yaml"], "file");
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

  let rawYaml: string;
  try {
    rawYaml = await readRegularFileNoFollow(checked.fullPath);
  } catch (caught: unknown) {
    if ((caught as NodeJS.ErrnoException).code === "ENOENT") {
      return { status: "missing" };
    }
    const message = caught instanceof Error ? caught.message : String(caught);
    return {
      status: "invalid",
      issues: [
        {
          ruleId: "upstream/read",
          message: `Unable to read ${UPSTREAM_STATE_RELATIVE_PATH}: ${message}`,
        },
      ],
    };
  }

  const parsed = parseUpstreamState(rawYaml);
  return parsed.ok
    ? { status: "ok", state: parsed.state }
    : { status: "invalid", issues: parsed.issues };
}

// Reads one plugin's THIRD_PARTY_NOTICES.md without following symlinks in plugins/, the plugin
// directory, or the notice file itself. Distinguishes missing, regular-file content, and unsafe
// symlink/non-regular paths.
export async function readPluginNotice(
  repoRoot: string,
  pluginName: string,
): Promise<ReadPluginNoticeResult> {
  const checked = await inspectContainedPath(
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

  try {
    return { status: "ok", content: await readRegularFileNoFollow(checked.fullPath) };
  } catch (caught: unknown) {
    const code = (caught as NodeJS.ErrnoException).code;
    if (code === "ENOENT") {
      return { status: "missing" };
    }
    if (code === "ELOOP") {
      return {
        status: "unsafe",
        message: `${path.posix.join("plugins", pluginName, THIRD_PARTY_NOTICES_FILENAME)} is a symlink.`,
      };
    }
    throw caught;
  }
}

// Verifies that every <plugin>:<skill> entry in state.skills resolves to an existing regular
// SKILL.md under plugins/<plugin>/skills/<skill>/ without traversing symlinks, returning
// upstream/missing-skill or upstream/unsafe-path issues for any gap.
export async function findMissingSkillIssues(
  repoRoot: string,
  state: UpstreamState,
): Promise<UpstreamStateIssue[]> {
  const issues: UpstreamStateIssue[] = [];
  for (const skillKey of Object.keys(state.skills)) {
    const label = parseSkillLabel(skillKey);
    if (label.pluginName === undefined) {
      continue;
    }
    const segments = ["plugins", label.pluginName, "skills", label.skillName, "SKILL.md"];
    const checked = await inspectContainedPath(repoRoot, segments, "file");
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
}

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
// state is rendered. Throws if a row names an upstream absent from state.upstreams.
export async function comparePluginNotice(
  repoRoot: string,
  state: UpstreamState,
  pluginName: string,
): Promise<PluginNoticeDrift> {
  const existing = await readPluginNotice(repoRoot, pluginName);
  if (existing.status === "unsafe") {
    return { status: "unsafe", message: existing.message };
  }
  const expected = renderThirdPartyNotices(state, pluginName);
  if (expected === undefined) {
    return { status: existing.status === "ok" ? "unexpected" : "none" };
  }
  if (existing.status === "missing") {
    return { status: "missing", expected };
  }
  return existing.content === expected ? { status: "current" } : { status: "stale", expected };
}

// Reconciles every plugin's THIRD_PARTY_NOTICES.md with docs/upstream.yaml: writes missing or
// stale files atomically and deletes notices from unadapted plugins. Completes read, schema,
// skill-existence, and non-symlink directory/file boundary checks before touching any file so
// ok: false leaves disk state unchanged. Returned paths are POSIX repo-relative; unexpected
// filesystem errors reject.
export async function syncThirdPartyNotices(repoRoot: string): Promise<SyncNoticesResult> {
  const loaded = await readUpstreamState(repoRoot);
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

  const missingSkillIssues = await findMissingSkillIssues(repoRoot, loaded.state);
  if (missingSkillIssues.length > 0) {
    return { ok: false, issues: missingSkillIssues };
  }

  const listed = await listPluginDirs(repoRoot);
  if (!listed.ok) {
    return { ok: false, issues: listed.issues };
  }

  // Every notice is compared before any is written, so a refusal leaves the disk unchanged.
  const drifts: Array<{ pluginName: string; drift: PluginNoticeDrift }> = [];
  const unsafeNoticeIssues: UpstreamStateIssue[] = [];
  for (const pluginName of listed.plugins) {
    const drift = await comparePluginNotice(repoRoot, loaded.state, pluginName);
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

  const updated: string[] = [];
  const removed: string[] = [];
  const unchanged: string[] = [];

  for (const { pluginName, drift } of drifts) {
    const noticePath = path.join(repoRoot, "plugins", pluginName, THIRD_PARTY_NOTICES_FILENAME);
    const relativeNoticePath = path.posix.join("plugins", pluginName, THIRD_PARTY_NOTICES_FILENAME);
    if (drift.status === "unexpected") {
      await rm(noticePath);
      removed.push(relativeNoticePath);
    } else if (drift.status === "current") {
      unchanged.push(relativeNoticePath);
    } else if (drift.status === "missing" || drift.status === "stale") {
      await writeFileAtomically(noticePath, drift.expected);
      updated.push(relativeNoticePath);
    }
  }

  return { ok: true, updated, removed, unchanged };
}

type ContainedPathResult =
  | { status: "ok"; fullPath: string }
  | { status: "missing" }
  | { status: "unsafe"; reason: string };

async function inspectContainedPath(
  repoRoot: string,
  segments: readonly string[],
  leafKind: "file" | "directory",
): Promise<ContainedPathResult> {
  let currentPath = repoRoot;
  for (const [index, segment] of segments.entries()) {
    currentPath = path.join(currentPath, segment);
    const relativePath = segments.slice(0, index + 1).join("/");
    const isLeaf = index === segments.length - 1;
    let entry;
    try {
      entry = await lstat(currentPath);
    } catch (caught: unknown) {
      if ((caught as NodeJS.ErrnoException).code === "ENOENT") {
        return { status: "missing" };
      }
      throw caught;
    }

    if (entry.isSymbolicLink()) {
      return { status: "unsafe", reason: `${relativePath} is a symlink.` };
    }
    if (!isLeaf || leafKind === "directory") {
      if (!entry.isDirectory()) {
        return { status: "unsafe", reason: `${relativePath} is not a directory.` };
      }
    } else if (!entry.isFile()) {
      return { status: "unsafe", reason: `${relativePath} is not a regular file.` };
    }
  }
  return { status: "ok", fullPath: currentPath };
}

async function readRegularFileNoFollow(filePath: string): Promise<string> {
  const handle = await open(filePath, READ_NOFOLLOW_FLAGS);
  try {
    return await handle.readFile("utf8");
  } finally {
    await handle.close();
  }
}

async function writeFileAtomically(targetPath: string, content: string): Promise<void> {
  const tempPath = path.join(
    path.dirname(targetPath),
    `.${path.basename(targetPath)}.tmp-${process.pid}-${randomBytes(6).toString("hex")}`,
  );
  await writeFile(tempPath, content, { encoding: "utf8", flag: "wx" });
  try {
    await rename(tempPath, targetPath);
  } catch (caught: unknown) {
    await rm(tempPath, { force: true });
    throw caught;
  }
}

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

async function listPluginDirs(
  repoRoot: string,
): Promise<{ ok: true; plugins: string[] } | { ok: false; issues: UpstreamStateIssue[] }> {
  const checked = await inspectContainedPath(repoRoot, ["plugins"], "directory");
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

  const entries = await readdir(checked.fullPath, { withFileTypes: true });
  const issues: UpstreamStateIssue[] = [];
  const plugins: string[] = [];
  for (const entry of entries) {
    if (entry.name.startsWith(".")) {
      continue;
    }
    if (entry.isSymbolicLink()) {
      issues.push({
        ruleId: "upstream/unsafe-path",
        message: `Refusing to traverse plugins/${entry.name}: plugins/${entry.name} is a symlink.`,
      });
      continue;
    }
    if (entry.isDirectory()) {
      plugins.push(entry.name);
    }
  }
  if (issues.length > 0) {
    return { ok: false, issues };
  }
  return { ok: true, plugins: plugins.sort(compareAscii) };
}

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
