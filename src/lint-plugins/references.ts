import path from "node:path";

import { Effect, FileSystem } from "effect";

import { readText } from "../read-text.ts";
import { error, type ValidationContext } from "./diagnostics.ts";
import { linesOutsideFences } from "./markdown.ts";

// Agents often read a longer reference in partial previews or chunks, so a reader of the first
// screen needs the list to know what the rest holds. The limit and its remedies are the "By
// length" rule of writing:agent-instructions references/document-mechanics.md.
const MAX_REFERENCE_LINES_WITHOUT_CONTENTS = 100;

const CONTENTS_REMEDY =
  "Trim the reference, split it along distinct branches with a pointer to each part, or open it with a contents list in heading order: a `Contents: First, Second.` line or a `## Contents` list.";

// Checks every Markdown file directly inside one references directory: a file longer than 100
// lines must carry a contents list, and a contents list, at any length, must name the file's `##`
// headings in order. A symbolic link, the directory or a file in it, is reported instead of
// followed. A missing directory holds nothing to check; any other failure to list the directory
// fails the run.
export const validateReferenceFiles = Effect.fn("validateReferenceFiles")(function* (
  context: ValidationContext,
  referencesPath: string,
) {
  const fs = yield* FileSystem.FileSystem;
  const entries = yield* Effect.gen(function* () {
    if ((yield* fs.lstat(referencesPath)).type === "SymbolicLink") {
      error(
        context,
        "repo/reference-symlink",
        referencesPath,
        "References directory is a symbolic link, which the linter does not follow and a plugin install may not copy. Ship the directory itself.",
      );
      return [];
    }
    return yield* fs.readDirectoryEntries(referencesPath);
  }).pipe(
    Effect.catchIf(
      (failure) => failure.reason._tag === "NotFound",
      () => Effect.succeed([]),
    ),
  );

  for (const entry of entries.toSorted((first, second) => first.name.localeCompare(second.name))) {
    if (!entry.name.endsWith(".md")) {
      continue;
    }
    const filePath = path.join(referencesPath, entry.name);
    if (entry.type === "SymbolicLink") {
      error(
        context,
        "repo/reference-symlink",
        filePath,
        "Reference is a symbolic link, which the linter does not follow and a plugin install may not copy. Ship the file itself.",
      );
      continue;
    }
    if (entry.type !== "File") {
      continue;
    }
    const content = (yield* readText(filePath)).trimEnd();
    const { headings, contents } = readOutline(content);
    // A list that names nothing, over a file with nothing to name, tells a reader nothing.
    if (contents === undefined || (contents.length === 0 && headings.length === 0)) {
      const lineCount = content.split(/\r\n|\r|\n/).length;
      if (lineCount > MAX_REFERENCE_LINES_WITHOUT_CONTENTS) {
        error(
          context,
          "repo/reference-contents-missing",
          filePath,
          `Reference is ${lineCount} lines and has no contents list; the limit without one is ${MAX_REFERENCE_LINES_WITHOUT_CONTENTS}. ${CONTENTS_REMEDY}`,
        );
      }
      continue;
    }
    if (
      contents.length !== headings.length ||
      contents.some((title, index) => title !== headings[index])
    ) {
      error(
        context,
        "repo/reference-contents-order",
        filePath,
        `Contents list names "${contents.join(", ")}", but the file's ## headings in order are "${headings.join(", ")}".`,
      );
    }
  }
});

type Outline = {
  // Titles of the `##` headings outside code fences, in order, without a Contents heading.
  headings: string[];
  // The contents list's entries in order; undefined when the file has no contents list.
  contents: string[] | undefined;
};

// Reads the two contents-list forms this repository's references use: a `Contents:` paragraph of
// comma-separated titles before the first `##` heading, and a `## Contents` section whose list
// items are titles or links to them.
function readOutline(content: string): Outline {
  const headings: string[] = [];
  let contents: string[] | undefined;
  let inContentsSection = false;
  const lines = linesOutsideFences(content.replace(/\r\n?/gu, "\n"));
  for (const [index, line] of lines.entries()) {
    const heading = /^ {0,3}(?<level>#{1,6})\s+(?<title>.+?)(?:\s+#+)?\s*$/.exec(line)?.groups;
    if (heading !== undefined) {
      inContentsSection = heading["level"] === "##" && heading["title"] === "Contents";
      if (inContentsSection) {
        contents ??= [];
      } else if (heading["level"] === "##" && heading["title"] !== undefined) {
        headings.push(heading["title"]);
      }
      continue;
    }
    if (inContentsSection) {
      const item = /^\s*[-*]\s+(?:\[(?<linked>[^\]]+)\]\([^)]*\)|(?<plain>.+?))\s*$/.exec(
        line,
      )?.groups;
      const title = item?.["linked"] ?? item?.["plain"];
      if (title !== undefined) {
        contents?.push(title);
      }
      continue;
    }
    if (contents === undefined && headings.length === 0 && line.startsWith("Contents:")) {
      const end = lines.findIndex((next, nextIndex) => nextIndex > index && next.trim() === "");
      const paragraph = lines.slice(index, end === -1 ? undefined : end).join(" ");
      contents = paragraph
        .slice("Contents:".length)
        .trim()
        .replace(/\.$/, "")
        .split(/,\s+/)
        .map((title) => title.trim())
        .filter((title) => title.length > 0);
    }
  }
  return { headings, contents };
}
